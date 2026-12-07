#!/usr/bin/env python3
"""知识库（CourseNoteStudio KB）：两个集合，一套检索。

1. **笔记库 cns_notes** —— 课堂笔记 / 做题技巧切片。产品里两处用它：
   「问 AI」先用问题检索全库再把片段交给模型；「做题技巧」按语义找相似知识点。
2. **题库 cns_problems** —— 国赛真题（problems/*.md）。用于「读题 → 候选方法族」：
   给出相似真题、方法族、踩坑清单。

子命令：
  probe                    打印环境与集合状态
  init [--ns all]          建库与集合
  ingest [--ns notes|problems|all] [--reset]   切片入库
  search --q 词 [--k 8] [--ns …] [--year 2023] [--code A] [--method 优化]
  stats [--ns …]           统计
  taxonomy                 按方法族 / 年份统计题库（不连数据库）

向量化：默认用**本地轻量嵌入**（字符 n-gram 哈希 + L2 归一化，384 维），
不依赖任何外部 embedding 服务；换 AI_EMBED / bge-m3 只需替换 embed_texts()。

本文件只依赖 pyseekdb + numpy，装在项目自己的 .kb-venv 里，不动系统 Python。
"""
import argparse
import glob
import hashlib
import json
import os
import re
import sys
import time

# 中文 Windows 上 stdout 默认 GBK，遇到 ▸ 这类字符会抛 UnicodeEncodeError；
# 统一改成 UTF-8，和 Node 侧解析的 JSON 对齐（3.7+ 支持 reconfigure）。
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

DIM = 384  # 与 seekdb 默认 embedding function 的维度保持一致（默认 schema 就是 384 维）
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", "..", ".."))  # CourseNoteStudio/
DATA = os.path.join(ROOT, "data")
DB_PATH = os.path.join(DATA, "kb", "seekdb")
PROBLEMS_DIR = os.path.join(ROOT, "problems")
CARDS_DIR = os.path.join(ROOT, "cards")
PAPERS_DIR = os.path.join(ROOT, "papers")
# 三个集合共用同一套 384 维 schema，只是数据不同
COLLECTIONS = {"notes": "cns_notes", "problems": "cns_problems", "papers": "cns_papers"}


# ---------------------------------------------------------------- 向量化
def _tokens(text):
    """中英混排的轻量切分：英文/数字按词，中文按 1~3 字滑窗。"""
    s = str(text or "").lower()
    out = []
    for w in re.findall(r"[a-z0-9_]+", s):
        if len(w) > 1:
            out.append("w:" + w)
    han = re.sub(r"[^\u4e00-\u9fff]", "", s)
    for n in (1, 2, 3):
        for i in range(0, max(0, len(han) - n + 1)):
            out.append("h%d:%s" % (n, han[i:i + n]))
    return out


def _hash_vec(token):
    h = hashlib.blake2b(token.encode("utf-8"), digest_size=8).digest()
    idx = int.from_bytes(h[:4], "little") % DIM
    sign = 1.0 if (h[4] & 1) else -1.0
    weight = 1.0
    if token.startswith("h1:"):
        weight = 0.35
    elif token.startswith("h2:"):
        weight = 1.0
    elif token.startswith("h3:"):
        weight = 0.7
    elif token.startswith("w:"):
        weight = 1.6
    return idx, sign * weight


def embed_texts(texts):
    import numpy as np
    vecs = []
    for t in texts:
        v = np.zeros(DIM, dtype="float32")
        for tok in _tokens(t):
            i, s = _hash_vec(tok)
            v[i] += s
        n = float(np.linalg.norm(v))
        if n > 0:
            v /= n
        vecs.append(v.tolist())
    return vecs


# ---------------------------------------------------------------- 切片
def _chunks(md, max_len=420):
    """按段落切；超长段落按句号再切。保留原文，不丢信息。"""
    md = str(md or "").strip()
    if not md:
        return []
    paras = [p.strip() for p in re.split(r"\n\s*\n", md) if p.strip()]
    out, buf = [], ""
    for p in paras:
        if len(p) > max_len:
            for piece in re.split(r"(?<=[。；;!?！？])", p):
                piece = piece.strip()
                if not piece:
                    continue
                if len(buf) + len(piece) > max_len and buf:
                    out.append(buf)
                    buf = piece
                else:
                    buf += piece
        elif len(buf) + len(p) > max_len and buf:
            out.append(buf)
            buf = p
        else:
            buf += ("\n\n" if buf else "") + p
    if buf.strip():
        out.append(buf)
    return [c for c in out if len(c.strip()) >= 24]


def collect_docs():
    """从磁盘收集所有可入库的文本块。"""
    docs = []

    # 1) 每个项目的笔记小节
    for state_file in glob.glob(os.path.join(DATA, "projects", "*", "state.json")):
        pid = os.path.basename(os.path.dirname(state_file))
        try:
            st = json.load(open(state_file, "r", encoding="utf-8"))
        except Exception:
            st = {}
        title = str(st.get("title") or pid)
        doc_file = os.path.join(os.path.dirname(state_file), "work", "doc.json")
        if not os.path.exists(doc_file):
            continue
        try:
            doc = json.load(open(doc_file, "r", encoding="utf-8"))
        except Exception:
            continue
        for sec in doc.get("sections") or []:
            idx = sec.get("index", 0)
            for j, ch in enumerate(_chunks(sec.get("markdown"))):
                docs.append({
                    "id": "%s:s%d:c%d" % (pid, idx, j),
                    "text": ch,
                    "project": title,
                    "kind": "note",
                    "section": "%d. %s" % (idx + 1, re.sub(r"\$", "", str(sec.get("title") or ""))[:60]),
                    "t": int(sec.get("start") or 0),
                })
        for j, ch in enumerate(_chunks(doc.get("overview"))):
            docs.append({
                "id": "%s:ov:c%d" % (pid, j), "text": ch, "project": title,
                "kind": "overview", "section": "概览", "t": 0,
            })

    # 2) 做题技巧（整章套路 + 例题）
    for f in glob.glob(os.path.join(DATA, "summaries", "*.json")):
        try:
            s = json.load(open(f, "r", encoding="utf-8"))
        except Exception:
            continue
        plan = s.get("plan") or {}
        base = os.path.basename(f).replace(".json", "")
        if not plan:
            continue
        for p in plan.get("patterns") or []:
            pieces = [str(p.get("name") or ""), str(p.get("when") or ""), str(p.get("tool") or "")]
            body = "｜".join([x for x in pieces if x])
            for ch in _chunks(body):
                docs.append({
                    "id": "%s:p%s:c%d" % (base, p.get("no"), 0), "text": ch,
                    "project": str(plan.get("title") or "做题技巧"), "kind": "pattern",
                    "section": "套路 %s" % p.get("no"), "t": 0,
                })
            for k, ex in enumerate(p.get("examples") or []):
                body2 = "题目：%s\n解题过程：%s" % (ex.get("text") or "", ex.get("solution") or "")
                for ch in _chunks(body2):
                    docs.append({
                        "id": "%s:p%s:e%d" % (base, p.get("no"), k), "text": ch,
                        "project": str(plan.get("title") or "做题技巧"), "kind": "example",
                        "section": "套路 %s 例题" % p.get("no"), "t": 0,
                    })
    return docs


# ---------------------------------------------------------------- 题库
def _parse_frontmatter(text):
    """极简 frontmatter 解析：只认 `key: value` 与 `key: [a, b]`，不引入 PyYAML。"""
    m = re.match(r"^---\s*\n(.*?)\n---\s*\n", text, re.S)
    if not m:
        return {}, text
    raw, body = m.group(1), text[m.end():]
    meta = {}
    for line in raw.splitlines():
        line = line.strip()
        if not line or line.startswith("#"):
            continue
        k, _, v = line.partition(":")
        if not _:
            continue
        k, v = k.strip(), v.strip()
        v = re.sub(r"\s+#.*$", "", v).strip()
        if v.startswith("[") and v.endswith("]"):
            inner = v[1:-1].strip()
            meta[k] = [x.strip().strip('"').strip("'") for x in inner.split(",") if x.strip()] if inner else []
        else:
            meta[k] = v.strip('"').strip("'")
    return meta, body


def collect_problems():
    """读 problems/*.md：每道题至少进一条「元数据块」（标题+方法族+标签），
    题面补全（status: text-ready）后再进正文切片。"""
    docs = []
    for f in sorted(glob.glob(os.path.join(PROBLEMS_DIR, "*.md"))):
        if os.path.basename(f).startswith("_"):
            continue
        try:
            raw = open(f, "r", encoding="utf-8").read()
        except Exception:
            continue
        meta, body = _parse_frontmatter(raw)
        year_raw, code = str(meta.get("year") or ""), str(meta.get("code") or "")
        if not year_raw.isdigit() or not code:
            continue
        year = int(year_raw)
        title = str(meta.get("title") or "")
        methods = meta.get("methods") or []
        tags = meta.get("tags") or []
        level = str(meta.get("level") or "")
        status = str(meta.get("status") or "meta-only")
        # 国赛/美赛会有同号题（都是 2016-A），ID 必须带赛事前缀，否则主键冲突
        prefix = str(meta.get("contest") or "cumcm").lower()
        base = "%s-%d-%s" % (prefix, year, code)

        head = "「%d %s %s」" % (year, code, title)
        if level:
            head += "（%s组）" % level
        head += "。"
        if methods:
            head += "方法族：" + "、".join(methods) + "。"
        if tags:
            head += "标签：" + "、".join(tags) + "。"
        base_meta = {
            "year": year,
            "code": code,
            "contest": str(meta.get("contest") or ""),
            "title": title,
            "level": level,
            "methods": "，".join(methods),
            "status": status,
            "kind": "meta",
            "section": "%d %s" % (year, code),
        }
        docs.append({"id": base + ":meta", "text": head, "meta": base_meta})

        if status == "text-ready":
            for i, ch in enumerate(_chunks(body)):
                m2 = dict(base_meta)
                m2["kind"] = "text"
                docs.append({"id": "%s:t%d" % (base, i), "text": ch, "meta": m2})
    return docs


def collect_cards():
    """读 cards/*.md：写作方法论（kind=style）与代码模板（kind=code）。
    这些是**自己写的**结构化经验，不是任何人的获奖论文原文。"""
    docs = []
    for f in sorted(glob.glob(os.path.join(CARDS_DIR, "*.md"))):
        try:
            raw = open(f, "r", encoding="utf-8").read()
        except Exception:
            continue
        meta, body = _parse_frontmatter(raw)
        if not meta.get("id"):
            continue
        cid = str(meta["id"])
        kind = str(meta.get("kind") or "style")
        title = str(meta.get("title") or cid)
        methods = meta.get("methods") or []
        head = "「%s」" % title
        if methods:
            head += "涉及：" + "、".join(methods) + "。"
        base = {
            "year": 0,
            "code": "",
            "contest": str(meta.get("contest") or "both"),
            "title": title,
            "level": "",
            "methods": "，".join(methods),
            "status": "text-ready",
            "kind": kind,
            "section": "方法卡片",
        }
        for i, ch in enumerate(_chunks(body)) or [(0, head)]:
            m2 = dict(base)
            docs.append({"id": "%s:c%d" % (cid, i), "text": ch, "meta": m2})
    return docs


def collect_papers():
    """读 papers/manifest.json + papers/*.txt（由 app/pdf2text.mjs 生成）。
    私人学习用：只在本机索引，不随仓库分发。"""
    manifest = os.path.join(PAPERS_DIR, "manifest.json")
    if not os.path.exists(manifest):
        return []
    try:
        items = json.load(open(manifest, "r", encoding="utf-8"))
    except Exception:
        return []
    docs = []
    for it in items:
        if it.get("scan") or not it.get("txt"):
            continue
        txt_path = os.path.join(PAPERS_DIR, it["txt"])
        try:
            text = open(txt_path, "r", encoding="utf-8").read()
        except Exception:
            continue
        if len(text.strip()) < 200:
            continue
        base = {
            "year": int(it.get("year") or 0),
            "code": str(it.get("code") or ""),
            "contest": "CUMCM",
            "title": str(it.get("title") or it.get("id")),
            "level": "",
            "award": str(it.get("award") or ""),
            "methods": "",
            "status": "text-ready",
            "kind": "paper",
            "section": "%s %s" % (it.get("year") or "", it.get("code") or ""),
        }
        # 第一段单独入一条「题名+奖项+年份」块，方便按"哪年的什么奖"召回
        head = "«%s» %s年 %s题 %s" % (base["title"], base["year"], base["code"] or "?", base["award"] or "")
        docs.append({"id": "%s:p" % it["id"], "text": head, "meta": dict(base, kind="paper-head")})
        for i, ch in enumerate(_chunks(text, max_len=700)):
            docs.append({"id": "%s:c%d" % (it["id"], i), "text": ch, "meta": base})
    return docs


def collect_all(ns):
    """ns: notes / problems / papers / all。"""
    if ns == "notes":
        return {"notes": collect_docs()}
    if ns == "problems":
        return {"problems": collect_problems() + collect_cards()}
    if ns == "papers":
        return {"papers": collect_papers()}
    return {
        "notes": collect_docs(),
        "problems": collect_problems() + collect_cards(),
        "papers": collect_papers(),
    }


# ---------------------------------------------------------------- seekdb
DB_NAME = "cns"


def get_admin():
    """管理端：唯一的建库入口（Client 没有 create_database）。"""
    import pyseekdb
    os.makedirs(DB_PATH, exist_ok=True)
    return pyseekdb.AdminClient(path=DB_PATH)


def ensure_db():
    """嵌入式实例里库不会自动存在，先建出来。"""
    adm = get_admin()
    try:
        names = [str(x) for x in (adm.list_databases() or [])]
    except Exception:
        names = []
    exists = any(n == DB_NAME or n.endswith("/" + DB_NAME) or n.endswith("." + DB_NAME) for n in names)
    if not exists:
        adm.create_database(DB_NAME)
        names = names + [DB_NAME]
    return names


def get_client():
    import pyseekdb
    os.makedirs(DB_PATH, exist_ok=True)
    ensure_db()
    return pyseekdb.Client(path=DB_PATH, database=DB_NAME)


# serve 模式下必须缓存：每次新建 Client 都会重新加载原生引擎（约 6 秒），
# 缓存之后热查询只要 0.4 秒。
_CLIENT = None
_COLLS = {}


def get_client_cached():
    global _CLIENT
    if _CLIENT is None:
        _CLIENT = get_client()
    return _CLIENT


def get_collection_cached(ns="notes"):
    c = get_client_cached()
    if ns not in _COLLS:
        _COLLS[ns] = get_collection(c, ns=ns, create=False)
    return _COLLS[ns]


def get_collection(client, ns="notes", create=False, recreate=False):
    """取集合；recreate=True 时先删再建。维度必须与 DIM 一致，否则报 1210。"""
    import pyseekdb
    name = COLLECTIONS[ns]
    if recreate:
        try:
            client.delete_collection(name)
        except Exception:
            pass
    # 维度与默认 schema 一致（384）；sync_mode=immediate 让索引**同步**更新 ——
    # 否则入库后要等一两分钟索引才建好，演示时"重建→立刻查"会查不到东西（踩过）。
    cfg = pyseekdb.Schema(
        vector_index=pyseekdb.VectorIndexConfig(
            hnsw=pyseekdb.HNSWConfiguration(dimension=DIM, distance="cosine", sync_mode="immediate")
        )
    )
    last = None
    for fn_name in ("get_or_create_collection", "create_collection", "get_collection"):
        fn = getattr(client, fn_name, None)
        if not fn:
            continue
        if fn_name == "get_collection" and (create or recreate):
            continue
        if fn_name == "create_collection" and not (create or recreate):
            continue
        # 先带显式 schema（同步索引），失败再退回"只给名字"的默认 schema
        for kw in (
            dict(name=name, schema=cfg),
            dict(name=name),
        ):
            try:
                return fn(**kw)
            except TypeError as e:
                last = e
                continue
            except Exception as e:
                last = e
                break
    raise RuntimeError("集合不可用：%s" % (last,))


def cmd_probe(_args):
    import pyseekdb
    print("pyseekdb:", getattr(pyseekdb, "__version__", "?"))
    try:
        adm = get_admin()
        print("admin databases:", [str(x) for x in (adm.list_databases() or [])])
        names = ensure_db()
        print("after ensure:", names)
        c = pyseekdb.Client(path=DB_PATH, database=DB_NAME)
        print("client ok, collections:", c.list_collections())
    except Exception as e:
        print("probe failed:", type(e).__name__, e)
        return 1
    return 0


def cmd_init(args):
    c = get_client()
    ns_list = ["notes", "problems", "papers"] if args.ns == "all" else [args.ns]
    out = []
    for ns in ns_list:
        col = get_collection(c, ns=ns, create=True, recreate=True)
        out.append({"ns": ns, "collection": getattr(col, "name", COLLECTIONS[ns]), "dim": DIM})
    print(json.dumps({"ok": True, "collections": out}, ensure_ascii=False))
    return 0


def cmd_ingest(args):
    c = get_client()
    groups = collect_all(args.ns)
    t0 = time.time()
    result = {}
    for ns, docs in groups.items():
        col = get_collection(c, ns=ns, create=True, recreate=bool(args.reset))
        if not docs:
            result[ns] = {"ok": False, "error": "没有可入库的文本"}
            continue
        total = 0
        B = 64
        for i in range(0, len(docs), B):
            batch = docs[i:i + B]
            col.add(
                ids=[d["id"] for d in batch],
                documents=[d["text"] for d in batch],
                embeddings=embed_texts([d["text"] for d in batch]),
                metadatas=[
                    d.get("meta") or {k: v for k, v in d.items() if k not in ("id", "text")}
                    for d in batch
                ],
            )
            total += len(batch)
            print("  [%s] %d/%d" % (ns, total, len(docs)), file=sys.stderr)
        result[ns] = {"ok": True, "docs": total, "collection": COLLECTIONS[ns]}
    print(json.dumps({
        "ok": all(v.get("ok") for v in result.values()),
        "collections": result,
        "chunks": sum(v.get("docs", 0) for v in result.values()),
        "took_ms": int((time.time() - t0) * 1000),
    }, ensure_ascii=False))
    return 0


def _match(meta, args):
    """结构化过滤（题库还小，在 Python 侧过滤足够；大了再下推 seekdb 的 where）。"""
    meta = meta or {}
    if getattr(args, "contest", "") and str(args.contest).upper() not in str(meta.get("contest") or "").upper():
        return False
    if args.year and str(meta.get("year")) != str(args.year):
        return False
    if args.code and str(meta.get("code") or "").upper() != str(args.code).upper():
        return False
    if args.level and args.level not in str(meta.get("level") or ""):
        return False
    if args.method and args.method not in str(meta.get("methods") or ""):
        return False
    return True


def _brute_search(col, qv, want):
    """兜底检索：取出全量向量在本地算余弦。
    为什么需要：pyseekdb 的 query 在索引里有未建索引的行时，会返回 distance=None，
    然后它自己 float(None) 抛 TypeError（只在返回第 2 条起出现）。本地余弦不受影响。
    规模：5000 行 × 384 维 ≈ 0.4 秒，完全够用。"""
    import numpy as np
    g = col.get(limit=200000, include=["embeddings", "documents", "metadatas"])
    ids = g.get("ids") or []
    emb = g.get("embeddings") or []
    docs = g.get("documents") or []
    metas = g.get("metadatas") or []
    if not ids or not emb:
        return []
    M = np.asarray(emb, dtype="float32")
    q = np.asarray(qv, dtype="float32")
    sims = M @ q
    order = np.argsort(-sims)
    out = []
    for i in order:
        out.append({
            "id": ids[i],
            "text": docs[i] if i < len(docs) else "",
            "meta": metas[i] if i < len(metas) else {},
            "distance": float(1.0 - float(sims[i])),
        })
        if len(out) >= max(want * 6, 40):
            break
    return out


def cmd_search(args):
    col = get_collection_cached(args.ns)
    q = args.q.strip()
    if not q:
        print(json.dumps({"ok": False, "error": "空查询"}, ensure_ascii=False))
        return 1
    has_filter = bool(args.year or args.code or args.level or args.method or getattr(args, "contest", ""))
    want = int(args.k)
    # 有过滤条件时多召回一些，过滤后再截断
    n = max(want * 4, 40) if has_filter else want
    qv = embed_texts([q])[0]

    raw = []
    try:
        # 显式 include distances：不传时 pyseekdb 返回的 distance 可能是 None
        res = col.query(query_embeddings=[qv], n_results=n, include=["documents", "metadatas", "distances"])
        ids = (res.get("ids") or [[]])[0]
        docs = (res.get("documents") or [[]])[0]
        metas = (res.get("metadatas") or [[]])[0]
        dists = (res.get("distances") or [[]])[0]
        for i, cid in enumerate(ids):
            raw.append({
                "id": cid,
                "text": docs[i] if i < len(docs) else "",
                "meta": metas[i] if i < len(metas) else {},
                "distance": dists[i] if i < len(dists) else None,
            })
    except Exception as e:
        print("  (向量索引查询失败，改用本地余弦兜底：%s: %s)" % (type(e).__name__, e), file=sys.stderr)
        raw = _brute_search(col, qv, n if has_filter else want)

    hits = []
    for h in raw:
        if has_filter and not _match(h.get("meta"), args):
            continue
        hits.append(h)
        if len(hits) >= want:
            break
    print(json.dumps({"ok": True, "ns": args.ns, "q": q, "hits": hits}, ensure_ascii=False))
    return 0


def cmd_stats(args):
    out = {"db_path": DB_PATH, "exists": os.path.isdir(DB_PATH)}
    try:
        ns_list = ["notes", "problems", "papers"] if args.ns == "all" else [args.ns]
        cols = {}
        for ns in ns_list:
            try:
                col = get_collection_cached(ns)
                n = None
                fn = getattr(col, "count", None)
                if callable(fn):
                    try:
                        n = fn()
                    except Exception:
                        pass
                cols[ns] = {"collection": COLLECTIONS[ns], "count": n}
            except Exception as e:
                cols[ns] = {"collection": COLLECTIONS[ns], "error": str(e)[:200]}
        first = cols.get("notes") or cols.get("problems") or {}
        out.update({"ok": True, "collections": cols, "collection": first.get("collection"), "count": first.get("count")})
    except Exception as e:
        out.update({"ok": False, "error": "%s: %s" % (type(e).__name__, e)})
    print(json.dumps(out, ensure_ascii=False))
    return 0


def cmd_taxonomy(_args):
    """按方法族 / 年份统计题库（直接读文件，不连数据库）。--json 输出机器可读。"""
    docs = collect_problems() + collect_cards()
    metas = [d["meta"] for d in docs if d["meta"].get("kind") == "meta"]
    cards = {d["meta"].get("title") for d in docs if d["meta"].get("kind") in ("style", "code")}
    by_method, by_year, by_code, by_contest, ready = {}, {}, {}, {}, 0
    for m in metas:
        for fam in [x for x in str(m.get("methods") or "").split("，") if x]:
            by_method[fam] = by_method.get(fam, 0) + 1
        by_year[str(m.get("year"))] = by_year.get(str(m.get("year")), 0) + 1
        by_code[str(m.get("code"))] = by_code.get(str(m.get("code")), 0) + 1
        by_contest[str(m.get("contest") or "?")] = by_contest.get(str(m.get("contest") or "?"), 0) + 1
        if str(m.get("status")) == "text-ready":
            ready += 1
    if _args.json:
        print(json.dumps({
            "ok": True,
            "total": len(metas),
            "text_ready": ready,
            "cards": len(cards),
            "by_year": by_year,
            "by_code": by_code,
            "by_contest": by_contest,
            "by_method": by_method,
        }, ensure_ascii=False))
        return 0
    print("题库：%d 道真题（题面已补 %d 道）+ %d 张方法卡片" % (len(metas), ready, len(cards)))
    print("\n按赛事：")
    for k in sorted(by_contest):
        print("  %-6s %d" % (k, by_contest[k]))
    print("\n按年份：")
    for y in sorted(by_year):
        print("  %s  %d 道" % (y, by_year[y]))
    print("\n按题号：")
    for c in sorted(by_code):
        print("  %s 题  %d 道" % (c, by_code[c]))
    print("\n按方法族（一道题可属多族）：")
    for fam, n in sorted(by_method.items(), key=lambda x: (-x[1], x[0])):
        print("  %-10s %d" % (fam, n))
    return 0


def cmd_serve(_args):
    """常驻模式：stdin 每行一个 JSON 请求，stdout 一行 JSON 响应。
    目的：避免每次查询都重新加载 seekdb 引擎（冷启动 5–6 秒 → 热查询 0.4 秒）。"""
    import io
    import types as _types
    defaults = dict(q="", k=8, ns="notes", year=0, code="", level="", method="", contest="", reset=False, json=True)
    fns = {
        "init": cmd_init,
        "ingest": cmd_ingest,
        "search": cmd_search,
        "stats": cmd_stats,
        "taxonomy": cmd_taxonomy,
        "probe": cmd_probe,
    }
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except Exception:
            continue
        cmd = str(req.get("cmd") or "search")
        fn = fns.get(cmd)
        if not fn:
            print(json.dumps({"ok": False, "error": "unknown cmd: %s" % cmd}, ensure_ascii=False), flush=True)
            continue
        kw = dict(defaults)
        for key, val in req.items():
            if key in defaults:
                kw[key] = val
        ns = _types.SimpleNamespace(cmd=cmd, **kw)
        buf, old = io.StringIO(), sys.stdout
        sys.stdout = buf
        try:
            fn(ns)
            out = buf.getvalue()
            payload = None
            for l in reversed(out.splitlines()):
                l = l.strip()
                if l.startswith("{"):
                    payload = l
                    break
            if payload is None:
                payload = json.dumps({"ok": True}, ensure_ascii=False)
        except Exception as e:
            if os.environ.get("KB_DEBUG"):
                import traceback
                traceback.print_exc()
            payload = json.dumps({"ok": False, "error": "%s: %s" % (type(e).__name__, e)}, ensure_ascii=False)
        finally:
            sys.stdout = old
        print(payload, flush=True)
    return 0


def main():
    ap = argparse.ArgumentParser(description="CourseNoteStudio knowledge base")
    ap.add_argument("cmd", choices=["probe", "init", "ingest", "search", "stats", "taxonomy", "serve"])
    ap.add_argument("--ns", default="notes", choices=["notes", "problems", "papers", "all"])
    ap.add_argument("--q", default="")
    ap.add_argument("--k", type=int, default=8)
    ap.add_argument("--reset", action="store_true")
    ap.add_argument("--year", type=int, default=0)
    ap.add_argument("--code", default="")
    ap.add_argument("--level", default="")
    ap.add_argument("--method", default="")
    ap.add_argument("--contest", default="", help="CUMCM / MCM / ICM / both")
    ap.add_argument("--json", action="store_true", help="taxonomy 用：输出机器可读 JSON")
    args = ap.parse_args()
    fn = {
        "probe": cmd_probe,
        "init": cmd_init,
        "ingest": cmd_ingest,
        "search": cmd_search,
        "stats": cmd_stats,
        "taxonomy": cmd_taxonomy,
        "serve": cmd_serve,
    }[args.cmd]
    try:
        return fn(args)
    except Exception as e:
        if os.environ.get("KB_DEBUG"):
            import traceback
            traceback.print_exc()
        print(json.dumps({"ok": False, "error": "%s: %s" % (type(e).__name__, e)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    sys.exit(main())
