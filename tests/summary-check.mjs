// 「整章做题技巧」的确定性部分：可勾选列表、历史记录、读取。
// 用法：node tests/summary-check.mjs
import fs from 'node:fs';
import { listPickable, listSummaries, loadSummary, generateSummary, planToMarkdown, healPlan } from '../app/lib/summary.mjs';
import { listProjects } from '../app/lib/project.mjs';

let bad = 0;
const say = (ok, name) => {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${name}`);
};

// 1) 可勾选列表：每个任务带上它的章节
const projects = listProjects();
const pick = listPickable(projects);
say(Array.isArray(pick), '能列出可选任务');
say(
  pick.every((p) => Array.isArray(p.sections)),
  '每个任务都带章节列表',
);
const withSecs = pick.filter((p) => p.sections.length);
if (withSecs.length) {
  const p = withSecs[0];
  say(
    p.sections.every((s) => typeof s.index === 'number' && typeof s.title === 'string' && s.chars >= 0),
    `章节条目字段完整（示例：${p.sections[0].index + 1}. ${p.sections[0].title}）`,
  );
  say(
    p.sections.every((s) => typeof s.titleHtml === 'string' && s.titleHtml.length > 0),
    '章节条目带渲染好的 titleHtml（标题里的公式不会露成源码）',
  );
  say(
    p.sections.every((s) => !/\\[a-zA-Z]{2,}/.test(s.titleHtml) || s.titleHtml.includes('katex')),
    'titleHtml 里没有裸露的 LaTeX 源码',
  );
} else {
  console.log('· 没有已完成的任务，跳过章节检查');
}

// 2) 不勾选任何节时必须报错，而不是发一次空请求
let threw = false;
try {
  await generateSummary({ picks: [] });
} catch {
  threw = true;
}
say(threw, '没勾选任何节时直接报错（不会白调模型）');

// 3) 历史总结列表 + 读取
const list = listSummaries();
say(Array.isArray(list), '能列出历史总结');
if (list.length) {
  say(
    list.every((s, i) => i === 0 || String(list[i - 1].at) >= String(s.at)),
    '历史总结按时间倒序',
  );
  const one = loadSummary(list[0].id);
  say(!!one && typeof one.markdown === 'string' && one.markdown.length > 50, '能读回总结正文');
  say(!!one.html && one.html.includes('<'), '总结带渲染好的 HTML');
  say(Array.isArray(one.sources) && one.sources.length > 0, '总结记下了来源（哪些任务、哪些节）');
  say(
    one.sources.every((s) => s.projectId && Array.isArray(s.sections)),
    '来源结构完整（任务 + 节）',
  );
  say(loadSummary('不存在的id') === null, '读不存在的总结返回 null');
} else {
  console.log('· 还没有历史总结，跳过这部分');
}

// 4) 结构化 plan → Markdown：套路顺序必须保持、例题要带上
const plan = {
  title: '测试手册',
  covers: '覆盖测试',
  sequence: [
    { order: 1, where: '第1讲 · 第1节（00:00）', topic: '先讲 A' },
    { order: 2, where: '第2讲 · 第1节（07:00）', topic: '再讲 B' },
  ],
  patterns: [
    {
      no: 1,
      name: '看到 A 就用甲',
      when: '条件是 A',
      tool: '$\\int f = 2\\pi i$',
      steps: ['第一步'],
      pitfalls: ['别忘负号'],
      distinguish: '',
      examples: [{ where: '第1讲 · 第1节', text: '课程例题：求 A' }],
      orderNote: '第1讲 · 第1节',
    },
    {
      no: 2,
      name: '看到 B 就用乙',
      when: '条件是 B',
      tool: '$g$',
      steps: [],
      pitfalls: [],
      distinguish: '甲和乙的区别',
      examples: [],
      orderNote: '第2讲 · 第1节',
    },
  ],
  traps: ['通用易错：先看极点阶数'],
};
const md = planToMarkdown(plan);
say(md.includes('套路 1') && md.includes('套路 2'), 'plan→markdown 里两个套路都在');
say(md.indexOf('套路 1') < md.indexOf('套路 2'), 'plan→markdown 保持 plan 里的顺序（知识点逻辑顺序，不做任何按讲次的重排）');
say(md.includes('课程例题：求 A'), 'plan→markdown 带上了课程里的例题');
say(md.includes('解题过程'), 'plan→markdown 带上了例题的解题过程');
say(
  !/第\s*\d+\s*讲|第\s*\d+\s*节|\d{1,2}:\d{2}|课程位置/.test(md),
  'plan→markdown 里不出现任何讲次/节次/时间戳（用户明确不要）',
);
say(!md.includes('课程脉络'), 'plan→markdown 里没有按讲次排的课程脉络（用户明确不要）');
say(md.includes('通用易错'), 'plan→markdown 含通用易错点');

// 5) 可勾选列表要带节内时间（模型靠它判断套路的先后顺序）
if (withSecs.length) {
  const p = withSecs[0];
  say(
    p.sections.every((s) => typeof s.start === 'number' && typeof s.time === 'string'),
    '章节条目带节内开始时间（用于判断课程顺序）',
  );
}

// 6) 裸公式自动修复：模型经常漏掉 $ 定界符，界面就会露出 _{...} ^{...}
//    （用户报告过这个渲染问题，所以这里单独立几条断言盯住）
const rawPlan = {
  title: 'e^{ipz} 的用法',
  covers: '',
  traps: ['先看 lim_{r→0} 是否收敛'],
  patterns: [
    {
      no: 1,
      name: 'e^{ipz} 配若当引理',
      when: 'lim_{r→0} ∫_{C_r} f(z)dz 收敛',
      tool: 'Res_{z=a} f(z)',
      distinguish: '',
      steps: ['令 z=e^{iθ}'],
      pitfalls: [],
      examples: [{ text: '求 ∫₀^{2π} dθ', solution: 'z=e^{iθ}，代回得 2π' }],
    },
  ],
};
healPlan(rawPlan);
const p0 = rawPlan.patterns[0];
say(/\$[^$]*e\^\{ipz\}[^$]*\$/.test(p0.name), 'healPlan 给套路标题的裸公式补上 $ 定界符');
say(/\$[^$]*lim_\{r→0\}[^$]*\$/.test(p0.when), 'healPlan 给 when 字段的裸公式补上定界符');
say(/\$/.test(p0.tool) && /\$/.test(p0.steps[0]), 'healPlan 覆盖 tool 与 steps');
say(/\$/.test(p0.examples[0].text) && /\$/.test(p0.examples[0].solution), 'healPlan 覆盖例题的题目与解题过程');
say(/\$/.test(rawPlan.traps[0]), 'healPlan 覆盖通用易错点');
const afterOnce = JSON.stringify(rawPlan);
healPlan(rawPlan);
say(JSON.stringify(rawPlan) === afterOnce, 'healPlan 是幂等的（重复调用不会越修越坏）');

// 7) 目录形状：总结存到 data/summaries 下，属于用户数据（不进仓库）
say(!fs.existsSync('app/summaries'), '总结不会写进程序目录');
console.log(bad ? `\n✗ ${bad} 项失败` : '\n✓ 整章总结功能检查通过');
process.exit(bad ? 1 : 0);
