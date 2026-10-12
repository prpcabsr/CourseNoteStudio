import fs from 'node:fs';

const h = fs.readFileSync('app/public/index.html', 'utf8');
const css = fs.readFileSync('app/public/style.css', 'utf8');
const js = fs.readFileSync('app/public/app.js', 'utf8');
const mainClose = h.indexOf('</main>');
const bodyClose = h.indexOf('id="drawerMask"'); // 设置抽屉在 .body 之后
const dock = h.indexOf('id="aiDock"');
const rail = h.indexOf('id="aiRail"');
const fsOverlay = h.indexOf('id="fsOverlay"');

const dockCss = (css.match(/\.ai-dock\s*\{[^}]*\}/) || [''])[0];
const railCss = (css.match(/\.ai-rail\s*\{[^}]*\}/) || [''])[0];

const checks = [
  ['aiDock 在 </main> 之后', dock > mainClose],
  ['aiRail 在 </main> 之后', rail > mainClose],
  ['aiDock 在设置抽屉之前（仍在 .body 内）', dock < bodyClose],
  ['aiRail 在设置抽屉之前', rail < bodyClose],
  ['全屏预览在 </main> 之前（属于任务视图）', fsOverlay > 0 && fsOverlay < mainClose],
  // 关键回归：面板改成固定定位，无论 DOM 嵌套怎样都贴在右边，
  // 不会再出现「问 AI 跑到左下角」
  ['AI 面板固定贴在右边', /position:\s*fixed/.test(dockCss) && /right:\s*0/.test(dockCss)],
  ['AI 窄边按钮也固定贴右边', /position:\s*fixed/.test(railCss) && /right:\s*0/.test(railCss)],
  ['面板展开时主区让出右边距', css.includes('body.ai-open .main') && js.includes("classList.toggle('ai-open'")],
];
let bad = 0;
for (const [n, ok] of checks) {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${n}`);
}
console.log(bad ? `\n✗ ${bad} 项失败` : '\n✓ 页面结构正确（AI 面板在右栏）');
process.exit(bad ? 1 : 0);
