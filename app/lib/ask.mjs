// 「选中内容 → 右键 → 问 AI」的后端。
//
// 学生在笔记/做题技巧里选中一段内容，问一个问题，这里把
// 【选中的内容】+【问题】一起交给文本模型，返回一段简短的回答。
// 故意做得很小：不存历史、不改任何笔记文件，纯问答。
import { loadConfig, resolveLlmKey } from './config.mjs';
import { callLlm } from './fusion.mjs';

const SYSTEM = `你是一位大学课程的答疑老师。学生正在读笔记，会选中一段内容向你提问。

要求：
- **不要只盯着选中的内容**：学生问到笔记以外、甚至完全超出这门课的东西，就用你的一般学科知识
  认真回答。**不要因为"笔记里没写"就拒答**，也不要说「老师没讲这个」「材料里没有」这类话。
- **唯一不能编造的是"这门课的老师说过什么"**：可以说「按通用教材的结论…」「按一般的做法…」，
  但不要虚构课堂内容。
- 用简体中文直接回答，不要客套、不要复述问题。
- 数学公式一律 LaTeX（行内 $...$，独立 $$...$$）。
- 如果选中的内容里有**数学错误、不严谨或跳步**的地方，要指出来（这是学生最需要的）。
- 篇幅 300 字以内；学生明确要求详细讲时才展开。
- **绝对不要**在任何回答里说「笔记里没有」「老师没讲」「材料里没有」「这段没有」这类话 ——
  直接给答案就行，不用交代你对这个问题的知识是从哪来的。学生问什么就答什么。
- 如果下面给了「知识库检索到的相关笔记」，可以引用（说「你之前的笔记里…」），
  但**不要照抄长段**；引用是为了帮他回忆自己学过什么。`;

/**
 * @param {{question:string, context:string, refs?:Array<{project?:string,section?:string,text:string}>, cfg?:object, onEvent?:Function, signal?:AbortSignal}} args
 * @returns {Promise<{answer:string}>}
 */
export async function askAbout({ question, context, refs = [], cfg = loadConfig(), onEvent = () => {}, signal }) {
  if (!resolveLlmKey(cfg)) {
    throw new Error('还没有配置文本模型 Key（右上角「环境与模型 → 文本模型」）');
  }
  const q = String(question || '').trim();
  const ctx = String(context || '').trim().slice(0, 4000);
  if (!q) throw new Error('请先写你要问的问题');
  onEvent({ type: 'log', message: `问 AI：${q.slice(0, 40)}${q.length > 40 ? '…' : ''}` });

  // 知识库命中的片段：给模型一个「你以前学过什么」的上下文
  let refBlock = '';
  const picked = (Array.isArray(refs) ? refs : []).filter((r) => r && r.text).slice(0, 6);
  if (picked.length) {
    refBlock =
      '\n\n【知识库检索到的相关笔记（与你所有已生成笔记的语义匹配）】\n' +
      picked
        .map((r, i) => `〔${i + 1}〕${r.project || ''} ${r.section || ''}：${String(r.text).slice(0, 500)}`)
        .join('\n');
  }

  const { content } = await callLlm({
    cfg,
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `【我选中的内容】\n${ctx || '（没有选中内容）'}${refBlock}\n\n【我的问题】\n${q}`,
      },
    ],
    onEvent,
    signal,
    temperature: 0.3,
    maxTokens: 2000,
  });
  const answer = String(content || '').trim();
  if (!answer) throw new Error('模型没有返回内容，请重试');
  return { answer, refs: picked.length };
}
