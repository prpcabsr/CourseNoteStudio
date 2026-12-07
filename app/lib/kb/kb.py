#!/usr/bin/env python3
"""课程笔记知识库（CourseNoteStudio KB）。

把课堂笔记 / 做题技巧切片、向量化，存进 **seekdb**（OceanBase 开源的单机嵌入式向量数据库）
做语义检索。产品里两个地方用它：

1. 「问 AI」：先用问题去检索最相关的笔记片段，再把片段作为上下文交给大模型 —— 
   这样问一道题时，模型能引用**你自己所有笔记**里的内容，而不只是你选中的那一段。
2. 「做题技巧」：按语义找相似的知识点 / 相似题。

子命令：
  probe                 打印 pyseekdb 的 API 轮廓（首次环境适配用）
  init                  建库与集合
  ingest [--reset]      扫描 data/projects + data/summaries，切片入库
  search --q 词 [--k 8] 语义检索
  stats                 统计

向量化：默认用**本地轻量嵌入**（字符 n-gram 哈希 + L2 归一化，512 维），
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
COLLECTION = "cns_notes"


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


def get_collection(client, create=False, recreate=False):
    """取集合；recreate=True 时先删再按 DIM 维显式建（默认 schema 是 384 维，对不上会报 1210）。"""
    import pyseekdb
    if recreate:
        try:
            client.delete_collection(COLLECTION)
        except Exception:
            pass
    # 维度与默认 schema 一致（384）。显式声明一次，避免不同版本默认值漂移。
    cfg = pyseekdb.Schema(
        vector_index=pyseekdb.VectorIndexConfig(
            hnsw=pyseekdb.HNSWConfiguration(dimension=DIM, distance="cosine")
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
        # 优先"只给名字"：让 seekdb 用它自带的默认 schema（384 维，正好匹配）
        for kw in (
            dict(name=COLLECTION),
            dict(name=COLLECTION, schema=cfg),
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


def cmd_init(_args):
    c = get_client()
    col = get_collection(c, create=True, recreate=True)
    print("collection ready:", getattr(col, "name", COLLECTION), "dim=", DIM)
    return 0


def cmd_ingest(args):
    c = get_client()
    col = get_collection(c, create=True, recreate=bool(args.reset))
    docs = collect_docs()
    if not docs:
        print(json.dumps({"ok": False, "error": "没有可入库的文本"}, ensure_ascii=False))
        return 1
    t0 = time.time()
    B = 64
    total = 0
    for i in range(0, len(docs), B):
        batch = docs[i:i + B]
        col.add(
            ids=[d["id"] for d in batch],
            documents=[d["text"] for d in batch],
            embeddings=embed_texts([d["text"] for d in batch]),
            metadatas=[{"project": d["project"], "kind": d["kind"], "section": d["section"], "t": d["t"]} for d in batch],
        )
        total += len(batch)
        print("  ingested %d/%d" % (total, len(docs)), file=sys.stderr)
    print(json.dumps({
        "ok": True, "docs": total, "chunks": len(docs),
        "took_ms": int((time.time() - t0) * 1000),
    }, ensure_ascii=False))
    return 0


def cmd_search(args):
    c = get_client()
    col = get_collection(c, create=False)
    q = args.q.strip()
    if not q:
        print(json.dumps({"ok": False, "error": "空查询"}, ensure_ascii=False))
        return 1
    qv = embed_texts([q])[0]
    res = col.query(query_embeddings=[qv], n_results=int(args.k))
    hits = []
    try:
        ids = (res.get("ids") or [[]])[0]
        docs = (res.get("documents") or [[]])[0]
        metas = (res.get("metadatas") or [[]])[0]
        dists = (res.get("distances") or [[]])[0]
        for i, cid in enumerate(ids):
            hits.append({
                "id": cid,
                "text": docs[i] if i < len(docs) else "",
                "meta": metas[i] if i < len(metas) else {},
                "distance": dists[i] if i < len(dists) else None,
            })
    except Exception as e:
        print(json.dumps({"ok": False, "error": "解析检索结果失败: %s" % e}, ensure_ascii=False))
        return 1
    print(json.dumps({"ok": True, "q": q, "hits": hits}, ensure_ascii=False))
    return 0


def cmd_stats(_args):
    out = {"db_path": DB_PATH, "exists": os.path.isdir(DB_PATH)}
    try:
        c = get_client()
        col = get_collection(c, create=False)
        n = None
        for attr in ("count", "len"):
            fn = getattr(col, attr, None)
            if callable(fn):
                try:
                    n = fn()
                    break
                except Exception:
                    pass
        out.update({"ok": True, "collection": getattr(col, "name", COLLECTION), "count": n})
    except Exception as e:
        out.update({"ok": False, "error": "%s: %s" % (type(e).__name__, e)})
    print(json.dumps(out, ensure_ascii=False))
    return 0


def main():
    ap = argparse.ArgumentParser(description="CourseNoteStudio knowledge base")
    ap.add_argument("cmd", choices=["probe", "init", "ingest", "search", "stats"])
    ap.add_argument("--q", default="")
    ap.add_argument("--k", type=int, default=8)
    ap.add_argument("--reset", action="store_true")
    args = ap.parse_args()
    fn = {"probe": cmd_probe, "init": cmd_init, "ingest": cmd_ingest, "search": cmd_search, "stats": cmd_stats}[args.cmd]
    try:
        return fn(args)
    except Exception as e:
        print(json.dumps({"ok": False, "error": "%s: %s" % (type(e).__name__, e)}, ensure_ascii=False))
        return 1


if __name__ == "__main__":
    sys.exit(main())
