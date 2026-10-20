// 「选中内容 → 右键 → 问 AI」的确定性检查（不调模型）。
// 用法：node tests/ask-check.mjs
import fs from 'node:fs';
import { askAbout } from '../app/lib/ask.mjs';

let bad = 0;
const say = (ok, name) => {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${name}`);
};

// 1) 没写问题时必须立刻报错，而不是白调一次模型
let threw = false;
try {
  await askAbout({ question: '   ', context: '选中了一段内容' });
} catch (e) {
  threw = /请先写/.test(String(e.message));
}
say(threw, '没写问题时直接报错（不会白调模型）');

// 2) 提示词里的模板字符串安全（裸反引号会把模板截断）由 tests/prompt-safety-check.mjs 统一检查，
//    这里不再自己实现一份（重复实现容易写错，反而误报）。
say(fs.existsSync('tests/prompt-safety-check.mjs'), '提示词模板安全由 prompt-safety-check.mjs 统一检查');

// 3) 提示词里的关键要求
const src = fs.readFileSync('app/lib/ask.mjs', 'utf8');
say(/(不要|不能)编造/.test(src) && /老师说过什么/.test(src), '提示词明确禁止编造课程内容');
say(/300 字以内/.test(src), '提示词有篇幅上限（回答不会太长）');
say(/不要只盯着选中的内容/.test(src), '超出笔记的问题也要认真答（不再只说"老师没讲"）');
say(/不要因为"笔记里没写"就拒答/.test(src), '明确禁止用"笔记里没写"当拒答理由');

// 4) 选中内容有长度上限，避免有人选中整篇笔记把请求撑爆
say(/slice\(0, 4000\)/.test(src), '选中内容截到 4000 字以内');

// 5) 路由存在
const server = fs.readFileSync('app/lib/server.mjs', 'utf8');
say(server.includes("'/api/ask'"), '服务端有 /api/ask 路由');
say(server.includes('askAbout'), '服务端已导入 askAbout');

// 6) 前端：全局右键菜单 + 输入框 + iframe 注入
const js = fs.readFileSync('app/public/app.js', 'utf8');
const html = fs.readFileSync('app/public/index.html', 'utf8');
const css = fs.readFileSync('app/public/style.css', 'utf8');
say(js.includes('function showCtxMenu') && js.includes('function openAsk') && js.includes('async function runAsk'), '前端有菜单/弹窗/发送三个函数');
say(js.includes('function installCtxInFrame'), '给笔记 iframe 也注入了右键菜单');
say(js.includes("closest('input, textarea')"), '输入框里不抢原生右键菜单');
say(html.includes('id="ctxMenu"') && html.includes('id="askQ"') && html.includes('id="askAnswer"'), '界面有右键菜单与问 AI 小窗');
say(css.includes('.ctx-menu') && css.includes('.ask-quote') && css.includes('.ask-answer'), '样式齐全');

// 7) 问 AI 面板改成右侧窄栏（用户要求：别占满全屏、别挡住笔记）
say(/askMask \{[^}]*justify-content: flex-end/.test(css), '问 AI 面板靠右显示（不是全屏弹窗）');
say(/askMask \{[^}]*pointer-events: none/.test(css), '面板外可以继续点笔记（不挡操作）');
say(/askMask \.ask-modal \{[^}]*width: min\(420px/.test(css), '面板宽度固定在 420px 以内');

// 8) 笔记「精简」相关：时间点不再要求、重复要删、板书原图默认带上
const fusion = fs.readFileSync('app/lib/fusion.mjs', 'utf8');
const cfg = fs.readFileSync('app/lib/config.mjs', 'utf8');
say(fusion.includes('精简是硬要求'), '笔记提示词新增「精简」硬要求');
say(fusion.includes('同一个知识点只写一次'), '提示词要求同一知识点只写一次（去重复）');
say(fusion.includes('不要在正文里写任何时间点'), '提示词禁止在正文里写时间点/时间戳');
say(!/每个知识点尽量标注时间/.test(fusion), '原来那条「每个知识点标注时间」的要求已删除');
// 板书配图：默认必须关（成稿预览保持干净），打开后只附"图型"板书
say(/includeBoardImages: false/.test(cfg), '板书原图默认关闭（成稿预览不要普通板书截图）');
say(fusion.includes('looksLikeFigureImage'), '打开板书原图时只附电路图/示意图/曲线这类图型板书');

console.log(bad ? `\n✗ ${bad} 项失败` : '\n✓ 问 AI / 笔记精简 / 板书原图 检查通过');
process.exit(bad ? 1 : 0);
