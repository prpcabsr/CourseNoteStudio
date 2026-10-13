// 「整章做题技巧」总结。
//
// 和逐节笔记不一样：这里**故意不问概念**，只总结「怎么下手做题」——
// 什么条件配什么公式、几个公式怎么区分、容易在哪一步翻车。
// 因为一门课常常把一章拆成好几讲（甚至好几个视频），所以允许跨任务、跨节勾选。
//
// 输出是**结构化 JSON**（不只是 markdown），这样界面才能：
//   ① 按课程顺序排列套路；
//   ② 每个套路配课程里的例题；
//   ③ 每个套路后面挂一个「AI 出类似题目」按钮。
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from './paths.mjs';
import { projectPaths } from './project.mjs';
import { loadConfig, resolveLlmKey } from './config.mjs';
import { callLlm } from './fusion.mjs';
import { mdToHtml, textToHtml, titleMath } from './render.mjs';
import { readJson, writeJson } from './project.mjs';

const DIR = path.join(DATA_DIR, 'summaries');

const SYSTEM = `你是一位带过多届学生、非常擅长应试的大学理科老师。
学生会拿这份总结当「做题时的作战手册」，所以请把**概念定义、历史背景、证明细节全部略去**，
只留下**做题时真正用得上的东西**。

只输出**一个 JSON 对象**（不要写 markdown 代码块围栏、不要写任何解释文字），结构如下：

{
  "title": "……做题技巧手册",
  "covers": "一句话说明这份手册覆盖了哪些内容（不要罗列太长）",
  "sequence": [
    { "order": 1, "where": "第X讲 · 第N节（mm:ss）", "topic": "这一节在讲什么（一句话）" }
  ],
  "patterns": [
    {
      "no": 1,
      "name": "短标题：看到什么 → 就用什么（12 字以内最佳）",
      "when": "题目特征的判据（读者据此判断该不该用这个套路）",
      "tool": "对应的公式或方法；数学公式用 $...$ 行内 LaTeX，独立公式用 $$...$$",
      "steps": ["照着能走的步骤，一行一步"],
      "pitfalls": ["这一步最容易错的地方，一行一条"],
      "distinguish": "和相似公式/相似套路怎么区分（没有就填空字符串）",
      "seq": [2, 3, 872],
      "examples": [
        {
          "where": "第X讲 · 第N节",
          "text": "题目本身：已知条件 + 要求算什么（保留原题表述）",
          "solution": "解题过程：关键步骤与最后结论（3~6 步，公式用 LaTeX；不要只写答案）"
        }
      ],
      "orderNote": "这个套路在课程里首次出现在哪里（讲次 · 第几节 · 大致时间）"
    }
  ],
  "traps": ["全章通用的易错点，一行一条"]
}

关于 seq（**用来保证顺序正确，必须填**）：
材料标题里写着「讲次序号 K｜第 N 节｜本节从 mm:ss 开始」。请填 seq 为三个数字 [K, N, 秒数]，
也就是**这个套路在课程里首次出现的位置**。程序会**按 seq 从小到大重新排序并重新编号**，
所以你只要把 seq 填对就行（尤其是同一节里的多个套路，务必按时分秒分出先后）。

硬性要求（非常重要）：
1. **patterns 必须按它们在课程中"首次出现"的先后顺序排列** ——
   并且**每个套路都要填 seq**（讲次序号、节号、秒数）。程序会按 seq 重排，
   所以 seq 填错会导致顺序错。同一节里有多个套路时，尤其要按时分秒分出先后。
2. **套路要细致**：宁可多分几类。**一类只讲一个判据**。
   同一个公式的不同用法（例如"单极点"和"n 阶极点"）要**拆成不同套路**，不要合在一起。
   目标 **5~8 类**，覆盖材料里出现过的全部题型；材料里没出现的题型不要编。
3. **★ 每个套路都要配课程里的例题**（examples，用户最看重这一条）：
   - 材料里凡是**出现过、能用这个套路解**的题，都要引进来 ——
     包括老师板书的例题、"举个例子"随堂算的题、习题课讲的题；
   - **每个套路至少给 1 道**；同一个套路在材料里有多道就都给（最多 2 道）；
   - 每道例题必须写**两部分**：
     text 字段 = **题目本身**（题号、已知条件、要求算什么，保留原意）；
     solution 字段 = **解题过程**（先干什么、再干什么、用了哪个公式、最后结论是多少，
     3~6 步，公式用 LaTeX）。**用户明确要求把解题过程也放在每个套路下面**，
     所以不要只写题目、也不要只写答案；
   - **绝对不要自己编题或编步骤**；材料里真的**一道都没有**（整节只讲理论没例题）时才写 []。
   - 宁可少分两个套路，也要把例题（含解题过程）配齐。
4. **sequence** 按课程顺序列出材料里每一节（材料标题里已给出讲次、节号、时间）。
5. 数学公式一律 LaTeX；不要用 Unicode 上下标拼凑。
6. 材料里没有的内容不要编。
7. **写得紧凑**（输出有长度上限，写太长会被截断导致整份作废）：
   - 套路控制在 **5~8 类**；
   - 每条的 when **60 字以内**、tool **60 字以内**、distinguish **40 字以内**；
   - steps 最多 **3 条**、每条 **35 字以内**；
   - pitfalls 最多 **2 条**、每条 **25 字以内**；
   - examples 每题 text **60 字以内**，每个套路最多 **2 道**；
   - 数学公式要短，不要在 tool 里推导。
   - 例题要优先保证（它对用户最重要），可压缩的是 steps / pitfalls / distinguish。`;

function fmtTime(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const ss = s % 60;
  const p = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${p(m)}:${p(ss)}` : `${p(m)}:${p(ss)}`;
}

/**
 * 把勾选的节拼成给模型的材料。
 * 关键：**按课程顺序排列**（先按讲次，再按节内开始时间），并把「讲次 · 第几节 · 时间」
 * 写在每段材料标题里 —— 模型就是靠这些线索判断套路先后顺序的。
 */
function buildMaterial(picks) {
  const parts = [];
  let n = 0;
  // 排序用的键：节内开始时间（没有就按节号）
  const ordered = picks.map((p, k) => ({
    ...p,
    lectureNo: k + 1, // 讲次序号：材料标题里会给模型，模型据此填 seq[0]
    sections: [...p.sections].sort(
      (a, b) => (Number(a.start) || 0) - (Number(b.start) || 0) || (a.index || 0) - (b.index || 0),
    ),
  }));
  for (const p of ordered) {
    for (const s of p.sections) {
      n++;
      const t = Number(s.start) ? `，本节从 ${fmtTime(s.start)} 开始（${Number(s.start)} 秒）` : '';
      parts.push(
        `──── 材料 ${n}｜讲次序号 ${p.lectureNo}｜讲次：${p.title}｜第 ${(s.index || 0) + 1} 节：${s.title}${t} ────`,
      );
      parts.push(String(s.markdown || '').trim().slice(0, 12000));
      parts.push('');
    }
  }
  return parts.join('\n');
}

/** 从模型返回里抠出 JSON（模型有时会裹一层代码块或说明文字）。 */
function parseJsonLoose(text) {
  let t = String(text || '').trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const i = t.indexOf('{');
  const j = t.lastIndexOf('}');
  if (i >= 0 && j > i) t = t.slice(i, j + 1);
  return JSON.parse(t);
}

/** 把结构化 plan 渲染成 Markdown（下载用，也当兜底显示）。 */
export function planToMarkdown(plan) {
  const L = [];
  L.push(`# ${plan.title || '做题技巧手册'}`);
  if (plan.covers) L.push('', String(plan.covers));
  if (plan.sequence?.length) {
    L.push('', '## 课程脉络（按上课顺序）', '');
    for (const s of plan.sequence) L.push(`${s.order}. ${s.where} —— ${s.topic}`);
  }
  L.push('', '## 做题套路（按课程出现顺序）');
  for (const p of plan.patterns || []) {
    L.push('', `### 套路 ${p.no}｜${p.name}`);
    if (p.orderNote) L.push(`> 课程位置：${p.orderNote}`);
    L.push('', `- **什么条件**：${p.when || ''}`, `- **用哪个工具**：${p.tool || ''}`);
    if (p.distinguish) L.push(`- **和相似公式怎么区分**：${p.distinguish}`);
    if (p.steps?.length) {
      L.push('', '**步骤**');
      p.steps.forEach((s, i) => L.push(`${i + 1}. ${s}`));
    }
    if (p.pitfalls?.length) {
      L.push('', '**易错**');
      p.pitfalls.forEach((s) => L.push(`- ${s}`));
    }
    if (p.examples?.length) {
      L.push('', '**课程里的例题**');
      p.examples.forEach((e) => L.push(`- ${e.where ? `（${e.where}）` : ''}${e.text}`));
    }
  }
  if (plan.traps?.length) {
    L.push('', '## 通用易错点', '');
    plan.traps.forEach((t) => L.push(`- ${t}`));
  }
  return L.join('\n');
}

/**
 * @param {{picks: Array<{projectId:string,title:string,sections:Array<{index:number,title:string,markdown:string,start?:number}>}>, cfg?:object, onEvent?:Function, signal?:AbortSignal}} args
 */
export async function generateSummary({ picks, cfg = loadConfig(), onEvent = () => {}, signal }) {
  if (!resolveLlmKey(cfg)) {
    throw new Error('没有可用的文本模型 Key，无法生成总结');
  }
  const flat = picks.flatMap((p) => p.sections.map((s) => ({ ...s, projectId: p.projectId, projectTitle: p.title })));
  if (!flat.length) throw new Error('至少要勾选一节笔记');
  const chars = flat.reduce((a, s) => a + String(s.markdown || '').length, 0);
  onEvent({ type: 'log', message: `整章总结：共 ${flat.length} 节、约 ${Math.round(chars / 1000)} 千字材料，开始提炼做题技巧…` });

  const { content } = await callLlm({
    cfg,
    json: true,
    // 结构化输出比 markdown 长得多（实测 8KB 左右就被 4096 截断过），
    // 这里单独抬高上限；全局默认不动，逐节笔记仍用 4096。
    maxTokens: 8000,
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content:
          `下面是学生勾选的课堂笔记，**已经按上课顺序排列**（材料标题里写着讲次、第几节、节内时间）。\n` +
          `请提炼成一份**做题技巧手册**，套路按课程中首次出现的先后排序，每个套路配上课程里的例题。\n\n` +
          buildMaterial(picks),
      },
    ],
    onEvent,
    signal,
    temperature: 0.35,
  });

  let plan = null;
  try {
    plan = parseJsonLoose(content);
  } catch (e) {
    throw new Error(`模型没有返回合法的结构化内容（${e.message}），请点「换个说法重生成」重试`);
  }
  if (!Array.isArray(plan?.patterns) || !plan.patterns.length) {
    throw new Error('模型返回的内容里没有套路列表，请重试');
  }
  // 编号补全 + 过滤空套路
  plan.patterns = plan.patterns
    .filter((p) => p && (p.name || p.when || p.tool))
    .map((p, i) => ({
      no: Number(p.no) || i + 1,
      name: String(p.name || `套路 ${i + 1}`),
      when: String(p.when || ''),
      tool: String(p.tool || ''),
      steps: Array.isArray(p.steps) ? p.steps.map(String) : [],
      pitfalls: Array.isArray(p.pitfalls) ? p.pitfalls.map(String) : [],
      distinguish: String(p.distinguish || ''),
      seq: Array.isArray(p.seq) ? p.seq.map((x) => Number(x) || 0) : null,
      examples: Array.isArray(p.examples)
        ? p.examples
            .map((e) => ({
              where: String(e?.where || ''),
              text: String(e?.text || ''),
              solution: String(e?.solution || ''),
            }))
            .filter((e) => e.text || e.solution)
        : [],
      orderNote: String(p.orderNote || ''),
    }));

  // ── 服务端按课程位置强制排序 ──
  // 只靠"请模型排好"不够可靠（实测出现过 21:44 排在 25:50 后面）。
  // 模型给出 seq = [讲次序号, 节号, 秒数]，这里按它从小到大重排并重新编号，
  // 保证套路顺序一定跟课程顺序一致。没有 seq 的排在最后（保持原相对顺序）。
  const hasSeq = plan.patterns.some((p) => p.seq && p.seq.length >= 3);
  if (hasSeq) {
    plan.patterns = plan.patterns
      .map((p, i) => ({ p, i }))
      .sort((a, b) => {
        const ka = a.p.seq && a.p.seq.length >= 3 ? a.p.seq : [1e9, 1e9, 1e9];
        const kb = b.p.seq && b.p.seq.length >= 3 ? b.p.seq : [1e9, 1e9, 1e9];
        for (let k = 0; k < 3; k++) if (ka[k] !== kb[k]) return ka[k] - kb[k];
        return a.i - b.i; // 完全相同时保持模型给的相对顺序
      })
      .map((x) => x.p);
    plan.patterns.forEach((p, i) => {
      p.no = i + 1;
    });
  }
  // 课程脉络也按讲次/时间排一下（模型给的顺序同样可能不准）
  if (Array.isArray(plan.sequence) && plan.sequence.length) {
    plan.sequence = plan.sequence.map((s, i) => ({ ...s, _i: i }));
    plan.sequence.sort((a, b) => (Number(a.order) || a._i + 1) - (Number(b.order) || b._i + 1));
    plan.sequence.forEach((s, i) => {
      s.order = i + 1;
      delete s._i;
    });
  }
  plan.title = String(plan.title || '做题技巧手册');
  plan.covers = String(plan.covers || '');
  plan.sequence = Array.isArray(plan.sequence) ? plan.sequence : [];
  plan.traps = Array.isArray(plan.traps) ? plan.traps.map(String) : [];

  const markdown = planToMarkdown(plan);
  if (markdown.length < 80) throw new Error('生成的内容太短，请重试');

  const id = `sum${Date.now().toString(36)}`;
  const out = {
    id,
    at: new Date().toISOString(),
    model: cfg?.llm?.model || '',
    sources: picks.map((p) => ({
      projectId: p.projectId,
      title: p.title,
      sections: p.sections.map((s) => `第 ${(s.index || 0) + 1} 节 ${s.title}`),
    })),
    plan,
    practice: {},
    markdown,
    html: mdToHtml(markdown),
  };
  try {
    fs.mkdirSync(DIR, { recursive: true });
    writeJson(path.join(DIR, id + '.json'), out);
  } catch (e) {
    // 落盘失败（磁盘满、目录只读等）不该让整份总结作废 —— 内容照样返回给界面看，
    // 只是这次不会出现在「我生成过的做题技巧」列表里。
    onEvent({ type: 'log', level: 'warn', message: `总结已生成，但保存到磁盘失败（${e.message}）—— 这次不会进历史列表` });
  }
  onEvent({
    type: 'log',
    level: 'ok',
    message: `整章总结完成：${plan.patterns.length} 类套路、${plan.patterns.reduce((a, p) => a + p.examples.length, 0)} 道课程例题，已保存`,
  });
  return out;
}

const PRACTICE_SYSTEM = `你是一位大学理科老师，正在给学生出练习题。
学生刚学完一章，你要针对**某一个具体套路**出题让他练手。

只输出**一个 JSON 对象**（不要代码块围栏）：
{
  "problems": [
    {
      "no": 1,
      "level": "基础" | "进阶" | "拔高",
      "question": "题目（条件完整、可解；数学用 $...$ LaTeX）",
      "answer": "答案（要给出关键步骤，不要只给结果）",
      "hint": "一句提示（先别泄露答案）"
    }
  ]
}

要求：
- 出 **3 道**，难度从基础到拔高各一道；
- **必须紧扣给定的这个套路**来出题（用同一个判据、同一个工具），不要跑题；
- 题目要**可解且条件完整**，不要出现"如图所示"这类无图可依的描述；
- 不要和课程里的原例题重复（可以改数字、改函数、改条件）；
- 数学公式一律 LaTeX。`;

/**
 * 针对某个套路出 3 道类似题（结果缓存在总结文件里，重复点不会重复调模型）。
 * @param {{summaryId:string, no:number, cfg?:object, onEvent?:Function, signal?:AbortSignal, regenerate?:boolean}} args
 */
export async function generatePractice({ summaryId, no, cfg = loadConfig(), onEvent = () => {}, signal, regenerate = false }) {
  if (!resolveLlmKey(cfg)) throw new Error('没有可用的文本模型 Key，无法出题');
  const sum = loadSummary(summaryId);
  if (!sum) throw new Error('找不到这份总结');
  const pat = (sum.plan?.patterns || []).find((p) => Number(p.no) === Number(no));
  if (!pat) throw new Error('找不到这个套路');
  sum.practice = sum.practice || {};
  if (!regenerate && sum.practice[no]?.problems?.length) {
    onEvent({ type: 'log', message: `套路 ${no} 的练习用的是之前生成好的（点「换一批」可重新出题）` });
    return sum.practice[no];
  }
  onEvent({ type: 'log', message: `正在为「${pat.name}」出 3 道类似题…` });
  const { content } = await callLlm({
    cfg,
    json: true,
    messages: [
      { role: 'system', content: PRACTICE_SYSTEM },
      {
        role: 'user',
        content:
          `【套路】${pat.name}\n【判据】${pat.when}\n【工具】${pat.tool}\n` +
          (pat.distinguish ? `【易混】${pat.distinguish}\n` : '') +
          (pat.steps?.length ? `【步骤】${pat.steps.join(' → ')}\n` : '') +
          (pat.pitfalls?.length ? `【易错】${pat.pitfalls.join('；')}\n` : '') +
          (pat.examples?.length ? `【课程原例题（不要重复）】${pat.examples.map((e) => e.text).join(' / ')}\n` : '') +
          `\n请针对这个套路出 3 道练习题。`,
      },
    ],
    onEvent,
    signal,
    temperature: 0.6,
  });
  let data = null;
  try {
    data = parseJsonLoose(content);
  } catch (e) {
    throw new Error(`模型没有返回合法题目（${e.message}），请重试`);
  }
  const problems = (Array.isArray(data?.problems) ? data.problems : [])
    .filter((p) => p && (p.question || p.answer))
    .map((p, i) => ({
      no: Number(p.no) || i + 1,
      level: String(p.level || ''),
      question: String(p.question || ''),
      answer: String(p.answer || ''),
      hint: String(p.hint || ''),
    }));
  if (!problems.length) throw new Error('模型没有出出题目，请重试');
  const rec = { at: new Date().toISOString(), patternNo: Number(no), problems };
  sum.practice[no] = rec;
  writeJson(path.join(DIR, sum.id + '.json'), sum);
  onEvent({ type: 'log', level: 'ok', message: `已出 ${problems.length} 道题（套路 ${no}）` });
  return rec;
}

/** 列出历史总结（新的在前，只带摘要）。 */
export function listSummaries() {
  if (!fs.existsSync(DIR)) return [];
  return fs
    .readdirSync(DIR)
    .filter((f) => f.endsWith('.json'))
    .map((f) => {
      const d = readJson(path.join(DIR, f));
      if (!d) return null;
      const title = String(d.plan?.title || '').trim() ||
        String(d.markdown || '').split('\n').find((l) => l.trim())?.replace(/^#+\s*/, '') || '（无标题）';
      return {
        id: d.id,
        at: d.at,
        title,
        sources: d.sources || [],
        chars: String(d.markdown || '').length,
        patterns: (d.plan?.patterns || []).length,
        // isNew：结构化格式（有套路、有 AI 出题）；旧格式只能看 markdown
        isNew: Array.isArray(d.plan?.patterns) && d.plan.patterns.length > 0,
        firstLine: title,
      };
    })
    .filter(Boolean)
    .sort((a, b) => String(b.at).localeCompare(String(a.at)));
}

/** 删除一份总结（用户要求能删）。 */
export function deleteSummary(id) {
  const safe = String(id || '').replace(/[^\w-]/g, '');
  if (!safe) return false;
  const f = path.join(DIR, safe + '.json');
  if (!fs.existsSync(f)) return false;
  fs.rmSync(f, { force: true });
  return true;
}

export function loadSummary(id) {
  const safe = String(id || '').replace(/[^\w-]/g, '');
  const f = path.join(DIR, safe + '.json');
  if (!fs.existsSync(f)) return null;
  return readJson(f);
}

/** 列出所有任务 + 它们的章节，供界面勾选（跨任务挑节用）。 */
export function listPickable(projects) {
  return projects.map((p) => {
    const P = projectPaths(p.id);
    const doc = readJson(path.join(P.work, 'doc.json'));
    return {
      projectId: p.id,
      title: p.title || p.id,
      createdAt: p.createdAt || '',
      sections: (doc?.sections || []).map((s) => ({
        index: s.index,
        // title 是纯文本（搜索/复制用），titleHtml 是排好版的（界面显示用，
        // 否则标题里的 \dfrac{...} 会露成源码 —— 之前就露出来了）
        title: String(s.title || ''),
        titleHtml: textToHtml(titleMath(s.title), { inlineMath: true }),
        start: Number(s.start) || 0,
        time: Number(s.start) ? fmtTime(s.start) : '',
        chars: String(s.markdown || '').length,
      })),
    };
  });
}
