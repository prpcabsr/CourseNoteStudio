// 静态检查：app.js 里引用的每个 #id，必须在 index.html 里真实存在。
//
// 为什么需要：前端是纯原生 JS，`$('#xxx')` 拿到 null 时在赋值那一刻才报错，
// 而且会让 init 中断 —— 页面看起来"什么反应都没有"。比浏览器起不来时，
// 这种静态检查是最可靠的兜底（今天无头浏览器已被沙箱 ACL 挡住，用不了）。
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')));
const html = fs.readFileSync(path.join(ROOT, 'app', 'public', 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(ROOT, 'app', 'public', 'app.js'), 'utf8');

// 去掉注释，避免注释里的示例被当成代码（注意要先算出来，下面两段都要用）
const code = js.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

// id 可能来自这几处：
//   ① index.html 静态元素
//   ② app.js 里动态拼出来的元素（innerHTML 里写 id="xxx"）
//   ③ app.js 里动态创建的元素（el.id = 'xxx'）
//   ④ 服务端渲染的笔记 HTML（render.mjs 里写 id="xxx"，预览 iframe 里才有）
//   ⑤ 注入 iframe 的样式选择器（#xxx { … }）
const render = fs.readFileSync(path.join(ROOT, 'app', 'lib', 'render.mjs'), 'utf8');
const defined = new Set([
  ...[...html.matchAll(/\bid="([^"]+)"/g)].map((m) => m[1]),
  ...[...js.matchAll(/\bid="([A-Za-z0-9_-]+)"/g)].map((m) => m[1]),
  ...[...render.matchAll(/\bid="([A-Za-z0-9_-]+)"/g)].map((m) => m[1]),
  ...[...code.matchAll(/\.id\s*=\s*'([A-Za-z0-9_-]+)'/g)].map((m) => m[1]),
  ...[...code.matchAll(/#([A-Za-z0-9_-]+)\s*\{/g)].map((m) => m[1]),
]);

// app.js 里所有 $('#xxx') / $$('#xxx') / querySelector('#xxx') / getElementById('xxx')
const used = new Map();
const add = (id, line) => {
  if (!used.has(id)) used.set(id, line);
};
code.split('\n').forEach((l, i) => {
  for (const m of l.matchAll(/\$\$?\(\s*'#([A-Za-z0-9_-]+)'/g)) add(m[1], i + 1);
  for (const m of l.matchAll(/querySelector(?:All)?\(\s*'#([A-Za-z0-9_-]+)'/g)) add(m[1], i + 1);
  for (const m of l.matchAll(/getElementById\(\s*'([A-Za-z0-9_-]+)'/g)) add(m[1], i + 1);
});

// 动态拼出来的 id（'#x' + y）不检查
const dynamic = new Set(
  [...code.matchAll(/\$\$?\(\s*'#([A-Za-z0-9_-]*?)'\s*\+/g)].map((m) => m[1]).filter(Boolean),
);

const missing = [...used.entries()].filter(([id]) => !defined.has(id) && !dynamic.has(id));
let bad = 0;
for (const [id, line] of missing) {
  bad++;
  console.log(`✗ app.js:${line} 引用了 #${id}，但 index.html 里没有这个元素`);
}
if (!bad) console.log(`✓ app.js 里引用的 ${used.size} 个元素 id 在 index.html 里都存在`);
process.exit(bad ? 1 : 0);
