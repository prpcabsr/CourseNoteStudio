// 检查界面结构：导出 PDF 按钮、全屏入口、全屏里的 AI 侧边栏是否都在。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const html = fs.readFileSync(path.join(ROOT, 'app', 'public', 'index.html'), 'utf8');
const js = fs.readFileSync(path.join(ROOT, 'app', 'public', 'app.js'), 'utf8');
const css = fs.readFileSync(path.join(ROOT, 'app', 'public', 'style.css'), 'utf8');
const server = fs.readFileSync(path.join(ROOT, 'app', 'lib', 'server.mjs'), 'utf8');
const vision = fs.readFileSync(path.join(ROOT, 'app', 'lib', 'vision.mjs'), 'utf8');
const pipeline = fs.readFileSync(path.join(ROOT, 'app', 'lib', 'pipeline.mjs'), 'utf8');
const summary = fs.readFileSync(path.join(ROOT, 'app', 'lib', 'summary.mjs'), 'utf8');

/** 去掉注释，避免注释里的字样被当成代码（之前误报过） */
function stripComments(src) {
  return String(src)
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

const checks = [
  ['导出 PDF 按钮', html.includes('id="btnExportPdf"')],
  ['全屏按钮固定在预览右上角', html.includes('id="btnPreviewFs"') && css.includes('.preview-fs')],
  ['全屏浮层', html.includes('id="fsOverlay"') && css.includes('.fs-overlay')],
  ['全屏里的 AI 侧边栏', html.includes('id="fsAi"') && html.includes('id="fsAiSlot"')],
  ['全屏里的窄边呼出条', html.includes('id="fsRail"') && css.includes('.fs-rail')],
  ['Esc 退出全屏', js.includes("e.key === 'Escape'")],
  ['AI 面板可搬进全屏再搬回', js.includes('aiDockHome') && js.includes('fsAiShow')],
  ['批注跟随全屏 iframe', js.includes('activePreviewFrame')],
  ['导出走新接口', js.includes('/export-pdf')],
  ['未自动生成 PDF', !js.includes('自动生成 PDF')],
  ['全屏缩放控件', html.includes('id="fsZoomIn"') && html.includes('id="fsZoomOut"') && html.includes('id="fsZoomFit"')],
  ['全屏呈现成 A4 纸', js.includes('applyFsChrome') && js.includes('210mm')],
  ['外观设置同时注入预览与全屏', js.includes("['#previewFrame', '#fsFrame']")],
  ['全屏 iframe 载入后补画外观与批注', js.includes('applyFsChrome();') && js.includes("hookAuditFlags($('#fsFrame').contentDocument)")],
  ['已移除「打开 PDF」按钮', !html.includes('id="btnPdf"')],
  ['外观改动自动存为默认', js.includes('scheduleLookSave')],
  ['外观 CSS 由服务端统一提供', js.includes('/api/look.css')],
  ['预览与 PDF 共用同一份外观 CSS', js.includes('fetchLookCss')],
  ['全屏「了解更多」有就地讲解面板', html.includes('id="fsDetail"') && js.includes('showFsDetail')],
  ['Esc 逐层关闭（讲解→AI→全屏）', /hideFsDetail\(\)[\s\S]{0,90}fsAiShow\(false\)[\s\S]{0,90}exitFullscreenPreview/.test(js)],
  ['批注箭头指向具体句子（Range 定位）', js.includes('anchorRange') && js.includes('getClientRects')],
  ['句子下面画下划线标记', js.includes('一眼看出箭头指的是哪一句')],
  ['全屏铺满底纸（不再做成卡片）', !js.includes('e9edf3')],
  ['批注固定在右侧留白（不压正文）', js.includes('noteLeft = contentRight')],
  ['连线沿右侧留白走（不横穿正文）', js.includes('function curvePath') && js.includes('marginX')],
  ['连线终点抬到行上沿（走行间空隙）', js.includes('firstRect.top : anchorRect.top')],
  ['只信够宽的 rect（避免锚点错位）', js.includes('r.width > 24')],
  ['批注文字行高跟随格子', js.includes('line-height: var(--rule-h, 24px)')],
  ['全屏保留批注留白（不被清掉）', js.includes('body.ai-supp-on { padding-right: 300px !important; }')],
  ['补充讲解里右键也能问 AI', js.includes("el.closest('.supp-item, .fs-detail-body')")],
  ['AI 回答里右键可追问', js.includes("el.closest('.ai-msg')")],
  ['全屏 iframe 也挂了右键菜单', js.includes("hookFrame($('#fsFrame'))")],
  ['红标可点击弹说明', js.includes('function showErrCard') && js.includes('hookAuditFlags')],
  ['审校问题有编号方框且能跳转', js.includes('function gotoAuditFlag') && html.includes('id="auditChips"') && js.includes('audit-chip')],
  ['每个编号方框分别跳到对应问题', js.includes('data-i="${i}"') || js.includes("gotoAuditFlag(Number(b.dataset.i))")],
  ['视频对照模式（只放视频 + 下面笔记）', html.includes('id="videoMode"') && js.includes('function embedUrlOf')],
  ['对照模式用官方嵌入播放器（不带 UP 主/推荐位）', js.includes('player.bilibili.com/player.html')],
  ['点笔记里的课程链接进对照模式', js.includes("closest('a[href]')") && js.includes('toggleVideoMode(true)')],
  ['Esc 可退出对照模式', /videoMode[\s\S]{0,80}toggleVideoMode\(false\)/.test(js)],
  ['对照模式收起上面的工序卡片', css.includes('body.video-mode-on .progress-wrap')],
  ['批量选集：合集提示 + 勾选弹窗', html.includes('id="multiHint"') && html.includes('id="partsList"') && js.includes('function renderParts')],
  ['跑完自动删下载的课程视频（只删下载来的）', pipeline.includes('deleteVideoAfterDone') && pipeline.includes('fromUrl && inProject') && js.includes('cfgDeleteVideo')],
  ['有"绝不删用户本地视频"的保护', pipeline.includes('这是你自己提供的本地视频')],
  ['删视频时同时允许 media 与 work 目录（别再漏掉 media）', pipeline.includes('path.resolve(P.media)') && pipeline.includes('path.resolve(P.work)')],
  ['整章总结是结构化套路卡片', js.includes('function renderSummaryPlan') && js.includes('sum-pat') && js.includes('data-practice')],
  ['每个套路挂「AI 出类似题目」按钮', js.includes('function runPractice') && server.includes('/api/summary/practice')],
  ['总结材料按课程顺序排列（带节内时间）', summary.includes('本节从') && summary.includes('sort(')],
  ['提示词要求套路细致、配课程例题、不编题', summary.includes('宁可多分几类') && summary.includes('绝对不要自己编题')],
  ['批量选集走后端接口（B 站分P接口）', server.includes("'/api/parts'") && server.includes('listParts')],
  ['批量创建任务走队列', server.includes("'/api/projects/batch'") && server.includes('startQueued(c.id')],
  ['选集支持筛选/全选/反选', js.includes('function filterParts') && html.includes('id="partsInvert"')],
  ['做题技巧有独立入口与列表（可打开/可删除）', html.includes('id="btnSumList"') && html.includes('id="sumList"') && js.includes('function openSummaryList') && js.includes('function openStoredSummary')],
  ['做题技巧可删除（后端接口 + 二次确认）', server.includes('deleteSummary') && js.includes("api.del('/api/summary/'")],
  ['例题带解题过程（solution 字段）', summary.includes('solution: String') && js.includes('sum-ex-s') && summary.includes('解题过程')],
  ['旧格式总结会明确提示并引导重新生成', js.includes('旧版格式') && css.includes('sum-old')],
  ['写盘失败时总结仍然返回给用户', summary.includes('总结已生成，但保存到磁盘失败')],
  ['章节标题带渲染好的 titleHtml（不露源码）', summary.includes('titleHtml: textToHtml(titleMath')],
  ['二级弹窗（确认框/问AI）层级高于一级弹窗，否则点不到', /modal-mask above/.test(html) && /\.modal-mask\.above\s*\{[^}]*z-index:\s*300/.test(css)],
  ['总结详情页底部有删除按钮（不用退回列表）', html.includes('id="sumDel"') && js.includes("api.del('/api/summary/'") && js.includes('currentSummaryId')],
  ['总结弹窗放大 + 可切换大字号', css.includes('.modal.xwide') && html.includes('id="sumZoom"') && js.includes('zoom-big')],
  ['总结里不显示讲次/节次/时间戳', !js.includes('课程位置：') && !js.includes('sum-seq') && !js.includes('esc(e.where)')],
  ['套路顺序按知识点逻辑（已去掉按讲次强制重排）', summary.includes('知识点的逻辑顺序') && !summary.includes('hasSeq')],
  ['删除不用原生 confirm（会被浏览器屏蔽）', js.includes('function askConfirm') && !/\bconfirm\(/.test(stripComments(js))],
  ['确认弹窗有自己的 DOM（不会自己消失）', html.includes('id="okMask"') && js.includes('askConfirm')],
  ['有全局脚本错误兜底提示', js.includes("addEventListener('error'") && js.includes('界面脚本出错')],
  ['页面里调用的函数都有定义（防改名漏改）', !/(?<!dis)\barmDelete\(/.test(js)],
  ['侧栏任务可直接删除', js.includes('proj-del') && js.includes('function doDeleteProject')],
  ['中断报错翻译成人话且不刷屏', js.includes('任务被中断') && js.includes('lastToast !== msg')],
  ['自动退出会等任务跑完（含排队）', server.includes('activeTasks > 0 || taskQueue.length > 0')],
  ['视觉模型请求串行（单槽位不会互相抢）', vision.includes('withVlmLock') && vision.includes('postChatRetry')],
  ['视觉模型 503/Loading 会自动等待重试', vision.includes('loading model') && vision.includes('6 * 60 * 1000')],
  ['错误提示不刷屏', js.includes('lastToast !== msg')],
  ['有一键继续所有未完成任务的按钮', html.includes('id="btnResumeAll"') && js.includes('btnResumeAll')],
  ['红标在关掉批注后仍可点（独立于批注层）', js.includes('红标是烧在成稿里的，和批注开关无关')],
  ['审校已改成自动（没有手动按钮）', !html.includes('id="btnAudit"') && js.includes('function renderAuditBadge')],
  ['重新排版会自动补做审校', server.includes('这份成稿还没审校过')],
  ['静态资源禁用缓存（改了代码不会看到旧界面）', server.includes("'cache-control': 'no-store, must-revalidate'")],
  ['整章做题技巧入口在任务列表上方', html.indexOf('id="btnSummary"') > 0 && html.indexOf('id="btnSummary"') < html.indexOf('id="projList"')],
  ['整章做题技巧支持跨任务多选', js.includes('sumPickData') && js.includes('/api/summary/pickable')],
  ['总结落盘在 data/summaries（用户数据）', server.includes("summaries") || js.includes('/api/summary')],
  ['切换任务会清空上一个任务的批注与审校', js.includes('supp.items = []') && js.includes('audit.items = []')],
  ['分享文案自动提取链接', js.includes('function normalizeInput') && server.includes('normalizeVideoInput')],
  ['章节标题里的公式会被修好', server.includes('titleMath') && js.includes('titleHtml')],
  ['任务队列限制并发（避免互相拖慢）', server.includes('startQueued') && server.includes('maxConcurrentTasks')],
  ['板书记别做了抽帧流水线（ffmpeg 与视觉模型并行）', pipeline.includes('prefetchFrame')],
];

let bad = 0;
for (const [name, ok] of checks) {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${name}`);
}
console.log(bad ? `\n✗ ${bad} 项缺失` : '\n✓ 界面结构完整');
process.exit(bad ? 1 : 0);
