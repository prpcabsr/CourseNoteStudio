// 把"历年数学建模国赛获奖论文"的 PDF 批量抽成纯文本 + manifest.json，供知识库入库。
//
// 用法：
//   node app/pdf2text.mjs                      # 用默认路径（桌面上那个文件夹）
//   node app/pdf2text.mjs --dir "D:\papers"    # 指定目录
//   node app/pdf2text.mjs --force              # 忽略已有 txt，全部重抽
//
// 输出（都在 papers/ 下，已 gitignore —— 私人学习用，不进仓库）：
//   papers/<year>-<code>-<序号>.txt   每本论文的全文
//   papers/manifest.json              元数据清单（年份/题号/奖项/标题/页数/字符数/是否扫描件）
//
// 为什么要抽成 txt：入库只吃文本；PDF 原件留在原处不动，抽出来的文本可以随时重建。
import fs from 'node:fs';
import path from 'node:path';
import * as mupdf from 'mupdf';

const HERE = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const ROOT = path.resolve(HERE, '..');
const OUT = path.join(ROOT, 'papers');
const MANIFEST = path.join(OUT, 'manifest.json');

const argv = process.argv.slice(2);
const getArg = (k, d) => {
  const i = argv.indexOf(k);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};
const DIR =
  getArg('--dir', '') ||
  path.join(process.env.USERPROFILE || '', 'Desktop', '模电图片', '第一题图片', '历年数学建模国赛获奖论文+比赛模版（尽快保存以免失效）(1)');
const FORCE = argv.includes('--force');
const MIN_CHARS = 300; // 少于这个字符数视为扫描件

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.pdf$/i.test(e.name)) out.push(p);
  }
  return out;
}

const dirYear = (p) => {
  for (const seg of p.split(path.sep)) {
    const m = seg.match(/(20\d{2})年/);
    if (m) return m[1];
  }
  const m = path.basename(p).match(/(20\d{2})/);
  return m ? m[1] : '';
};

const parseCode = (b) => {
  let m = b.match(/([A-F])\s*题/i);
  if (m) return m[1].toUpperCase();
  m = b.match(/(20\d{2})\s*([A-F])(?![A-Za-z])/);
  if (m) return m[2].toUpperCase();
  m = b.match(/(?:^|\D)([A-F])(?=[：:.\s])/);
  if (m) return m[1].toUpperCase();
  m = b.match(/^\d{2}\s*([A-Fa-f])\s*\d/);
  if (m) return m[1].toUpperCase();
  return '';
};

const parseAward = (b) => {
  const m = b.match(/(国[一二三]|国家[一二三]等奖|特等奖|MATLAB创新奖|IBM\s*SPSS|一[等奖]{1,2}|二[等奖]{1,2}|三[等奖]{1,2})/i);
  return m ? m[1] : '';
};

const parseTitle = (b) => {
  // 去掉开头的年份/奖项/题号段，取分隔符后的标题
  const cleaned = b
    .replace(/^\s*\[?[^\]]*?\]?\s*/, (s) => (s.length < 2 ? '' : s))
    .replace(/^(?:\[[^\]]*\]\s*)?/i, '');
  const m = cleaned.match(/[-—–_：:]\s*(.+)$/);
  let t = (m ? m[1] : cleaned).trim();
  t = t.replace(/^\[[^\]]*\]\s*/, '').replace(/^\d{4}\s*/, '').trim();
  return t || b;
};

function slug(s) {
  return String(s)
    .replace(/[\\/:*?"<>|\s]+/g, '_')
    .replace(/_{2,}/g, '_')
    .slice(0, 60);
}

function extract(file) {
  const buf = fs.readFileSync(file);
  const doc = mupdf.Document.openDocument(buf, 'application/pdf');
  const pages = doc.countPages();
  const parts = [];
  for (let i = 0; i < pages; i++) {
    try {
      const page = doc.loadPage(i);
      const st = page.toStructuredText('preserve-whitespace');
      parts.push(st.asText());
    } catch {
      parts.push('');
    }
  }
  const text = parts
    .join('\n\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{4,}/g, '\n\n\n')
    .trim();
  return { text: text.replace(/^\uFEFF/, ''), pages };
}

const files = fs.existsSync(DIR) ? walk(DIR) : [];
if (!files.length) {
  console.error('找不到 PDF：' + DIR);
  process.exit(1);
}
fs.mkdirSync(OUT, { recursive: true });
let manifest = [];
if (fs.existsSync(MANIFEST)) {
  try {
    manifest = JSON.parse(fs.readFileSync(MANIFEST, 'utf8'));
  } catch {
    manifest = [];
  }
}
const byFile = new Map(manifest.map((m) => [m.file, m]));
const counter = new Map();

console.log(`扫描到 ${files.length} 个 PDF，输出到 papers/`);
let ok = 0;
let scan = 0;
let fail = 0;
let skip = 0;

files.sort().forEach((file, idx) => {
  const base = path.basename(file, path.extname(file));
  const year = dirYear(file) || '';
  const code = parseCode(base);
  const award = parseAward(base);
  const title = parseTitle(base);
  const key = `${year || 'x'}${code || 'x'}`;
  const n = (counter.get(key) || 0) + 1;
  counter.set(key, n);
  const id = `${year || 'x'}-${code || 'x'}-${String(n).padStart(2, '0')}`;
  const txtName = `${id}.txt`;
  const txtPath = path.join(OUT, txtName);

  const prev = byFile.get(file);
  if (prev && prev.txt && fs.existsSync(path.join(OUT, prev.txt)) && !FORCE) {
    skip++;
    manifest = manifest.map((m) => (m.file === file ? { ...m, id, year, code, award, title, txt: prev.txt } : m));
    return;
  }

  process.stdout.write(`[${idx + 1}/${files.length}] ${base.slice(0, 50)} … `);
  try {
    const { text, pages } = extract(file);
    const chars = text.replace(/\s+/g, '').length;
    if (chars < MIN_CHARS) {
      scan++;
      console.log(`扫描件（${chars} 字）→ 只登记不建文本`);
      fs.writeFileSync(txtPath, '', 'utf8');
    } else {
      fs.writeFileSync(txtPath, text, 'utf8');
      ok++;
      console.log(`${pages} 页 / ${chars} 字`);
    }
    const rec = {
      id,
      year,
      code,
      award,
      title,
      file,
      folder: path.basename(path.dirname(file)),
      pages,
      chars,
      scan: chars < MIN_CHARS,
      txt: txtName,
      at: new Date().toISOString().slice(0, 10),
    };
    manifest = manifest.filter((m) => m.file !== file).concat(rec);
  } catch (e) {
    fail++;
    console.log('失败：' + e.message.slice(0, 60));
  }
});

// 清掉已不存在的文件
manifest = manifest.filter((m) => fs.existsSync(m.file));
manifest.sort((a, b) => String(a.year).localeCompare(String(b.year)) || String(a.code).localeCompare(String(b.code)) || String(a.id).localeCompare(String(b.id)));
fs.writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2), 'utf8');

console.log(`\n完成：成功 ${ok}，扫描件 ${scan}，失败 ${fail}，跳过 ${skip}（已存在）`);
console.log(`manifest：papers/manifest.json（${manifest.length} 条）`);
