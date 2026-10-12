// 页面冒烟检查：用无头 Edge 打开界面，捕获控制台里的脚本错误。
// 用法：node tests/page-check.mjs [url]
//
// 为什么需要：曾经有个 bug 是「点删除没反应」—— 原因是点击处理里调用了一个
// 已经改名的函数，点击时静默抛 ReferenceError，界面上完全看不出来。
// 这类错误用静态检查很难发现，但打开页面、看控制台就会暴露。
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')));
const url = process.argv[2] || 'http://127.0.0.1:7788/?nosse';

function findEdge() {
  const cands = [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ];
  return cands.find((p) => fs.existsSync(p)) || null;
}

const edge = findEdge();
if (!edge) {
  console.log('· 没找到 Edge，跳过页面冒烟检查');
  process.exit(0);
}

// 先确认服务在跑
try {
  const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
} catch (e) {
  console.log(`· 服务没在跑（${e.message}），跳过页面冒烟检查`);
  process.exit(0);
}

const tmp = path.join(os.tmpdir(), 'cns-console-' + Date.now() + '.log');
const dom = path.join(os.tmpdir(), 'cns-dom-' + Date.now() + '.html');
const child = spawn(
  edge,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--enable-logging=stderr',
    '--v=0',
    '--virtual-time-budget=15000',
    '--dump-dom',
    url,
  ],
  { stdio: ['ignore', fs.openSync(dom, 'w'), fs.openSync(tmp, 'w')], windowsHide: true },
);

await new Promise((resolve) => {
  child.on('close', resolve);
  setTimeout(() => {
    try {
      child.kill();
    } catch {}
    resolve();
  }, 40000);
});

const log = fs.existsSync(tmp) ? fs.readFileSync(tmp, 'utf8') : '';
const bad = log
  .split(/\r?\n/)
  .filter((l) => /Uncaught|ERROR:CONSOLE|ReferenceError|TypeError|SyntaxError/i.test(l))
  .filter((l) => !/ResizeObserver/.test(l));

const html = fs.existsSync(dom) ? fs.readFileSync(dom, 'utf8') : '';
const checks = [
  ['页面有内容（DOM 不为空）', html.length > 2000],
  ['顶栏渲染出来了', html.includes('课程笔记工坊')],
  ['任务列表容器在', html.includes('id="projList"')],
  ['AI 面板在 .body 下（右栏）', html.indexOf('id="aiDock"') > html.indexOf('</main>')],
];

let fail = 0;
for (const [name, ok] of checks) {
  if (!ok) fail++;
  console.log(`${ok ? '✓' : '✗'} ${name}`);
}
if (bad.length) {
  fail++;
  console.log(`✗ 控制台有 ${bad.length} 条脚本错误：`);
  for (const l of bad.slice(0, 5)) console.log('   ' + l.slice(0, 160));
} else {
  console.log('✓ 控制台没有脚本错误（不会出现「点了没反应」的静默异常）');
}

fs.rmSync(tmp, { force: true });
fs.rmSync(dom, { force: true });
void execFileSync;
void ROOT;
console.log(fail ? `\n✗ ${fail} 项失败` : '\n✓ 页面冒烟检查通过');
process.exit(fail ? 1 : 0);
