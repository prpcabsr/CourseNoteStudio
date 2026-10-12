import fs from 'node:fs';

const h = fs.readFileSync('app/public/index.html', 'utf8');
const mainClose = h.indexOf('</main>');
const bodyClose = h.indexOf('id="drawerMask"'); // 设置抽屉在 .body 之后
const dock = h.indexOf('id="aiDock"');
const rail = h.indexOf('id="aiRail"');
const fsOverlay = h.indexOf('id="fsOverlay"');

const checks = [
  ['aiDock 在 </main> 之后', dock > mainClose],
  ['aiRail 在 </main> 之后', rail > mainClose],
  ['aiDock 在设置抽屉之前（仍在 .body 内）', dock < bodyClose],
  ['aiRail 在设置抽屉之前', rail < bodyClose],
  ['全屏预览在 </main> 之前（属于任务视图）', fsOverlay > 0 && fsOverlay < mainClose],
];
let bad = 0;
for (const [n, ok] of checks) {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${n}`);
}
console.log(bad ? `\n✗ ${bad} 项失败` : '\n✓ 页面结构正确（AI 面板在右栏）');
process.exit(bad ? 1 : 0);
