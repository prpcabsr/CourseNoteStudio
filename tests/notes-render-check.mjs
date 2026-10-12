// 成稿渲染自检：检查最近出稿的任务里公式有没有变成源码。
//
// 为什么需要：用户反馈过「公式显示成源码」—— 数据没问题、KaTeX 也没报错，
// 只是多行 $$ 块没被当成公式。这类问题要每次出稿后检查一次。
//
// 用法：node tests/notes-render-check.mjs [projectId]
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')));
const DIR = path.join(ROOT, 'data', 'projects');

function pick() {
  if (process.argv[2]) return process.argv[2];
  if (!fs.existsSync(DIR)) return null;
  const ids = fs
    .readdirSync(DIR)
    .filter((d) => fs.existsSync(path.join(DIR, d, 'out', 'notes.html')))
    .map((d) => ({ d, t: fs.statSync(path.join(DIR, d, 'out', 'notes.html')).mtimeMs }))
    .sort((a, b) => a.t - b.t);
  return ids.length ? ids[ids.length - 1].d : null;
}

const id = pick();
if (!id) {
  console.log('· 还没有任何成稿，跳过渲染检查');
  process.exit(0);
}
const htmlPath = path.join(DIR, id, 'out', 'notes.html');
if (!fs.existsSync(htmlPath)) {
  console.log(`· 任务 ${id} 还没有成稿，跳过`);
  process.exit(0);
}
const html = fs.readFileSync(htmlPath, 'utf8');
const docPath = path.join(DIR, id, 'work', 'doc.json');
const doc = fs.existsSync(docPath) ? JSON.parse(fs.readFileSync(docPath, 'utf8')) : { sections: [] };

// 去掉已经排版好的公式后，正文里不该再有 LaTeX 命令源码。
// 注意：KaTeX 会在 MathML 的 <annotation> 里保留原始 TeX（这是正常的），
// 所以必须连 <math>…</math> 整块一起排掉，否则会误报。
const bodyOnly = html
  .replace(/<math[\s\S]*?<\/math>/g, '')
  .replace(/<annotation[\s\S]*?<\/annotation>/g, '')
  .replace(/<span class="katex[\s\S]*?<\/span><\/span>/g, '')
  .replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/<script[\s\S]*?<\/script>/g, '');
const leaked = [...new Set([...bodyOnly.matchAll(/\\[a-zA-Z]{2,}/g)].map((m) => m[0]))];
const katexErrors = (html.match(/katex-error/g) || []).length;
let multilineMath = 0;
for (const s of doc.sections || []) if (/\$\$[ \t]*\r?\n/.test(String(s.markdown || ''))) multilineMath++;

const checks = [
  ['成稿里没有 LaTeX 源码泄露', leaked.length === 0, leaked.slice(0, 5).join(' ')],
  ['没有 KaTeX 排版报错', katexErrors === 0, katexErrors ? `${katexErrors} 处` : ''],
  ['源文档里的多行 $$ 块已能正常排版', multilineMath === 0 || html.includes('katex-display'), `多行公式 ${multilineMath} 处`],
  ['成稿里有排版好的公式', html.includes('katex')],
];

let bad = 0;
console.log(`  检查任务：${id}（${String(doc.title || '').slice(0, 30)}）\n`);
for (const [name, ok, extra] of checks) {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${name}${extra ? '  → ' + extra : ''}`);
}
console.log(bad ? `\n✗ ${bad} 项失败（公式可能会显示成源码）` : '\n✓ 渲染检查通过');
process.exit(bad ? 1 : 0);
