// 「选中内容 → 右键 → 问 AI」的后端。
//
// 学生在笔记/做题技巧里选中一段内容，问一个问题，这里把
// 【选中的内容】+【问题】一起交给文本模型，返回一段简短的回答。
// 故意做得很小：不存历史、不改任何笔记文件，纯问答。
import { loadConfig, resolveLlmKey } from './config.mjs';
import { callLlm } from './fusion.mjs';

const SYSTEM = `你在帮学生看大学课程的笔记和做题技巧。
学生会选中一段内容，然后问你一个问题。要求：
- 用简体中文回答，直接说清楚，不要客套话、不要复述问题；
- 数学公式一律用 LaTeX（行内 $...$，独立 $$...$$）；
- 如果选中的内容里有**数学错误、不严谨或跳步**的地方，要指出来（这是学生最需要的）；
- 需要用到选中内容以外的知识时可以补充，但**不要编造"这门课的老师说过什么"**；
- 篇幅控制在 250 字以内，除非学生明确要求详细讲；
- 如果学生的问题跟选中的内容无关，按他问的回答，但先说一句"你选中的内容里没有这个"。`;

/**
 * @param {{question:string, context:string, cfg?:object, onEvent?:Function, signal?:AbortSignal}} args
 * @returns {Promise<{answer:string}>}
 */
export async function askAbout({ question, context, cfg = loadConfig(), onEvent = () => {}, signal }) {
  if (!resolveLlmKey(cfg)) {
    throw new Error('还没有配置文本模型 Key（右上角「环境与模型 → 文本模型」）');
  }
  const q = String(question || '').trim();
  const ctx = String(context || '').trim().slice(0, 4000);
  if (!q) throw new Error('请先写你要问的问题');
  onEvent({ type: 'log', message: `问 AI：${q.slice(0, 40)}${q.length > 40 ? '…' : ''}` });

  const { content } = await callLlm({
    cfg,
    messages: [
      { role: 'system', content: SYSTEM },
      {
        role: 'user',
        content: `【我选中的内容】\n${ctx || '（没有选中内容）'}\n\n【我的问题】\n${q}`,
      },
    ],
    onEvent,
    signal,
    temperature: 0.3,
    maxTokens: 2000,
  });
  const answer = String(content || '').trim();
  if (!answer) throw new Error('模型没有返回内容，请重试');
  return { answer };
}
