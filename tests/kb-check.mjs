// 知识库（seekdb 向量检索）的确定性检查 —— 不启动数据库也能跑。
// 用法：node tests/kb-check.mjs
import fs from 'node:fs';
import { kbStatus } from '../app/lib/kb.mjs';

let bad = 0;
const say = (ok, name) => {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${name}`);
};

// 1) 环境探测必须安全：没有 venv 时也只能返回 available:false，不能抛异常
const st = kbStatus();
say(typeof st.available === 'boolean', 'kbStatus() 返回布尔可用性，不抛异常');
say(st.available || st.hint, '不可用时给出安装提示（npm run kb:setup）');

// 2) 服务端接线
const server = fs.readFileSync('app/lib/server.mjs', 'utf8');
say(server.includes("'/api/kb/stats'"), '有 GET /api/kb/stats');
say(server.includes("'/api/kb/search'"), '有 /api/kb/search');
say(server.includes("'/api/kb/ingest'"), '有 POST /api/kb/ingest');
say(server.includes('kbSearch(') && server.includes('kbStatus()'), '路由已接入 kb 模块');
say(/body\.useKb !== false && kbStatus\(\)\.available/.test(server), '问 AI 时会先做知识库检索（可用时）');
say(/refs/.test(server) && /kb: \{ available/.test(server), '检索结果作为 refs 交给模型并回传统计');

// 3) ask.mjs 要能接收 refs，并且提示词里说明了可以引用
const ask = fs.readFileSync('app/lib/ask.mjs', 'utf8');
say(/refs = \[\]/.test(ask) && /知识库检索到的相关笔记/.test(ask), 'ask.mjs 支持知识库片段上下文');
say(/不要照抄长段/.test(ask), '提示词要求引用但不照抄长段');

// 4) Python 侧：切片 / 向量化 / 子命令齐全
const py = fs.readFileSync('app/lib/kb/kb.py', 'utf8');
say(/def _chunks\(/.test(py) && /def embed_texts\(/.test(py), '有切片与向量化实现');
say(/choices=\["probe", "init", "ingest", "search", "stats"\]/.test(py), '子命令齐全（probe/init/ingest/search/stats）');
say(/DIM = 384/.test(py) && /pyseekdb/.test(py), '使用 384 维本地向量（与 seekdb 默认 schema 一致）+ pyseekdb');

// 5) 界面：设置面板里有知识库区块，问 AI 回答会显示引用数
const html = fs.readFileSync('app/public/index.html', 'utf8');
const js = fs.readFileSync('app/public/app.js', 'utf8');
say(html.includes('id="kbBox"') && html.includes('id="btnKbRebuild"') && html.includes('id="kbHits"'), '设置面板有知识库区块');
say(js.includes('async function rebuildKb') && js.includes('async function testKb') && js.includes('refreshKb'), '前端有重建/测试/状态三个函数');
say(/已从知识库检索到/.test(js), '问 AI 回答里会显示引用了多少段笔记');

// 6) 目录与忽略规则：venv 不能进仓库
const gi = fs.readFileSync('.gitignore', 'utf8');
say(/\.kb-venv\//.test(gi), '.kb-venv 已被 git 忽略（几百 MB，不能提交）');
say(fs.existsSync('app/kb-setup.mjs'), '有 npm run kb:setup 的一键安装脚本');

// 7) package.json 脚本
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
for (const k of ['kb:setup', 'kb:init', 'kb:ingest', 'kb:search', 'kb:stats']) {
  say(!!pkg.scripts[k], `package.json 有 ${k}`);
}

console.log(bad ? `\n✗ ${bad} 项失败` : '\n✓ 知识库接线检查通过');
process.exit(bad ? 1 : 0);
