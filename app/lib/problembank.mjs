// 题库（problems/ + cards/）的文件读取层：给 /api/problems/* 用。
//
// 为什么要单独一层：题库是 **Markdown 源文件**，浏览/详情不需要向量检索，
// 直接读文件比查库快，也不依赖 seekdb 是否就绪（库里只做语义召回）。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const PROB_DIR = path.join(ROOT, 'problems');
const CARD_DIR = path.join(ROOT, 'cards');
const PAPER_DIR = path.join(ROOT, 'papers');

/** 极简 frontmatter 解析：只认 `key: value` 与 `key: [a, b]`（与 kb.py 保持一致）。 */
function parseFrontmatter(text) {
  const m = String(text || '').match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n/);
  if (!m) return { meta: {}, body: String(text || '') };
  const meta = {};
  for (const raw of m[1].split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#')) continue;
    const i = line.indexOf(':');
    if (i < 0) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    v = v.replace(/\s+#.*$/, '').trim();
    if (v.startsWith('[') && v.endsWith(']')) {
      const inner = v.slice(1, -1).trim();
      meta[k] = inner ? inner.split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean) : [];
    } else {
      meta[k] = v.replace(/^["']|["']$/g, '');
    }
  }
  return { meta, body: String(text).slice(m[0].length) };
}

function scan(dir, kindOf) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.md') || name.startsWith('_') || name.toUpperCase() === 'README.MD') continue;
    const full = path.join(dir, name);
    let raw = '';
    try {
      raw = fs.readFileSync(full, 'utf8');
    } catch {
      continue;
    }
    const { meta, body } = parseFrontmatter(raw);
    const id = name.replace(/\.md$/, '');
    const kind = kindOf ? kindOf(meta, id) : String(meta.kind || 'problem');
    out.push({
      id,
      file: path.relative(ROOT, full).replace(/\\/g, '/'),
      kind,
      year: Number(meta.year) || 0,
      code: String(meta.code || ''),
      contest: String(meta.contest || (kind === 'problem' ? 'CUMCM' : 'both')),
      title: String(meta.title || id),
      level: String(meta.level || ''),
      methods: Array.isArray(meta.methods) ? meta.methods : [],
      tags: Array.isArray(meta.tags) ? meta.tags : [],
      status: String(meta.status || 'text-ready'),
      source: String(meta.source || ''),
      body,
      bodyLen: body.replace(/<!--[\s\S]*?-->/g, '').trim().length,
    });
  }
  return out;
}

let cache = null;
/** 获奖论文（由 app/pdf2text.mjs 抽出）：从 manifest 读元数据，正文按需读 txt。 */
function scanPapers() {
  const man = path.join(PAPER_DIR, 'manifest.json');
  if (!fs.existsSync(man)) return [];
  let items = [];
  try {
    items = JSON.parse(fs.readFileSync(man, 'utf8'));
  } catch {
    return [];
  }
  return items.map((m) => ({
    id: String(m.id),
    file: `papers/${m.txt || ''}`,
    kind: 'paper',
    year: Number(m.year) || 0,
    code: String(m.code || ''),
    contest: 'CUMCM',
    title: String(m.title || m.id),
    level: '',
    award: String(m.award || ''),
    methods: [],
    tags: [],
    pages: Number(m.pages) || 0,
    chars: Number(m.chars) || 0,
    scan: !!m.scan,
    status: m.scan ? 'scan' : 'text-ready',
    source: '',
    body: '', // 懒加载：详情时再读 txt
    bodyLen: Number(m.chars) || 0,
  }));
}

/** 读取全部条目（进程内缓存 5 秒，避免每次请求都扫盘）。 */
export function allItems() {
  const now = Date.now();
  if (cache && now - cache.at < 5000) return cache.items;
  const problems = scan(PROB_DIR, null).map((x) => ({ ...x, kind: 'problem' }));
  const cards = scan(CARD_DIR, () => 'card').map((x) => ({
    ...x,
    kind: x.kind === 'card' ? (String(x.status) && x.id.startsWith('code-') ? 'code' : 'style') : x.kind,
  }));
  // cards 里 kind 用文件名前缀判断更可靠
  for (const c of cards) c.kind = c.id.startsWith('code-') ? 'code' : 'style';
  const items = [...problems, ...cards, ...scanPapers()];
  cache = { at: now, items };
  return items;
}

export function problemStats() {
  const items = allItems();
  const problems = items.filter((x) => x.kind === 'problem');
  const papers = items.filter((x) => x.kind === 'paper');
  const byContest = {};
  const byMethod = {};
  const byYear = {};
  for (const p of problems) {
    byContest[p.contest || '?'] = (byContest[p.contest || '?'] || 0) + 1;
    byYear[p.year] = (byYear[p.year] || 0) + 1;
    for (const m of p.methods) byMethod[m] = (byMethod[m] || 0) + 1;
  }
  return {
    total: problems.length,
    cards: items.filter((x) => x.kind === 'style' || x.kind === 'code').length,
    papers: papers.length,
    scans: papers.filter((p) => p.scan).length,
    paperChars: papers.reduce((a, p) => a + (p.bodyLen || 0), 0),
    textReady: problems.filter((p) => p.status === 'text-ready').length,
    byContest,
    byYear,
    byMethod,
    metaOnly: problems.filter((p) => p.status !== 'text-ready').length,
    yearRange: problems.length
      ? [Math.min(...problems.map((p) => p.year)), Math.max(...problems.map((p) => p.year))]
      : [0, 0],
  };
}

/** 浏览列表：结构化筛选（不需要向量）。 */
export function listProblems({ contest = '', year = 0, code = '', method = '', kind = '' } = {}) {
  let items = allItems();
  if (kind) items = items.filter((x) => x.kind === kind);
  if (contest) {
    // 必须全等：'CUMCM'.includes('MCM') 竟然为 true（C-U-M-C-M），会串赛事
    const up = String(contest).toUpperCase();
    items = items.filter((x) => String(x.contest).toUpperCase() === up);
  }
  if (year) items = items.filter((x) => x.year === Number(year));
  if (code) items = items.filter((x) => String(x.code).toUpperCase() === String(code).toUpperCase());
  if (method) items = items.filter((x) => x.methods.some((m) => m.includes(method)));
  // 排序：真题按 年份降序 → 赛事 → 题号；卡片居中；论文最后
  const rank = (x) => (x.kind === 'problem' ? 0 : x.kind === 'paper' ? 2 : 1);
  items.sort((a, b) => rank(a) - rank(b) || b.year - a.year || String(a.contest).localeCompare(String(b.contest)) || a.code.localeCompare(b.code));
  return items.map(({ body, ...rest }) => rest);
}

export function getItem(id) {
  const it = allItems().find((x) => x.id === String(id));
  if (!it) return null;
  if (it.kind === 'paper' && !it.body) {
    // 论文正文懒加载：200 本全读进来太慢，点开哪本读哪本
    try {
      it.body = fs.readFileSync(path.join(ROOT, it.file), 'utf8');
    } catch {
      it.body = '';
    }
  }
  return it;
}
