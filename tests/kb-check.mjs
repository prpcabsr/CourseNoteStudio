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
say(/choices=\["probe", "init", "ingest", "search", "stats", "taxonomy", "serve"\]/.test(py), '子命令齐全（含 serve 常驻模式）');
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
for (const k of ['kb:setup', 'kb:init', 'kb:ingest', 'kb:search', 'kb:stats', 'kb:problems', 'kb:taxonomy']) {
  say(!!pkg.scripts[k], `package.json 有 ${k}`);
}

// 8) 题库：文件、格式、双集合、同步索引
const probDir = 'problems';
const probFiles = fs.existsSync(probDir) ? fs.readdirSync(probDir).filter((f) => /^(cumcm|mcm|icm)-\d{4}-[A-F]\.md$/.test(f)) : [];
say(probFiles.length === 90, `problems/ 有 90 道真题文件（国赛30+美赛60，实际 ${probFiles.length}）`);
say(probFiles.filter((f) => f.startsWith('cumcm-')).length === 30, '国赛 30 道');
say(probFiles.filter((f) => f.startsWith('mcm-')).length === 30, '美赛 MCM 30 道');
say(probFiles.filter((f) => f.startsWith('icm-')).length === 30, '美赛 ICM 30 道');
const cardFiles = fs.existsSync('cards') ? fs.readdirSync('cards').filter((f) => f.endsWith('.md')) : [];
say(cardFiles.length === 6, `cards/ 有 6 张方法卡片（实际 ${cardFiles.length}）`);
say(fs.existsSync('problems/README.md'), 'problems/README.md 说明了格式约定');
const one = fs.existsSync('problems/cumcm-2023-C.md') ? fs.readFileSync('problems/cumcm-2023-C.md', 'utf8') : '';
for (const key of ['year:', 'code:', 'title:', 'methods:', 'status:', 'traps:']) {
  say(one.includes(key), `题目 frontmatter 含 ${key}`);
}
say(/COLLECTIONS = \{"notes": "cns_notes", "problems": "cns_problems", "papers": "cns_papers"\}/.test(py), '三个集合：笔记 / 题库 / 论文');
say(/def collect_problems\(/.test(py) && /def _parse_frontmatter\(/.test(py), '有题库收集与 frontmatter 解析');
say(/def collect_cards\(/.test(py), '有方法卡片收集（写作/代码）');
say(/sync_mode="immediate"/.test(py), '向量索引用同步模式（入库后立刻可查，否则要等一两分钟）');
say(/DIM = 384/.test(py), '维度 384 与 seekdb 默认 schema 一致');
say(server.includes("'/api/kb/taxonomy'"), '有 GET /api/kb/taxonomy');
say(/opts\.ns/.test(fs.readFileSync('app/lib/kb.mjs', 'utf8')), 'kb.mjs 检索支持指定集合');
say(fs.existsSync('比赛材料/04-数模题库-使用说明.md'), '有题库使用说明文档');

// 9) HTML 题库页 + 浏览接口
const page = fs.existsSync('app/public/problems.html') ? fs.readFileSync('app/public/problems.html', 'utf8') : '';
say(page.length > 5000 && page.includes('/api/problems/list'), 'problems.html 页面存在且调用浏览接口');
say(page.includes('语义检索') && page.includes('/api/kb/search'), '页面里有语义检索入口');
const pb = fs.readFileSync('app/lib/problembank.mjs', 'utf8');
say(/export function listProblems/.test(pb) && /export function problemStats/.test(pb), 'problembank 模块导出浏览与统计');
say(/String\(x\.contest\)\.toUpperCase\(\) === up/.test(pb), '赛事过滤用全等（CUMCM 含 MCM 子串，用 includes 会串赛事）');
say(server.includes("'/api/problems/list'") && server.includes("'/api/problems/item'"), '服务端有题库浏览与详情接口');
const htmlIdx = fs.readFileSync('app/public/index.html', 'utf8');
say(htmlIdx.includes('/problems.html'), '侧栏有题库入口');

// 10) 获奖论文（私人数据：papers/ 已 gitignore，没有就跳过）
say(fs.existsSync('app/pdf2text.mjs'), '有 PDF→文本 提取脚本（app/pdf2text.mjs）');
say(/def collect_papers\(/.test(py), '有论文集合收集（第三个集合）');
say(/PAPERS_DIR/.test(py) && /"papers": "cns_papers"/.test(py), '论文集合注册为 cns_papers');
say(/def get_client_cached\(/.test(py), '有客户端缓存（否则每次查询重新加载引擎要 6 秒）');
say(/_brute_search/.test(py), '有本地余弦兜底（pyseekdb 的 distance 可能为 None）');
say(/def cmd_serve\(/.test(py) && page.includes('获奖论文'), '有常驻 worker 模式 + 页面支持论文类目');
say(/includes\('papers'\)/.test(server) || server.includes("'papers'"), '服务端 ns 支持 papers');
const gi2 = fs.readFileSync('.gitignore', 'utf8');
say(/^papers\/$/m.test(gi2), 'papers/ 已 gitignore（私人数据不进仓库）');
const manifest = 'papers/manifest.json';
if (fs.existsSync(manifest)) {
  const mf = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  const txt = mf.filter((m) => !m.scan).length;
  say(mf.length > 50, `已抽出 ${mf.length} 本论文（可检索 ${txt} 本）`);
} else {
  console.log('· 还没有 papers/manifest.json（跑 node app/pdf2text.mjs 生成），跳过论文数量检查');
}

console.log(bad ? `\n✗ ${bad} 项失败` : '\n✓ 知识库接线检查通过');
process.exit(bad ? 1 : 0);
