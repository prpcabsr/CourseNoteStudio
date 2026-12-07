/* 课程笔记工坊 · 前端逻辑 */
'use strict';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fmtTime = (t) => {
  t = Math.max(0, Math.floor(t || 0));
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = t % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
};
const api = {
  async get(url) { const r = await fetch(url); if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || r.statusText); return r.json(); },
  async send(url, method, body) {
    const r = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || r.statusText);
    return j;
  },
  post(url, body) { return this.send(url, 'POST', body); },
  del(url) { return this.send(url, 'DELETE'); },
};

let lastToast = '';
let lastToastAt = 0;

const state = {
  env: null, projects: [], current: null, snapshots: [], sections: [], logs: [],
  tab: 'board', stage: null, percent: 0, stageText: '等待开始', busy: false, es: null,
};

/* ─────────────── 主题 ─────────────── */
function initTheme() {
  const saved = localStorage.getItem('cns-theme');
  if (saved) document.documentElement.dataset.theme = saved;
  $('#btnTheme').onclick = () => {
    const next = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = next;
    localStorage.setItem('cns-theme', next);
  };
}

/* ─────────────── 提示 ─────────────── */
function toast(msg, kind = '') {
  const el = document.createElement('div');
  el.className = 'toast ' + kind;
  el.textContent = msg;
  $('#toasts').appendChild(el);
  setTimeout(() => { el.style.opacity = '0'; el.style.transition = '.3s'; setTimeout(() => el.remove(), 320); }, kind === 'err' ? 8000 : 4200);
}

/* ─────────────── 环境状态 ─────────────── */
/** 界面里也用同一套正文字体（AI 补充的旁注、补充讲解页），保持和成稿一致。 */
const DOC_FONTS = {
  system: '"Microsoft YaHei","PingFang SC","Source Han Sans SC",system-ui,sans-serif',
  wenkai: '"LXGW WenKai","霞鹜文楷","KaiTi","楷体",serif',
  kaiti: '"KaiTi","楷体","STKaiti",serif',
  songti: '"SimSun","宋体","Songti SC",serif',
};
const PAPER_BG = { white: '#ffffff', cream: '#fbf5e6', lined: '#fdf9ee' };
const PAPER_RULE = { white: '', cream: '', lined: '#e6dcc4' };

let lookState = null; // 当前外观设置，两个预览 iframe 都要用

let fsZoom = 0; // 0 = 自动适宽

/** 全屏下把成稿呈现成「桌上的一张 A4 纸」，并支持缩放。 */
function applyFsChrome() {
  let doc;
  try {
    doc = $('#fsFrame')?.contentDocument;
  } catch {
    return;
  }
  if (!doc || !doc.head) return;
  const l = lookState || {};
  const paperBg = PAPER_BG[l.paperStyle] || '#ffffff';
  const frameW = $('#fsFrame').clientWidth || 1200;
  const A4_W = 793.7; // 210mm @96dpi
  // 默认按实际大小（100%）显示；点「适应宽度」才缩放，并且最多放到 200%
  const fit = Math.max(0.35, Math.min(2, (frameW - 56) / A4_W));
  const zoom = fsZoom > 0 ? fsZoom : 1;
  void fit;
  let st = doc.getElementById('fsChrome');
  if (!st) {
    st = doc.createElement('style');
    st.id = 'fsChrome';
    doc.head.appendChild(st);
  }
  // 全屏：不留白边，整屏都是同一张底纸；纸面留出正常页边距，横线铺满整幅。
  // 注意保留给批注预留的右边距（否则批注会被挤到页面外面去）
  st.textContent = `
    html, body { background: ${paperBg} !important; zoom:${zoom.toFixed(4)}; }
    body { margin:0 !important; padding:0 !important; }
    body.ai-supp-on { padding-right: 300px !important; }
    .page {
      width:auto !important; max-width:none !important; margin:0 !important;
      min-height:100vh; padding:16mm 18mm !important; box-sizing:border-box;
      background-color:${paperBg} !important; box-shadow:none !important;
    }
  `;
  const tag = $('#fsZoomV');
  if (tag) tag.textContent = Math.round(zoom * 100) + '%';
}

function setFsZoom(z) {
  fsZoom = z;
  applyFsChrome();
}

/** 适应宽度（最多 200%，避免在小窗口里被放得过大）。 */
function fsZoomFit() {
  const frameW = $('#fsFrame')?.clientWidth || 1200;
  fsZoom = Math.max(0.35, Math.min(2, (frameW - 56) / 793.7));
  applyFsChrome();
}

const lookCssCache = new Map(); // 同一套外观设置只取一次

/** 取外观 CSS（和生成 PDF 用的是同一份，保证预览与成稿完全一致）。 */
async function fetchLookCss(l) {
  const key = [l.paperStyle, l.font, l.fontSize, l.textColor || '', l.suppFont].join('|');
  if (lookCssCache.has(key)) return lookCssCache.get(key);
  const qs = new URLSearchParams({
    paperStyle: l.paperStyle,
    font: l.font,
    fontSize: String(l.fontSize),
    textColor: l.textColor || '',
    suppFont: l.suppFont,
  });
  const r = await fetch(`/api/look.css?${qs}`);
  const css = await r.text();
  lookCssCache.set(key, css);
  return css;
}

/** 把外观覆盖样式注入到某个成稿文档里（预览 iframe / 全屏 iframe 通用）。 */
async function applyLookToDoc(doc) {
  if (!doc || !doc.head || !lookState) return;
  let css;
  try {
    css = await fetchLookCss(lookState);
  } catch {
    return;
  }
  let st = doc.getElementById('lookOverride');
  if (!st) {
    st = doc.createElement('style');
    st.id = 'lookOverride';
    doc.head.appendChild(st);
  }
  st.textContent = css;
}

/** 把当前外观设置应用出去：界面、两处成稿预览。 */
function applyLook(look, { live = true } = {}) {
  lookState = look;
  const body = DOC_FONTS[look.font] || DOC_FONTS.system;
  const supp = DOC_FONTS[look.suppFont] || body;
  const root = document.documentElement;
  root.style.setProperty('--doc-font', body);
  root.style.setProperty('--supp-font', supp);
  root.style.setProperty('--supp-size', `${look.suppSize}px`);
  root.style.setProperty('--supp-color', look.suppColor);
  if ((look.font === 'wenkai' || look.suppFont === 'wenkai') && !document.getElementById('docFontFace')) {
    const s = document.createElement('style');
    s.id = 'docFontFace';
    s.textContent = '@font-face{font-family:"LXGW WenKai";src:url("/api/assets/fonts/lxgw-wenkai-regular.ttf") format("truetype");font-display:swap;}';
    document.head.appendChild(s);
  }
  if (!live) return;
  for (const id of ['#previewFrame', '#fsFrame']) {
    try {
      applyLookToDoc($(id)?.contentDocument).then(() => {
        if (id === '#fsFrame') applyFsChrome();
      });
    } catch {}
  }
  applyFsChrome();
  drawMarginNotes();
}

/** 外观改动自动存为默认：这样之后点任何「重新排版」都用当前这套外观。 */
let lookSaveTimer = null;
function scheduleLookSave(look) {
  clearTimeout(lookSaveTimer);
  lookSaveTimer = setTimeout(async () => {
    try {
      await api.post('/api/config', {
        output: {
          paperStyle: look.paperStyle,
          font: look.font,
          fontSize: look.fontSize,
          textColor: look.textColor,
          suppFont: look.suppFont,
          suppSize: look.suppSize,
          suppColor: look.suppColor,
        },
      });
      $('#lookMsg').textContent = '✓ 已存为默认（之后「重新排版」都用这套；随时还能再调）';
    } catch (e) {
      $('#lookMsg').textContent = '保存失败：' + e.message;
    }
  }, 500);
}

/** 从配置里取出外观设置 */
function lookFromCfg(cfg) {
  return {
    paperStyle: cfg.output?.paperStyle || 'white',
    font: cfg.output?.font || 'system',
    fontSize: Number(cfg.output?.fontSize) || 10.8,
    textColor: cfg.output?.textColor || '',
    suppFont: cfg.output?.suppFont || cfg.output?.font || 'system',
    suppSize: Number(cfg.output?.suppSize) || 14.5,
    suppColor: cfg.output?.suppColor || '#b45309',
  };
}

async function loadLookTab() {
  let cfg;
  try {
    cfg = await api.get('/api/config');
  } catch {
    return;
  }
  const l = lookFromCfg(cfg);
  $('#lookPaper').value = l.paperStyle;
  $('#lookFont').value = l.font;
  $('#lookFontSize').value = l.fontSize;
  $('#lookFontSizeV').textContent = l.fontSize + ' pt';
  $('#lookTextColor').value = l.textColor || '#1a1a1a';
  $('#lookSuppFont').value = l.suppFont;
  $('#lookSuppSize').value = l.suppSize;
  $('#lookSuppSizeV').textContent = l.suppSize + ' px';
  $('#lookSuppColor').value = l.suppColor;
  applyLook(l);
}

function readLookTab() {
  return {
    paperStyle: $('#lookPaper').value,
    font: $('#lookFont').value,
    fontSize: Number($('#lookFontSize').value),
    textColor: $('#lookTextColorAuto').dataset.auto === '1' ? '' : $('#lookTextColor').value,
    suppFont: $('#lookSuppFont').value,
    suppSize: Number($('#lookSuppSize').value),
    suppColor: $('#lookSuppColor').value,
  };
}

async function refreshEnv() {
  try {
    state.env = await api.get('/api/status');
  } catch (e) { return; }
  try {
    const cfg = await api.get('/api/config');
    applyLook(lookFromCfg(cfg), { live: false });
  } catch {}
  const e = state.env;
  const pills = [
    ['FFmpeg', e.ffmpeg], ['语音识别', e.asr.ready],
    ['视觉模型', e.vlm.some((v) => v.ready)], ['PDF', e.edge], ['文本模型', e.llm.ready],
  ];
  $('#envPills').innerHTML = pills.map(([n, ok]) =>
    `<span class="pill ${ok ? 'ok' : 'bad'}" data-need="${ok ? '' : n}" title="${ok ? n + ' 已就绪' : n + ' 尚未安装，点击打开安装面板'}"><span class="mark">${ok ? '✓' : '!'}</span>${n}</span>`).join('');
  $$('#envPills .pill.bad').forEach((p) => p.onclick = () => openDrawer());
  renderEnvSummary();
  renderResList();
  if (!e.coreInstalled) {
    const a = $('#homeAlert');
    a.className = 'alert warn';
    a.innerHTML = '首次使用需要先安装运行组件与模型（约 3.5 GB，可断点续传）。<a href="#" id="alertInstall">立即打开安装面板 →</a>';
    const btn = $('#alertInstall');
    if (btn) btn.onclick = (ev) => { ev.preventDefault(); openDrawer(); };
  } else {
    const a = $('#homeAlert');
    a.className = 'alert hidden';
    a.innerHTML = '';
  }
}

function renderEnvSummary() {
  const e = state.env; if (!e) return;
  const rows = [
    ['视频解码 FFmpeg', e.ffmpeg, e.ffmpeg ? '已就绪' : '缺少，无法抽帧与提取音频'],
    ['视频下载 yt-dlp', e.ytdlp, e.ytdlp ? '已就绪' : '缺少，无法下载网络视频'],
    ['语音识别', e.asr.ready, e.asr.ready ? '已就绪（SenseVoice）' : '缺少引擎或模型'],
    ['推理引擎 llama.cpp', e.llamaServer, e.llamaServer ? '已就绪' : '缺少，无法本地识别板书'],
    ['视觉模型', e.vlm.some((v) => v.ready), e.vlm.filter((v) => v.ready).map((v) => v.label).join('、') || '未安装'],
    ['PDF 引擎 Edge', e.edge, e.edge ? '已就绪' : '未找到 Microsoft Edge'],
    ['文本模型 Key', e.llm.ready, e.llm.ready ? `来源：${e.llm.source === 'dsh' ? '本机 DSH 保存的 DeepSeek Key' : e.llm.source}（${e.llm.keyMasked}）` : '未配置'],
  ];
  $('#envSummary').innerHTML = rows.map(([n, ok, h]) =>
    `<div class="env-line"><span class="${ok ? 'ok' : 'bad'}">${ok ? '✓' : '!'}</span><span class="n">${n}</span><span class="h">${h}</span></div>`).join('');
}

function renderResList(progress = {}) {
  const e = state.env; if (!e) return;
  const missing = e.resources.filter((r) => !r.installed && e.resources.some((x) => x.id === r.id));
  const coreMissing = ['ytdlp', 'ffmpeg', 'llamacpp-vulkan', 'sherpa', 'asr-sensevoice', 'asr-vad', 'asr-punct', 'vlm-qwen3vl-4b']
    .map((id) => e.resources.find((r) => r.id === id))
    .filter((r) => r && !r.installed);
  const hint = $('#installHint');
  if (hint) {
    hint.textContent = coreMissing.length
      ? `还缺 ${coreMissing.length} 个必需组件（合计约 ${(coreMissing.reduce((a, r) => a + r.size, 0) / 1073741824).toFixed(1)} GB），点下面的按钮安装，支持断点续传。`
      : '必需组件已全部就绪，无需下载。下面的按钮只在换电脑或误删文件后才需要用（未安装的都是可选备用项）。';
  }
  const core = $('#btnInstallCore');
  if (core) core.textContent = coreMissing.length ? '一键安装推荐组件' : '检查并修复缺失组件';
  $('#resList').innerHTML = e.resources.map((r) => {
    const p = progress[r.id];
    const pct = p ? p.percent : (r.installed ? 100 : (r.currentSize && r.size ? Math.min(99, Math.round(r.currentSize / r.size * 100)) : 0));
    const mb = (b) => (b / 1048576).toFixed(0) + ' MB';
    return `<div class="res-item" data-id="${r.id}">
      <div class="res-top"><span class="st ${r.installed ? 'ok' : 'no'}">${r.installed ? '已安装' : '未安装'}</span>
        <b>${r.label}</b><span class="sz">${r.installed ? '占用 ' + mb(r.currentSize) : '需下载 ' + mb(r.size)}</span></div>
      ${r.note ? `<div class="res-note">${r.note}</div>` : ''}
      ${p ? `<div class="res-bar"><i style="width:${pct}%"></i></div><div class="res-note">${p.file || ''} ${pct}%</div>` : ''}
    </div>`;
  }).join('');
}

/* ─────────────── 项目列表 ─────────────── */
async function refreshProjects() {
  try { state.projects = await api.get('/api/projects'); } catch { return; }
  const list = $('#projList');
  if (!state.projects.length) { list.innerHTML = '<div class="tiny" style="padding:8px 2px">还没有任务。</div>'; return; }
  list.innerHTML = state.projects.map((p) => {
    const st = p.stage === 'done' ? 'done' : (p.error ? 'failed' : (p.stages?.[p.stage]?.status === 'running' ? 'running' : ''));
    const label = p.stage === 'done' ? '已完成' : (p.error ? '出错' : (STAGE_LABEL[p.stage] || '待开始'));
    const raw = p.title || p.output?.docTitle || p.input || '未命名';
    // 本地文件只显示文件名，链接显示标题
    const name = /^[a-zA-Z]:\\|^\\\\|^\//.test(raw) ? raw.split(/[\\/]/).pop().replace(/\.[a-z0-9]{2,4}$/i, '') : raw;
    return `<div class="proj-item ${state.current?.id === p.id ? 'active' : ''}" data-id="${p.id}" title="${esc(raw)}">
      <button class="proj-del" data-del="${p.id}" title="删除这个任务">✕</button>
      <div class="t">${esc(name)}</div>
      <div class="m"><span class="st ${st}">${label}</span>${p.hasPdf ? '<span>📄 PDF</span>' : ''}</div>
    </div>`;
  }).join('');
  // 重启程序后，未完成的任务不会自动接着跑（队列在内存里）。
  // 有未完成的任务就显示一个按钮，一次把它们全排回队列。
  const unfinished = state.projects.filter((p) => p.stage && p.stage !== 'done' && p.stage !== 'created');
  const rbtn = $('#btnResumeAll');
  rbtn.classList.toggle('hidden', !unfinished.length);
  if (unfinished.length) {
    rbtn.textContent = `▶ 继续所有未完成的任务（${unfinished.length} 个）`;
    rbtn.onclick = async () => {
      const ok = await askConfirm({
        title: '继续这些任务？',
        text: `共 <b>${unfinished.length}</b> 个任务还没跑完，会把它们重新排进队列逐个处理。<br>已经跑完的工序不会重做。`,
        yesText: '继续',
        danger: false,
      });
      if (!ok) return;
      let n = 0;
      for (const p of unfinished) {
        try {
          await api.post(`/api/projects/${p.id}/run`, { force: {} });
          n++;
        } catch {}
      }
      toast(`已把 ${n} 个任务排进队列`, 'ok');
      refreshProjects();
    };
  }

  $$('#projList .proj-item').forEach((el) => (el.onclick = () => openProject(el.dataset.id)));
  // 侧栏里直接删任务：出错的、建错了的都能随手清掉，不用先打开它
  $$('#projList .proj-del').forEach((btn) => {
    btn.onclick = async (e) => {
      e.stopPropagation();
      const id = btn.dataset.del;
      const item = state.projects.find((p) => p.id === id);
      const ok = await askConfirm({
        title: '删除这个任务？',
        text: `「${esc(item?.title || item?.input || id)}」<br>视频、笔记与成稿都会被删掉，<b>不能恢复</b>。`,
        yesText: '删除',
      });
      if (ok) await doDeleteProject(id, btn);
    };
  });
}

const STAGE_LABEL = { created: '待开始', prepare: '获取视频', audio: '听懂课程', visual: '追踪板书', read: '识别板书', think: '组织笔记', render: '排版出稿', done: '已完成' };
/* 每个阶段在总进度条上占的区间 */
const STAGE_SPAN = { prepare: [0, 15], audio: [15, 30], visual: [30, 45], read: [45, 80], think: [80, 95], render: [95, 100] };
const spanOf = (stage) => STAGE_SPAN[stage] || [0, 100];
const within = (stage, percent) => {
  const [a, b] = spanOf(stage);
  return a + (b - a) * Math.max(0, Math.min(100, percent)) / 100;
};
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/* ─────────────── 打开项目 ─────────────── */
async function openProject(id, { setHash = true } = {}) {
  const data = await api.get('/api/projects/' + id);
  const p = data;
  state.current = data;
  state.snapshots = data.snapshots || [];
  state.sections = [];
  state.logs = [];
  state.tab = 'board';
  // 切换任务时必须把「上一个任务」的东西全部清掉，否则新任务会显示别人的章节数、
  // 补充讲解、审校红字和成稿预览（用户反馈过这个）
  supp.items = [];
  audit.items = [];
  audit.cursor = 1;
  supp.on = true;
  $('#chkSuppOn').checked = true;
  $('#previewFrame').src = 'about:blank';
  $('#previewFrame').classList.add('hidden');
  $('#fsFrame').src = 'about:blank';
  $('#previewHint').textContent = '成稿生成后可在此预览。';
  renderSupplements();
  renderAuditBadge();
  renderNotes();
  switchView('project');
  if (setHash && location.hash !== `#/p/${id}`) location.hash = `#/p/${id}`;
  renderProjectHead();
  renderStages();
  renderBoard();
  $('#logs').textContent = '';
  // 从事件缓冲恢复日志与章节
  for (const ev of data.events || []) applyEvent(ev, true);
  if (data.doc?.sections) {
    data.doc.sections.forEach((s) => state.sections.push({ index: s.index, title: s.title, markdown: s.markdown, start: s.start, end: s.end }));
    renderNotes();
  }
  updatePreviewLinks();
  refreshProjects();
  await loadChatHistory();
  // 恢复进度显示（完成后不要还停在「等待开始」）
  if (p.error) setBar(state.percent, '已中断：' + p.error);
  else if (p.stage === 'done') setBar(100, '已完成');
  else if (p.stage && p.stage !== 'created') {
    const [a] = spanOf(p.stage);
    setBar(Math.max(state.percent, a), `${STAGE_LABEL[p.stage] || p.stage}${p.running ? ' 进行中…' : ''}`);
  } else setBar(0, '等待开始');
}

/** 支持 #/p/<id> 与 #/search 形式的地址，刷新后仍停留在原处。 */
function routeFromHash() {
  const m = location.hash.match(/^#\/p\/([A-Za-z0-9]+)/);
  if (m) openProject(m[1], { setHash: false }).catch(() => { switchView('home'); });
  else if (location.hash === '#/search') { switchView('search'); if (search.q && !$('#searchResults').children.length) runSearch(search.q); }
  else if (location.hash === '#/settings') { openDrawer().catch(() => {}); }
  else { state.current = null; closeDrawer(); switchView('home'); refreshProjects(); }
}

function goHome() {
  if (location.hash) location.hash = '';
  else { state.current = null; switchView('home'); refreshProjects(); }
}

function switchView(v) {
  $('#viewHome').classList.toggle('hidden', v !== 'home');
  $('#viewProject').classList.toggle('hidden', v !== 'project');
  $('#viewSearch').classList.toggle('hidden', v !== 'search');
}

/** 切换标签页（也支持用 ?tab=notes 之类的地址直接打开某一页） */
function activateTab(name) {
  const t = $$('#tabs .tab, #tabsSub .tab').find((x) => x.dataset.tab === name);
  if (t) t.click();
}

function renderProjectHead() {
  const p = state.current; if (!p) return;
  $('#pvTitle').textContent = p.title || p.output?.docTitle || '未命名任务';
  const bits = [p.input.length > 60 ? p.input.slice(0, 60) + '…' : p.input];
  const mi = p.mediaInfo;
  if (mi) bits.push(`${mi.width}×${mi.height}`, fmtTime(mi.duration));
  if (p.stats) bits.push(`板书 ${p.stats.snapshots} 屏`, `擦除前保存 ${p.stats.erased} 块`, `章节 ${p.stats.sections}`);
  $('#pvMeta').innerHTML = bits.map(esc).join(' <span style="opacity:.5">·</span> ');
  $('#btnRun').classList.toggle('hidden', p.stage === 'done' && !p.error);
  $('#btnCancel').classList.toggle('hidden', !p.running);
  $('#btnRun').disabled = !!p.running;
}

function renderStages() {
  const p = state.current; const stages = state.env?.stages || [];
  $('#steps').innerHTML = stages.map((s, i) => {
    const st = p?.stages?.[s.id]?.status || (p?.stage === s.id ? 'running' : '');
    return `<div class="step-chip ${st}"><span class="n">${st === 'done' ? '✓' : i + 1}</span>
      <span><span class="l">${s.label}</span><br><span class="d">${s.desc}</span></span></div>`;
  }).join('');
}

function setBar(percent, text) {
  state.percent = percent; state.stageText = text;
  $('#barIn').style.width = Math.max(0, Math.min(100, percent)) + '%';
  $('#barLabel').textContent = text;
}

/* ─────────────── 板书流 ─────────────── */
function renderBoard() {
  const grid = $('#boardGrid');
  $('#badgeBoard').textContent = state.snapshots.length;
  if (!state.snapshots.length) { $('#boardEmpty').classList.remove('hidden'); grid.innerHTML = ''; return; }
  $('#boardEmpty').classList.add('hidden');
  grid.innerHTML = state.snapshots.map((s, i) => {
    const txt = (s.text || '').trim();
    return `<div class="board-card">
      <div class="bc-head">
        <span class="bc-gen">第 ${(s.generation ?? 0) + 1} 块</span>
        <span class="bc-time">${fmtTime(s.t)}</span>
        ${s.erased ? '<span class="tag erase">擦除前抢救</span>' : '<span class="tag keep">板书</span>'}
        <span class="tag gen">${esc(s.scene || '')}</span>
      </div>
      ${s.image ? `<img src="${s.image}" loading="lazy" data-full="${s.image}" alt="板书 ${fmtTime(s.t)}">` : ''}
      <div class="bc-body ${txt ? '' : 'empty-text'}">${txt ? esc(txt) : '（这一屏没有识别到文字）'}</div>
    </div>`;
  }).join('');
  $$('#boardGrid img').forEach((im) => im.onclick = () => showLightbox(im.dataset.full));
  attachImageAsk($('#boardGrid'));
  renderMath($('#boardGrid'));
}

/** 用 KaTeX 渲染板书文字里的公式（离线，随应用一起分发）。 */
function renderMath(el) {
  if (!el || typeof renderMathInElement !== 'function') return;
  try {
    renderMathInElement(el, {
      delimiters: [
        { left: '$$', right: '$$', display: true },
        { left: '$', right: '$', display: false },
      ],
      throwOnError: false,
      ignoredTags: ['script', 'noscript', 'style', 'textarea', 'pre', 'code'],
    });
  } catch {}
}

/* ─────────────── 布局：三栏宽度可拖拽，记忆在本地 ─────────────── */
function setupResizers() {
  const saved = {
    side: Number(localStorage.getItem('cns-w-side')) || 268,
    ai: Number(localStorage.getItem('cns-w-ai')) || 400,
  };
  document.documentElement.style.setProperty('--sidebar-w', saved.side + 'px');
  document.documentElement.style.setProperty('--ai-w', saved.ai + 'px');

  const bind = (handle, key, min, max, getWidth, setWidth, invert) => {
    if (!handle) return;
    let startX = 0;
    let startW = 0;
    const onMove = (e) => {
      const dx = (e.clientX ?? e.touches?.[0]?.clientX ?? 0) - startX;
      const w = Math.max(min, Math.min(max, startW + (invert ? -dx : dx)));
      setWidth(w);
    };
    const onUp = () => {
      handle.classList.remove('dragging');
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerup', onUp);
      document.body.style.userSelect = '';
      localStorage.setItem(key, String(Math.round(getWidth())));
    };
    handle.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      startX = e.clientX;
      startW = getWidth();
      handle.classList.add('dragging');
      document.body.style.userSelect = 'none';
      document.addEventListener('pointermove', onMove);
      document.addEventListener('pointerup', onUp);
    });
    handle.addEventListener('dblclick', () => {
      // 双击复位
      const def = key === 'cns-w-side' ? 268 : 400;
      setWidth(def);
      localStorage.setItem(key, String(def));
    });
  };

  bind(
    $('#rsSide'),
    'cns-w-side',
    180,
    460,
    () => $('#sidebar').getBoundingClientRect().width,
    (w) => document.documentElement.style.setProperty('--sidebar-w', w + 'px'),
    false,
  );
  bind(
    $('#rsAi'),
    'cns-w-ai',
    300,
    Math.max(360, window.innerWidth - 720),
    () => $('#aiDock').getBoundingClientRect().width,
    (w) => document.documentElement.style.setProperty('--ai-w', w + 'px'),
    true,
  );
}

/* ─────────────── AI 问答面板 ─────────────── */
const ai = {
  chips: [], // {type:'text'|'image', label, content|file, url}
  busy: false,
};

/** 面板常驻右侧；只有用户主动收起时才隐藏，并留一条窄边可以再展开 */
function aiToggle(open) {
  const next = open ?? $('#aiDock').classList.contains('collapsed');
  $('#aiDock').classList.toggle('collapsed', !next);
  $('#rsAi').classList.toggle('hidden', !next);
  $('#aiRail').classList.toggle('hidden', next);
  // 面板是 fixed 定位，主区要主动让出右边距（见 style.css 的 body.ai-open）
  document.body.classList.toggle('ai-open', next);
  localStorage.setItem('cns-ai-open', next ? '1' : '0');
  if (next) setTimeout(() => $('#aiInput').focus(), 50);
}

function renderChips() {
  $('#aiChips').innerHTML = ai.chips
    .map((c, i) => {
      if (c.type === 'image') return `<span class="ai-chip"><img src="${c.url}"><span class="t">板书图片</span><button data-i="${i}" title="移除">✕</button></span>`;
      return `<span class="ai-chip"><span class="t" title="${esc(c.content)}">“${esc(c.content.slice(0, 40))}${c.content.length > 40 ? '…' : ''}”</span><button data-i="${i}" title="移除">✕</button></span>`;
    })
    .join('');
  $$('#aiChips button').forEach((b) => (b.onclick = () => {
    ai.chips.splice(Number(b.dataset.i), 1);
    renderChips();
  }));
  const hasImg = ai.chips.some((c) => c.type === 'image');
  $('#aiRoute').textContent = hasImg ? '这次会交给视觉模型（图片）' : '选中的文字会交给文本模型';
}

function aiAddText(content, section) {
  const text = String(content || '').trim();
  if (!text) return;
  if (ai.chips.some((c) => c.type === 'text' && c.content === text)) return;
  ai.chips.push({ type: 'text', content: text, section: section || null });
  renderChips();
  aiToggle(true);
}

function aiAddImage(file, url) {
  if (ai.chips.some((c) => c.type === 'image' && c.file === file)) return;
  ai.chips.push({ type: 'image', file, url });
  renderChips();
  aiToggle(true);
}

function aiPushMsg(kind, html, meta = {}) {
  const el = document.createElement('div');
  el.className = 'ai-msg ' + kind;
  const who = meta.who ? `<div class="who">${esc(meta.who)}</div>` : '';
  const quote = meta.quote ? `<div class="quote">${esc(meta.quote.slice(0, 300))}${meta.quote.length > 300 ? '…' : ''}</div>` : '';
  const thumbs = meta.images?.length ? `<div class="thumbs">${meta.images.map((u) => `<img src="${u}">`).join('')}</div>` : '';
  el.innerHTML = who + quote + thumbs + `<div class="ai-body">${html}</div>`;
  $('#aiEmpty')?.classList.add('hidden');
  $('#aiThread').appendChild(el);
  renderMath(el);
  $('#aiThread').scrollTop = $('#aiThread').scrollHeight;
  return el;
}

function mdSafe(s) {
  // AI 回答：保留换行，转义 HTML，公式交给 KaTeX
  return esc(s).replace(/\n/g, '<br>');
}

/** 载入这个任务之前的 AI 对话 */
async function loadChatHistory() {
  const box = $('#aiThread');
  box.innerHTML = '<div class="ai-empty" id="aiEmpty">还没有对话。<br>选一段笔记内容，再问它「这是什么意思」「帮我推导一下」。</div>';
  try {
    const log = await api.get(`/api/projects/${state.current.id}/chat`);
    for (const item of log || []) {
      aiPushMsg('user', mdSafe(item.question || '（针对所选内容提问）'), {
        quote: item.selection || '',
        images: (item.images || []).map((f) => `/api/projects/${state.current.id}/figures/${f}`),
        who: '我',
      });
      aiPushMsg('bot', mdSafe(item.answer || ''), { who: item.engine || 'AI' });
    }
  } catch {}
}

/* ─────────────── 全局搜索 ─────────────── */
const search = { q: '', mode: 'exact', busy: false };

function searchSetMode(mode) {
  search.mode = mode;
  $$('.side-search .seg').forEach((b) => b.classList.toggle('active', b.dataset.mode === mode));
  $$('#viewSearch .seg').forEach((b) => b.classList.toggle('active', b.dataset.smode === mode));
}

async function runSearch(q, mode) {
  q = (q ?? $('#searchInput').value).trim();
  if (!q) return;
  search.q = q;
  searchSetMode(mode || search.mode);
  location.hash = '#/search';
  $('#searchQuery').textContent = q;
  $('#searchMeta').textContent = search.mode === 'ai' ? 'AI 模糊搜索中…' : '查找中…';
  $('#searchAnswer').classList.add('hidden');
  $('#searchResults').innerHTML = '<div class="search-empty">正在搜索…</div>';
  if (search.busy) return;
  search.busy = true;
  try {
    const r = await api.get(`/api/search?mode=${search.mode}&q=${encodeURIComponent(q)}`);
    renderSearchResults(r);
  } catch (e) {
    $('#searchMeta').textContent = '';
    $('#searchResults').innerHTML = `<div class="search-empty">搜索失败：${esc(e.message)}</div>`;
  } finally {
    search.busy = false;
  }
}

/**
 * 搜索片段：先把 $...$ 公式挖出来保护住，只对普通文字做高亮，
 * 再把公式原样放回去交给 KaTeX 排版（免得 <mark> 插进公式里把它弄坏）。
 */
function highlightSnippet(text, q) {
  const store = [];
  let masked = String(text).replace(/\$\$[\s\S]*?\$\$|\$[^$\n]*\$/g, (m) => {
    store.push(m);
    return `\u0000${store.length - 1}\u0000`;
  });
  // 截断可能把公式切断，剩下的孤立 $ 直接去掉更清爽
  masked = masked.replace(/\$/g, '');
  let html = esc(masked);
  for (const t of q.split(/\s+/).filter(Boolean)) {
    const re = new RegExp('(' + t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'gi');
    html = html.replace(re, '<mark>$1</mark>');
  }
  return html.replace(/\u0000(\d+)\u0000/g, (_, i) => esc(store[Number(i)] ?? ''));
}

const KIND_LABEL = {
  transcript: '讲稿原话',
  board: '板书',
  section: '笔记正文',
  overview: '概览',
  objective: '学习目标',
  formulas: '公式',
  glossary: '术语表',
  quiz: '自测题',
};

function renderSearchResults(r) {
  const hits = r.hits || [];
  if (r.mode === 'ai') {
    $('#searchMeta').textContent = hits.length
      ? `AI 判断出 ${hits.length} 处相关（从 ${r.candidates} 个候选里挑出）`
      : 'AI 没有找到相关内容';
  } else {
    $('#searchMeta').textContent = hits.length ? `找到 ${r.total} 处（显示前 ${hits.length} 处）` : '没有找到';
  }
  if (r.answer) {
    const box = $('#searchAnswer');
    box.classList.remove('hidden');
    box.innerHTML = `<div class="who">🤖 AI 直接回答</div>${mdSafe(r.answer)}`;
    renderMath(box);
  } else {
    $('#searchAnswer').classList.add('hidden');
  }
  if (!hits.length) {
    $('#searchResults').innerHTML = `<div class="search-empty">
      没有找到「${esc(search.q)}」<br>
      ${search.mode === 'ai' ? '换个说法再试试，或者切回「原话」按字面找。' : '试试切到「AI 模糊」，用大概的意思来找。'}
    </div>`;
    return;
  }
  $('#searchResults').innerHTML = hits
    .map((h, i) => {
      const kind = KIND_LABEL[h.kind] || h.kind;
      const label = h.label && h.label !== kind && !h.label.startsWith(kind) ? `<span class="tiny">${esc(h.label)}</span>` : '';
      return `<div class="sr-card" data-i="${i}">
        <div class="sr-head">
          <span class="p">${esc(h.ptitle)}</span>
          <span class="tag time">${esc(kind)}</span>
          ${h.time ? `<span class="tag">${esc(h.time)}</span>` : ''}
          ${label}
        </div>
        <div class="sr-body">${highlightSnippet(h.snippet, search.q)}</div>
        ${h.why ? `<div class="sr-why">为什么相关：${esc(h.why)}</div>` : ''}
      </div>`;
    })
    .join('');
  renderMath($('#searchResults'));
  $$('#searchResults .sr-card').forEach((card) => {
    card.onclick = () => openSearchHit(hits[Number(card.dataset.i)]);
  });
}

/** 点搜索结果 → 打开对应任务，并跳到对应的章节/板书 */
async function openSearchHit(hit) {
  await openProject(hit.pid);
  if (hit.kind === 'section' && hit.t != null) {
    const secs = state.sections || [];
    let idx = -1;
    for (let i = 0; i < secs.length; i++) if (secs[i].start <= hit.t + 1) idx = i;
    if (idx >= 0) {
      activateTab('notes');
      const el = $$('#noteList .note-card')[idx + 1]; // 第 0 张是概览
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        el.classList.add('flash');
        setTimeout(() => el.classList.remove('flash'), 2200);
      }
      return;
    }
  }
  if (hit.kind === 'board') {
    activateTab('board');
    const cards = $$('#boardGrid .board-card');
    const el = cards[Math.min(cards.length - 1, Math.max(0, cards.findIndex((c) => c.textContent.includes(hit.time))))];
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('flash');
      setTimeout(() => el.classList.remove('flash'), 2200);
    }
    return;
  }
  activateTab('notes');
  $('#noteList')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/** 前端版的「从分享文案里抠链接」，规则和服务端保持一致（服务端才是权威）。 */
function normalizeInput(raw) {
  const text = String(raw || '').trim();
  if (!text) return '';
  if (/^[a-zA-Z]:[\\/]/.test(text)) return text;
  let url = (text.match(/https?:\/\/[^\s"'<>「」【】（）()《》，,、]+/i) || [])[0] || '';
  if (!url) {
    const bv = text.match(/\b(BV[0-9A-Za-z]{8,12})\b/);
    const av = text.match(/\b(av\d{5,12})\b/i);
    if (bv) url = `https://www.bilibili.com/video/${bv[1]}`;
    else if (av) url = `https://www.bilibili.com/video/${av[1]}`;
    else return text;
  }
  const TRACKING = new Set([
    'vd_source', 'spm_id_from', 'from_source', 'from_spmid', 'share_source', 'share_medium',
    'share_plat', 'share_tag', 'share_times', 'bbid', 'ts', 'timestamp', 'unique_k', 'seid',
    'buvid', 'up_id', 'si', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_term',
    'utm_content', 'fbclid', 'gclid', 'feature',
  ]);
  try {
    const u = new URL(url);
    for (const k of [...u.searchParams.keys()]) if (TRACKING.has(k.toLowerCase())) u.searchParams.delete(k);
    url = u.toString().replace(/\?$/, '');
  } catch {}
  return url;
}

/**
 * 通用确认弹窗。**不用浏览器原生 confirm** —— 页面弹出过几次对话框后，
 * 浏览器会显示「阻止此页面创建更多对话框」，之后 confirm() 永远返回 false，
 * 用户点删除就完全没有反应（数据其实没删）。自己画一个就不会有这个坑，
 * 而且提示文字能写清楚、按钮不会自己消失。
 */
function askConfirm({ title = '确认操作', text = '', yesText = '确定', danger = true } = {}) {
  return new Promise((resolve) => {
    const mask = $('#okMask');
    $('#okTitle').textContent = title;
    $('#okText').innerHTML = text;
    const yes = $('#okYes');
    yes.textContent = yesText;
    yes.classList.toggle('danger', !!danger);
    mask.classList.remove('hidden');
    const done = (v) => {
      mask.classList.add('hidden');
      yes.onclick = null;
      $('#okNo').onclick = null;
      mask.onclick = null;
      resolve(v);
    };
    yes.onclick = () => done(true);
    $('#okNo').onclick = () => done(false);
    mask.onclick = (e) => {
      if (e.target === mask) done(false);
    };
  });
}

/* ─────────────── 版本检查（改了代码后提示刷新） ─────────────── */
let myBuild = '';

async function checkBuild() {
  try {
    const r = await fetch('/api/life');
    const j = await r.json();
    if (!j.build) return;
    if (!myBuild) {
      myBuild = j.build;
      return;
    }
    if (j.build !== myBuild) {
      $('#verBanner')?.classList.remove('hidden');
    }
  } catch {}
}

/* ─────────────── 删除任务 ─────────────── */
function armConfirm(btn, hint) {
  if (btn.dataset.armed === '1') return true;
  const old = btn.textContent;
  btn.dataset.armed = '1';
  btn.textContent = hint || '确认删除？';
  btn.classList.add('danger');
  clearTimeout(Number(btn.dataset.timer || 0));
  btn.dataset.timer = String(
    setTimeout(() => {
      btn.dataset.armed = '0';
      btn.textContent = old;
      btn.classList.remove('danger');
    }, 4000),
  );
  return false;
}

function disarmDelete(btn, old) {
  btn.dataset.armed = '0';
  if (old) btn.textContent = old;
  btn.classList.remove('danger');
}

async function doDeleteProject(id, btn) {
  try {
    await api.del('/api/projects/' + id);
    toast('已删除', 'ok');
    if (state.current?.id === id) {
      state.current = null;
      switchView('home');
    }
    await refreshProjects();
  } catch (e) {
    toast('删除失败：' + e.message, 'err');
  } finally {
    disarmDelete(btn, '删除');
  }
}

/* ─────────────── 批量选集 ─────────────── */
let partsInfo = null;

/** 粘进来的链接如果是合集，就在输入框下面提示一句，让用户去勾选集。 */
async function checkMultiParts() {
  const url = normalizeInput($('#inputUrl').value.trim());
  const hint = $('#multiHint');
  hint.classList.add('hidden');
  if (!url || !/^https?:/i.test(url)) return null;
  // 只对 B 站多 P 视频做自动探测（免登录、秒回）；其它平台等用户点按钮再查
  if (!/bilibili\.com\/video\/BV/i.test(url)) return null;
  try {
    const info = await api.post('/api/parts', { url });
    partsInfo = info;
    if (info.parts.length > 1) {
      $('#multiHintText').textContent = `这是一个合集，共 ${info.parts.length} 集 —— 不用一集一集粘链接，直接批量勾选。`;
      hint.classList.remove('hidden');
    }
    return info;
  } catch {
    return null;
  }
}

async function openPartsPicker() {
  const hint = $('#multiHint');
  const url = normalizeInput($('#inputUrl').value.trim());
  $('#partsMask').classList.remove('hidden');
  $('#partsList').innerHTML = '<p class="tiny">正在读取选集…</p>';
  $('#partsStatus').textContent = '';
  $('#partsGo').disabled = true;
  try {
    if (!partsInfo || !url) partsInfo = await api.post('/api/parts', { url });
    if (!partsInfo) throw new Error('请先填写视频链接');
    renderParts(partsInfo);
    hint.classList.add('hidden');
  } catch (e) {
    $('#partsList').innerHTML = `<p class="tiny">读取失败：${esc(e.message)}</p>`;
  }
}

function fmtDur(sec) {
  const s = Number(sec) || 0;
  if (!s) return '';
  const m = Math.round(s / 60);
  return m >= 60 ? `${Math.floor(m / 60)} 时 ${m % 60} 分` : `${m} 分`;
}

function renderParts(info) {
  const list = $('#partsList');
  list.innerHTML = info.parts
    .map(
      (p) => `<label data-i="${p.index}" data-title="${esc(p.title)}">
        <input type="checkbox" class="part-cb" value="${p.index}">
        <span>${p.index}. ${esc(p.title)}</span>
        <span class="dur">${fmtDur(p.duration)}</span>
      </label>`,
    )
    .join('');
  list.querySelectorAll('.part-cb').forEach((cb) => {
    cb.onchange = () => {
      cb.closest('label').classList.toggle('on', cb.checked);
      partsCount();
    };
  });
  // 默认勾上「用户当前链接指向的那一集」
  const cur = Number((normalizeInput($('#inputUrl').value).match(/[?&]p=(\d+)/) || [])[1] || 0);
  if (cur) {
    const cb = list.querySelector(`.part-cb[value="${cur}"]`);
    if (cb) {
      cb.checked = true;
      cb.closest('label').classList.add('on');
    }
  }
  partsCount();
}

function partsCount() {
  const n = $$('#partsList .part-cb:checked').length;
  $('#partsCount').textContent = `已选 ${n} / ${partsInfo?.parts.length || 0} 集`;
  $('#partsGo').disabled = n === 0;
  $('#partsGo').textContent = n ? `创建 ${n} 个任务` : '创建任务';
}

/** 只让「筛选」命中的那些集显示出来 */
function filterParts(kw) {
  const k = String(kw || '').trim();
  $$('#partsList label').forEach((el) => {
    const hit = !k || el.dataset.title.includes(k);
    el.style.display = hit ? '' : 'none';
  });
}

async function createBatch() {
  const picks = $$('#partsList .part-cb:checked').map((c) => Number(c.value));
  if (!picks.length) return;
  const url = normalizeInput($('#inputUrl').value.trim());
  const titles = {};
  for (const p of partsInfo?.parts || []) if (picks.includes(p.index)) titles[p.index] = p.title;
  const btn = $('#partsGo');
  btn.disabled = true;
  btn.textContent = '创建中…';
  $('#partsStatus').textContent = '正在建任务…';
  try {
    const r = await api.post('/api/projects/batch', {
      url,
      parts: picks,
      titles,
      options: { density: $('#selDensity')?.value || 'balanced' },
    });
    $('#partsStatus').textContent = `✓ 已创建 ${r.created.length} 个任务，会按队列逐个处理`;
    toast(`已创建 ${r.created.length} 个任务`, 'ok');
    addLog(`📚 已批量创建 ${r.created.length} 个任务（会排队处理）`, 'ok');
    refreshProjects();
    setTimeout(() => {
      $('#partsMask').classList.add('hidden');
      partsInfo = null;
      refreshProjects();
    }, 1200);
  } catch (e) {
    $('#partsStatus').textContent = '创建失败：' + e.message;
    toast('创建失败：' + e.message, 'err');
  } finally {
    btn.disabled = false;
    partsCount();
  }
}

/* ─────────────── 视频对照模式 ─────────────── */
/**
 * 把课程链接变成「只有视频」的播放器地址。
 * B 站用官方嵌入播放器（player.bilibili.com），它天然就只有画面和播放控件，
 * 不会带 UP 主信息、推荐位这些杂七杂八的东西 —— 比截取网页可靠得多。
 * YouTube 同理用 /embed/。
 */
function embedUrlOf(raw) {
  const url = String(raw || '');
  if (!url) return '';
  const bv = url.match(/bilibili\.com\/video\/(BV[0-9A-Za-z]+)/i);
  if (bv) {
    let p = '1';
    try {
      p = new URL(url).searchParams.get('p') || '1';
    } catch {}
    return `https://player.bilibili.com/player.html?bvid=${bv[1]}&p=${p}&autoplay=0&high_quality=1&danmaku=0`;
  }
  if (/b23\.tv\//i.test(url)) return ''; // 短链要展开才能拿到 BV 号，交给「在网页打开」
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([\w-]{6,})/i);
  if (yt) {
    let t = '';
    try {
      t = new URL(url).searchParams.get('t') || '';
    } catch {}
    const sec = t ? `&start=${String(t).replace(/[^\d]/g, '')}` : '';
    return `https://www.youtube.com/embed/${yt[1]}?rel=0${sec}`;
  }
  return '';
}

function currentVideoUrl() {
  return state.current?.url || state.current?.input || state.current?.source?.url || '';
}

async function toggleVideoMode(on) {
  const pane = document.querySelector('.pane[data-pane="preview"]');
  const box = $('#videoMode');
  if (!pane || !box) return;
  if (!on) {
    box.classList.add('hidden');
    pane.classList.remove('video-on');
    $('#vmIframe').src = 'about:blank';
    document.body.classList.remove('video-mode-on');
    return;
  }
  const src = state.current?.url || (await api.get('/api/projects/' + state.current.id).then((d) => d.url || d.input).catch(() => ''));
  const embed = embedUrlOf(src);
  if (!embed) {
    toast('这个链接没法内嵌播放，已改为在新窗口打开', 'warn');
    if (src) window.open(src, '_blank');
    return;
  }
  $('#vmIframe').src = embed;
  $('#vmTitle').textContent = state.current?.title || '视频对照';
  box.classList.remove('hidden');
  pane.classList.add('video-on');
  document.body.classList.add('video-mode-on');
  // 滚到预览区顶部，让视频和笔记两块都正好在视野里
  const bar = document.querySelector('.pane[data-pane="preview"] .preview-bar');
  if (bar) bar.scrollIntoView({ block: 'start' });
  // 对照看的时候，笔记预览滚到最上面，方便从头对着看
  try {
    $('#previewFrame').contentWindow.scrollTo(0, 0);
  } catch {}
}

/* ─────────────── 选中文字 → 右键 → 问 AI ─────────────── */

let askContext = '';

function hideCtxMenu() {
  $('#ctxMenu').classList.add('hidden');
}

function showCtxMenu(x, y, text) {
  const m = $('#ctxMenu');
  askContext = String(text || '').trim().slice(0, 4000);
  m.classList.remove('hidden');
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(6, Math.min(x, window.innerWidth - r.width - 8)) + 'px';
  m.style.top = Math.max(6, Math.min(y, window.innerHeight - r.height - 8)) + 'px';
}

function openAsk(text, initial) {
  hideCtxMenu();
  askContext = String(text || '').trim().slice(0, 4000);
  $('#askQuote').textContent = askContext || '（没有选中内容）';
  $('#askQ').value = initial || '';
  const box = $('#askAnswer');
  box.classList.add('hidden');
  box.innerHTML = '';
  $('#askAgain').classList.add('hidden');
  $('#askStatus').textContent = '';
  $('#askMask').classList.remove('hidden');
  setTimeout(() => $('#askQ').focus(), 30);
}

async function runAsk() {
  const q = $('#askQ').value.trim();
  if (!q) {
    toast('先写你要问的问题', 'err');
    return;
  }
  const btn = $('#askGo');
  btn.disabled = true;
  $('#askStatus').textContent = '正在检索笔记并问 AI…（通常几秒）';
  try {
    const r = await api.post('/api/ask', { question: q, context: askContext });
    const box = $('#askAnswer');
    box.classList.remove('hidden');
    box.textContent = r.answer || '';
    renderMath(box);
    // 知识库有没有真的参与：让用户看得见
    const kb = r.kb || {};
    if (kb.used) {
      const tip = document.createElement('div');
      tip.className = 'tiny';
      tip.style.marginTop = '8px';
      tip.textContent = `🧠 已从知识库检索到 ${kb.count} 段相关笔记，一并交给了模型`;
      box.appendChild(tip);
    }
    $('#askStatus').textContent = kb.used ? `✓ 回答好了（引用了 ${kb.count} 段笔记）` : '✓ 回答好了';
    $('#askAgain').classList.remove('hidden');
  } catch (e) {
    $('#askStatus').textContent = '问失败了：' + e.message;
    toast('问 AI 失败：' + e.message, 'err');
  } finally {
    btn.disabled = false;
  }
}

/**
 * 给笔记预览的 iframe 装一份右键菜单。
 * iframe 里选中的文字在父窗口的 window.getSelection() 里拿不到，所以必须注入进去。
 */
function installCtxInFrame() {
  const fr = $('#previewFrame');
  if (!fr) return;
  let doc = null;
  try {
    doc = fr.contentDocument;
  } catch {
    return;
  }
  if (!doc || doc.__ctxInstalled) return;
  doc.__ctxInstalled = true;
  doc.addEventListener('contextmenu', (e) => {
    let t = '';
    try {
      t = String(doc.getSelection()?.toString() || '').trim();
    } catch {}
    if (!t) return; // 没选中就留给浏览器原生菜单
    e.preventDefault();
    const box = fr.getBoundingClientRect();
    showCtxMenu(box.left + e.clientX, box.top + e.clientY, t);
  });
  doc.addEventListener('mousedown', () => hideCtxMenu());
}

/* ─────────────── 知识库（seekdb / OceanBase 向量检索） ─────────────── */

let kbAvailable = false;

async function refreshKb() {
  const st = $('#kbState');
  if (!st) return;
  try {
    const r = await api.get('/api/kb/stats');
    kbAvailable = !!r.available;
    if (!r.available) {
      st.textContent = '未安装（可选功能）';
      return;
    }
    if (r.ok) st.textContent = `已就绪 · ${r.count == null ? '若干' : r.count} 段`;
    else st.textContent = '已安装，尚未建索引';
  } catch {
    st.textContent = '检查失败';
  }
}

async function rebuildKb() {
  const btn = $('#btnKbRebuild');
  const st = $('#kbState');
  btn.disabled = true;
  st.textContent = '正在切片 + 向量化入库…';
  try {
    const r = await api.post('/api/kb/ingest', { reset: true });
    if (r.ok) {
      st.textContent = `已就绪 · ${r.chunks} 段（${(r.took_ms / 1000).toFixed(1)} 秒）`;
      toast(`知识库重建完成：${r.chunks} 段`, 'ok');
    } else {
      st.textContent = '重建失败';
      toast('重建失败：' + (r.error || '未知错误'), 'err');
    }
  } catch (e) {
    st.textContent = '重建失败';
    toast('重建失败：' + e.message, 'err');
  } finally {
    btn.disabled = false;
  }
}

async function testKb() {
  const box = $('#kbHits');
  const q = (($('#searchInput') && $('#searchInput').value.trim()) || ($('#askQ') && $('#askQ').value.trim()) || '').trim();
  if (!q) {
    toast('先在搜索框里输入几个关键词，再点检索测试', 'err');
    return;
  }
  box.classList.remove('hidden');
  box.innerHTML = '<p class="tiny">检索中…</p>';
  try {
    const r = await api.post('/api/kb/search', { q, k: 5 });
    if (!r.ok) {
      box.innerHTML = `<p class="tiny">检索失败：${esc(r.error || '')}</p>`;
      return;
    }
    if (!r.hits.length) {
      box.innerHTML = '<p class="tiny">没有命中（可能还没建索引，先点「重建索引」）</p>';
      return;
    }
    box.innerHTML = r.hits
      .map(
        (h) => `<div class="kb-hit">
        <div class="kb-where">${esc(h.project || '')} · ${esc(h.section || '')}${
          h.kind === 'example' ? ' · 例题' : h.kind === 'pattern' ? ' · 套路' : ''
        }<span class="kb-dist">${h.distance == null ? '' : '距离 ' + h.distance.toFixed(3)}</span></div>
        ${esc(String(h.text || '').slice(0, 180))}${String(h.text || '').length > 180 ? '…' : ''}
      </div>`,
      )
      .join('');
  } catch (e) {
    box.innerHTML = `<p class="tiny">检索失败：${esc(e.message)}</p>`;
  }
}

/* ─────────────── 整章做题技巧 ─────────────── */
let sumPickData = null;
/** 当前正在看的总结 id（删除按钮用）。null = 没有可删的。 */
let currentSummaryId = null;

async function openSummary() {
  $('#sumMask').classList.remove('hidden');
  $('#sumList').classList.add('hidden');
  $('#sumBack').classList.remove('hidden');
  $('#sumNew').classList.add('hidden');
  $('#sumDel').classList.add('hidden');
  $('#sumOut').classList.add('hidden');
  $('#sumOut').innerHTML = '';
  $('#sumDownload').classList.add('hidden');
  $('#sumRegen').classList.add('hidden');
  $('#sumPick').classList.remove('hidden');
  $('#sumGo').classList.remove('hidden');
  $('#sumStatus').textContent = '正在读取各任务的章节…';
  try {
    const r = await api.get('/api/summary/pickable');
    sumPickData = r.projects || [];
  } catch (e) {
    $('#sumStatus').textContent = '读取失败：' + e.message;
    return;
  }
  const withSecs = sumPickData.filter((p) => p.sections.length);
  if (!withSecs.length) {
    $('#sumPick').innerHTML = '<p class="tiny">还没有任何已完成的任务。先跑出一个笔记任务再来。</p>';
    $('#sumStatus').textContent = '';
    return;
  }
  // 默认勾上当前任务（如果它在列表里）
  const cur = state.current?.id;
  $('#sumPick').innerHTML = withSecs
    .map(
      (p) => `
    <div class="sum-proj" data-pid="${esc(p.projectId)}">
      <label><input type="checkbox" class="sum-all" ${p.projectId === cur ? 'checked' : ''}> ${esc(p.title)}
        <span class="tiny">（${p.sections.length} 节）</span></label>
      <div class="sum-secs">
        ${p.sections
          .map(
            (s) =>
              `<label><input type="checkbox" class="sum-sec" value="${s.index}" ${p.projectId === cur ? 'checked' : ''}> ${s.index + 1}. ${s.titleHtml || esc(s.title)}</label>`,
          )
          .join('')}
      </div>
    </div>`,
    )
    .join('');
  $('#sumPick').querySelectorAll('.sum-all').forEach((cb) => {
    cb.onchange = () => {
      cb.closest('.sum-proj').querySelectorAll('.sum-sec').forEach((s) => (s.checked = cb.checked));
      sumCount();
    };
  });
  $('#sumPick').querySelectorAll('.sum-sec').forEach((cb) => (cb.onchange = sumCount));
  sumCount();
  renderMath($('#sumPick')); // 章节标题里的公式要排版，别露成 \dfrac{...} 源码
}

function sumCount() {
  const n = $$('#sumPick .sum-sec:checked').length;
  const chars = $$('#sumPick .sum-proj').reduce((a, el) => {
    const pid = el.dataset.pid;
    const p = (sumPickData || []).find((x) => x.projectId === pid);
    if (!p) return a;
    const picked = [...el.querySelectorAll('.sum-sec:checked')].map((c) => Number(c.value));
    return a + picked.reduce((b, i) => b + (p.sections.find((s) => s.index === i)?.chars || 0), 0);
  }, 0);
  $('#sumStatus').textContent = n ? `已选 ${n} 节，约 ${Math.round(chars / 1000)} 千字材料` : '还没勾选';
  $('#sumGo').disabled = n === 0;
}

function collectPicks() {
  const picks = [];
  $$('#sumPick .sum-proj').forEach((el) => {
    const sections = [...el.querySelectorAll('.sum-sec:checked')].map((c) => Number(c.value));
    if (sections.length) picks.push({ projectId: el.dataset.pid, sections });
  });
  return picks;
}

/* ── 我生成过的做题技巧：列表 / 打开 / 删除 ── */

/** 侧栏「📚 我生成过的做题技巧」：列出历史，可打开可删除。 */
async function openSummaryList() {
  $('#sumMask').classList.remove('hidden');
  $('#sumPick').classList.add('hidden');
  $('#sumOut').classList.add('hidden');
  $('#sumDownload').classList.add('hidden');
  $('#sumRegen').classList.add('hidden');
  $('#sumGo').classList.add('hidden');
  $('#sumBack').classList.add('hidden');
  $('#sumNew').classList.remove('hidden');
  $('#sumDel').classList.add('hidden');
  const box = $('#sumList');
  box.classList.remove('hidden');
  box.innerHTML = '<p class="tiny">正在读取…</p>';
  $('#sumStatus').textContent = '已生成的做题技巧都存在本机（data/summaries），可以随时打开或删除';
  try {
    const r = await api.get('/api/summary');
    const items = r.items || [];
    updateSumBadge(items.length);
    if (!items.length) {
      box.innerHTML =
        '<p class="tiny">还没有生成过。点下面的「＋ 生成新的」，或者用侧栏的「🧭 整章做题技巧」。</p>';
      return;
    }
    box.innerHTML = items
      .map(
        (s) => `<div class="sum-row" data-id="${esc(s.id)}">
        <div class="sum-row-main">
          <div class="sum-row-t">${esc(s.title || '（无标题）')} ${
            s.isNew ? '<span class="sum-new">新版 · 可出题</span>' : '<span class="sum-old">旧版 · 无出题按钮</span>'
          }</div>
          <div class="sum-row-m">${new Date(s.at).toLocaleString('zh-CN', { hour12: false })} · ${
            s.isNew ? `${s.patterns} 类套路` : `${Math.round((s.chars || 0) / 1000)} 千字`
          } · 来源：${esc((s.sources || []).map((x) => x.title).join('、').slice(0, 60))}</div>
        </div>
        <button class="btn small" data-open="${esc(s.id)}">打开</button>
        <button class="btn small ghost danger" data-del="${esc(s.id)}">删除</button>
      </div>`,
      )
      .join('');
    box.querySelectorAll('[data-open]').forEach((b) => {
      b.onclick = () => openStoredSummary(b.dataset.open);
    });
    box.querySelectorAll('[data-del]').forEach((b) => {
      b.onclick = async () => {
        const t = b.closest('.sum-row').querySelector('.sum-row-t').textContent.replace(/新版.*|旧版.*/, '').trim();
        const ok = await askConfirm({
          title: '删除这份做题技巧？',
          text: `「${esc(t)}」<br>删掉就没了（课堂笔记本身不受影响）。`,
          yesText: '删除',
        });
        if (!ok) return;
        try {
          await api.del('/api/summary/' + b.dataset.del);
          toast('已删除', 'ok');
          openSummaryList();
        } catch (e) {
          toast('删除失败：' + e.message, 'err');
        }
      };
    });
  } catch (e) {
    box.innerHTML = `<p class="tiny">读取失败：${esc(e.message)}</p>`;
  }
}

function updateSumBadge(n) {
  const b = $('#badgeSum');
  if (!b) return;
  b.textContent = String(n);
  b.classList.toggle('hidden', !n);
}

/** 打开一份已经存下来的做题技巧。 */
async function openStoredSummary(id) {
  const box = $('#sumOut');
  $('#sumList').classList.add('hidden');
  $('#sumPick').classList.add('hidden');
  $('#sumNew').classList.add('hidden');
  $('#sumBack').classList.remove('hidden');
  box.classList.remove('hidden');
  box.innerHTML = '<p class="tiny">正在读取…</p>';
  try {
    const s = await api.get('/api/summary/' + id);
    if (s.plan?.patterns?.length) {
      renderSummaryPlan(s.plan, s.id);
    } else {
      // 旧格式：只有 markdown 渲染结果，没有套路卡片/AI 出题
      box.innerHTML =
        (s.html || '') +
        '<p class="tiny" style="margin-top:14px">⚠️ 这是<b>旧版格式</b>（在我加「套路卡片 / 课程例题 / AI 出类似题目」之前生成的），所以看不到那些。想升级就点「＋ 生成新的」重新生成一份。</p>';
      renderMath(box);
    }
    $('#sumDownload').classList.remove('hidden');
    $('#sumDownload').onclick = () => {
      const blob = new Blob([s.markdown || ''], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = (s.plan?.title || '做题技巧') + '.md';
      a.click();
      URL.revokeObjectURL(a.href);
    };
    $('#sumStatus').textContent = `生成于 ${new Date(s.at).toLocaleString('zh-CN', { hour12: false })}`;
    currentSummaryId = s.id;
    $('#sumDel').classList.remove('hidden');
  } catch (e) {
    box.innerHTML = `<p class="tiny">读取失败：${esc(e.message)}</p>`;
  }
}

/* ─────────────── 整章做题技巧：结构化渲染（套路卡片 + 例题 + AI 出题） ─────────────── */

/** 把后端返回的结构化 plan 渲染成套路的卡片列表。 */
function renderSummaryPlan(plan, summaryId) {
  const out = $('#sumOut');
  const H = [];
  H.push(`<h1 class="sum-title">${esc(plan.title || '做题技巧手册')}</h1>`);
  if (plan.covers) H.push(`<p class="sum-covers">${esc(plan.covers)}</p>`);

  H.push('<h2>做题套路（按知识点的逻辑顺序）</h2>');
  for (const p of plan.patterns || []) {
    H.push(`<div class="sum-pat" data-no="${p.no}">`);
    H.push(`<div class="sum-pat-head"><span class="sum-pat-no">${p.no}</span><b>${esc(p.name)}</b></div>`);
    H.push('<table class="sum-tbl">');
    if (p.when) H.push(`<tr><td class="k">什么条件</td><td>${esc(p.when)}</td></tr>`);
    if (p.tool) H.push(`<tr><td class="k">用哪个工具</td><td>${esc(p.tool)}</td></tr>`);
    if (p.distinguish) H.push(`<tr><td class="k">和相似公式怎么区分</td><td>${esc(p.distinguish)}</td></tr>`);
    H.push('</table>');
    if (p.steps?.length) {
      H.push('<div class="sum-block"><b>步骤</b><ol>');
      for (const s of p.steps) H.push(`<li>${esc(s)}</li>`);
      H.push('</ol></div>');
    }
    if (p.pitfalls?.length) {
      H.push('<div class="sum-block"><b>易错</b><ul>');
      for (const s of p.pitfalls) H.push(`<li>${esc(s)}</li>`);
      H.push('</ul></div>');
    }
    if (p.examples?.length) {
      H.push('<div class="sum-block sum-ex"><b>课程里的例题与解题过程</b>');
      for (const e of p.examples) {
        H.push('<div class="sum-ex-one">');
        H.push(
          `<div class="sum-ex-q"><span class="sum-ex-tag">题目</span>${esc(e.text || '')}</div>`,
        );
        if (e.solution) H.push(`<div class="sum-ex-s"><span class="sum-ex-tag">解题过程</span>${esc(e.solution)}</div>`);
        H.push('</div>');
      }
      H.push('</div>');
    }
    H.push(
      `<div class="sum-pat-actions"><button class="btn small primary" data-practice="${p.no}">🤖 AI 出类似题目</button>` +
        `<span class="tiny" data-pstate="${p.no}"></span></div>`,
    );
    H.push(`<div class="sum-practice hidden" data-pbox="${p.no}"></div>`);
    H.push('</div>');
  }

  if (plan.traps?.length) {
    H.push('<h2>三、通用易错点</h2><ul class="sum-traps">');
    for (const t of plan.traps) H.push(`<li>${esc(t)}</li>`);
    H.push('</ul>');
  }

  out.innerHTML = H.join('');
  renderMath(out);
  out.querySelectorAll('[data-practice]').forEach((b) => {
    b.onclick = () => runPractice(summaryId, Number(b.dataset.practice), false);
  });
}

/** 点「AI 出类似题目」：拉 3 道题并渲染在套路卡片里。 */
async function runPractice(summaryId, no, regenerate) {
  const box = document.querySelector(`[data-pbox="${no}"]`);
  const st = document.querySelector(`[data-pstate="${no}"]`);
  if (!box) return;
  box.classList.remove('hidden');
  if (regenerate) box.innerHTML = '';
  if (st) st.textContent = regenerate ? '正在重新出题…' : '正在出题（约 10~30 秒）…';
  try {
    const r = await api.post('/api/summary/practice', { summaryId, no, regenerate });
    const H = ['<div class="sum-practice-head">🧪 针对这个套路出的练习题</div>'];
    for (const p of r.problems || []) {
      H.push('<div class="sum-prob">');
      H.push(
        `<div class="sum-prob-q">${p.level ? `<span class="sum-lv">${esc(p.level)}</span>` : ''}${p.no}. ${esc(p.question)}</div>`,
      );
      if (p.hint) H.push(`<div class="tiny sum-hint">提示：${esc(p.hint)}</div>`);
      H.push(
        `<div class="sum-ans-actions"><button class="btn small ghost" data-ans="${no}-${p.no}">看答案</button></div>` +
          `<div class="sum-prob-a hidden" data-ansbox="${no}-${p.no}">${esc(p.answer)}</div>`,
      );
      H.push('</div>');
    }
    H.push(`<div class="sum-ans-actions"><button class="btn small ghost" data-regen="${no}">🔄 换一批</button></div>`);
    box.innerHTML = H.join('');
    renderMath(box);
    box.querySelectorAll('[data-ans]').forEach((b) => {
      b.onclick = () => {
        const t = box.querySelector(`[data-ansbox="${b.dataset.ans}"]`);
        if (!t) return;
        const hide = !t.classList.contains('hidden');
        t.classList.toggle('hidden', hide);
        b.textContent = hide ? '看答案' : '收起答案';
      };
    });
    const rb = box.querySelector('[data-regen]');
    if (rb) rb.onclick = () => runPractice(summaryId, no, true);
    if (st) st.textContent = '✓ 已出题（点「换一批」可重新出）';
    if (regenerate) toast('已重新出题', 'ok');
  } catch (e) {
    if (st) st.textContent = '出题失败：' + e.message;
    toast('出题失败：' + e.message, 'err');
  }
}

async function runSummary() {
  const picks = collectPicks();
  if (!picks.length) return;
  const btn = $('#sumGo');
  btn.disabled = true;
  const old = btn.textContent;
  btn.textContent = '正在提炼…';
  $('#sumStatus').textContent = '正在读材料、提炼做题技巧，通常 20~60 秒…';
  try {
    const r = await api.post('/api/summary', { picks });
    $('#sumPick').classList.add('hidden');
    $('#sumGo').classList.add('hidden');
    const out = $('#sumOut');
    out.classList.remove('hidden');
    // 新格式：结构化 plan（套路卡片 + 例题 + AI 出题按钮）
    // 老总结没有 plan，退回直接渲染 markdown 的 html
    if (r.plan && Array.isArray(r.plan.patterns) && r.plan.patterns.length) {
      renderSummaryPlan(r.plan, r.id);
    } else {
      out.innerHTML = r.html || '';
      renderMath(out);
    }
    $('#sumDownload').classList.remove('hidden');
    // 刚生成的这份也允许直接删（不用退回列表）
    currentSummaryId = r.id;
    $('#sumDel').classList.remove('hidden');
    $('#sumDownload').onclick = () => {
      const blob = new Blob([r.markdown || ''], { type: 'text/markdown;charset=utf-8' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = '做题技巧.md';
      a.click();
      URL.revokeObjectURL(a.href);
    };
    const regen = $('#sumRegen');
    regen.classList.remove('hidden');
    regen.onclick = () => {
      $('#sumPick').classList.remove('hidden');
      $('#sumGo').classList.remove('hidden');
      runSummary();
    };
    $('#sumStatus').textContent = `✓ 生成完成（来源：${(r.sources || []).map((s) => s.title).join('、')}）`;
    addLog('🧭 整章做题技巧已生成', 'ok');
  } catch (e) {
    $('#sumStatus').textContent = '生成失败：' + e.message;
    toast('生成失败：' + e.message, 'err');
  } finally {
    btn.disabled = false;
    btn.textContent = old;
  }
}

/* ─────────────── AI 补充（成稿预览里的旁注 + 补充讲解页） ─────────────── */
const supp = { items: [], on: true, busy: false };
// AI 审校：只含「根本错误」。红色感叹号已经烧进成稿（关掉批注也看得见），
// 这里的数据用来在开着批注时画出红色批注说明。
const audit = { items: [], cursor: 1 };
let pendingAuditJump = false; // ?audit=1 时，等审校数据加载完再跳

async function loadSupplements() {
  if (!state.current) return;
  try {
    // 这个接口顺带返回 AI 审校结果（红色提醒与红色批注都要用）
    const r = await api.get(`/api/projects/${state.current.id}/supplements`);
    supp.items = r.items || [];
    audit.items = r.audit || [];
  } catch {
    supp.items = [];
    audit.items = [];
  }
  renderSupplements();
  renderAuditBadge();
  if (supp.items.length || audit.items.length) setTimeout(drawMarginNotes, 200); // iframe 可能已经加载完了
  if (pendingAuditJump && audit.items.length) {
    pendingAuditJump = false;
    activateTab('preview');
    setTimeout(() => gotoAuditFlag(0), 1200);
  }
}

/** 审校问题的编号方框：点「1」跳到第 1 处，点「2」跳到第 2 处…… */
function renderAuditBadge() {
  const group = $('#auditGroup');
  const box = $('#auditChips');
  if (!group || !box) return;
  const n = audit.items.length;
  group.classList.toggle('hidden', !n);
  if (!n) {
    box.innerHTML = '';
    return;
  }
  const cur = audit.cursor || 0;
  box.innerHTML = audit.items
    .map((it, i) => {
      const tip = `${i + 1}. ${it.title || '问题'}${it.videoTime ? `（与视频 ${it.videoTime} 不符）` : ''}`;
      return `<button class="audit-chip${i + 1 === cur ? ' active' : ''}" data-i="${i}" title="${esc(tip)}">${i + 1}</button>`;
    })
    .join('');
  box.querySelectorAll('.audit-chip').forEach((b) => {
    b.onclick = () => gotoAuditFlag(Number(b.dataset.i));
  });
}

function renderSupplements() {
  const n = supp.items.length;
  $('#tabsSub').classList.toggle('hidden', n === 0);
  $('#badgeSupp').textContent = n;
  $('#linkSupp').classList.toggle('hidden', n === 0);
  $('#suppToggleWrap').classList.toggle('hidden', n === 0);
  $('#suppEmpty').classList.toggle('hidden', n > 0);
  $('#suppMeta').textContent = n ? `共 ${n} 条 · 按章节顺序排列` : '';
  $('#suppList').innerHTML = supp.items
    .map(
      (it) => `<div class="supp-item">
        <h4>${esc(it.title || '补充')}<span class="where">第 ${it.section} 节</span></h4>
        <div class="short">${it.shortHtml || esc(it.short || '')}</div>
        ${it.moreHtml || it.more ? `<div class="more">${it.moreHtml || mdSafe(it.more)}</div>` : ''}
        ${it.anchor ? `<div class="anchor">原文片段：${esc(it.anchor)}</div>` : ''}
      </div>`,
    )
    .join('');
  renderMath($('#suppList'));
}

async function runSupplements(force = false) {
  if (!state.current || supp.busy) return;
  if (!force && supp.items.length) return;
  supp.busy = true;
  const btn = $('#btnSupp');
  const old = btn.textContent;
  btn.disabled = true;
  btn.textContent = '✨ 正在分析课程…';
  $('#suppHint').textContent = 'AI 正在通读全部章节，找出课程里没讲但很关键的知识点（约 10–30 秒）…';
  try {
    const r = await api.post(`/api/projects/${state.current.id}/supplements`, {});
    supp.items = r.items || [];
    renderSupplements();
    $('#suppHint').textContent = supp.items.length
      ? `已补充 ${supp.items.length} 条，看右侧空白处的批注；想看详细解释点「在一页里看全部」。`
      : 'AI 认为这份笔记已经比较完整，没有需要额外补充的关键点。';
    if (supp.items.length) {
      drawMarginNotes();
      toast(`已补充 ${supp.items.length} 条`, 'ok');
    }
  } catch (e) {
    $('#suppHint').textContent = '失败：' + e.message;
  } finally {
    supp.busy = false;
    btn.disabled = false;
    btn.textContent = old === '✨ 正在分析课程…' ? '✨ AI 补充' : old;
  }
}

/** 把旁注画进成稿预览（iframe 内同源，可以直接操作它的 DOM）。 */
function drawMarginNotes() {
  try {
    return drawMarginNotesInner();
  } catch (e) {
    $('#suppHint').textContent = '批注绘制失败：' + e.message;
    return 0;
  }
}

/** 当前该画到哪个 iframe 里：全屏时画全屏的那个。 */
function activePreviewFrame() {
  const fs = $('#fsFrame');
  if (fs && !$('#fsOverlay').classList.contains('hidden')) return fs;
  return $('#previewFrame');
}

function drawMarginNotesInner() {
  const frame = activePreviewFrame();
  if (!frame || frame.classList.contains('hidden') || !supp.items.length) return 0;
  let doc;
  try {
    doc = frame.contentDocument;
  } catch {
    return 0;
  }
  if (!doc || !doc.body) return 0;
  const win = frame.contentWindow;
  const old = doc.getElementById('aiSuppLayer');
  if (old) old.remove();

  const layer = doc.createElement('div');
  layer.id = 'aiSuppLayer';
  layer.innerHTML = `
    <style>
      #aiSuppLayer { position: absolute; top: 0; left: 0; width: 0; height: 0; z-index: 60; }
      #aiSuppLayer .note {
        position: absolute; width: 238px; padding: 0 10px 0 12px; box-sizing: border-box;
        /* 和正文同一张纸：只加一点点底色和一个显眼的色条，不铺成独立便签 */
        background: color-mix(in srgb, var(--supp-color, #b45309) 7%, transparent);
        border: none; border-left: 3px solid var(--supp-color, #b45309); border-radius: 4px;
        transform: none; pointer-events: auto;
        /* 行高跟着正文的格子走，批注文字同样落在横线上 */
        line-height: var(--rule-h, 24px);
        font-size: var(--supp-size, 14.5px);
      }
      #aiSuppLayer .note.dark { background: color-mix(in srgb, var(--supp-color, #b45309) 18%, transparent); }
      #aiSuppLayer .note h5 {
        font-family: var(--supp-font, var(--doc-font, cursive));
        font-size: calc(var(--supp-size, 14.5px) * 0.95);
        font-weight: 400; margin: 0; color: var(--supp-color, #b45309); letter-spacing: .4px;
        line-height: var(--rule-h, 24px);
      }
      #aiSuppLayer .note .t {
        font-family: var(--supp-font, var(--doc-font, cursive));
        font-size: var(--supp-size, 14.5px);
        line-height: var(--rule-h, 24px); color: var(--supp-color, #b45309);
      }
      #aiSuppLayer .note .t .katex { font-size: 1.05em; color: inherit; }
      /* AI 审校发现的根本错误：红色批注。红标本身烧在成稿 HTML 里，关掉批注也看得见 */
      #aiSuppLayer .note.audit {
        background: color-mix(in srgb, #d21f1f 10%, transparent);
        border-left-color: #d21f1f;
      }
      #aiSuppLayer .note.audit h5 { color: #d21f1f; }
      #aiSuppLayer .note.audit .t { color: #9c1616; }
      /* 点红色感叹号后就地弹出的小卡片：说明这里错在哪 */
      #errCard {
        position: absolute; z-index: 70; width: 330px; box-sizing: border-box;
        padding: 10px 12px; border-radius: 8px; font-size: 13px; line-height: 1.75;
        background: #fff; color: #23201a; border: 1px solid #e6b3b3;
        border-left: 4px solid #d21f1f; box-shadow: 0 12px 30px -12px rgba(120, 20, 20, .45);
        font-family: system-ui, "Microsoft YaHei", sans-serif; text-align: left;
      }
      #errCard .ec-head { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; }
      #errCard .ec-head b { color: #d21f1f; font-size: 13.5px; flex: 1; }
      #errCard .ec-close {
        border: none; background: transparent; color: #98a2b3; cursor: pointer;
        font-size: 15px; line-height: 1; padding: 2px 4px;
      }
      #errCard .ec-close:hover { color: #d21f1f; }
      #errCard .ec-quote {
        color: #7a2020; background: rgba(210, 31, 31, .07); border-radius: 4px;
        padding: 4px 7px; margin: 4px 0 6px; font-size: 12.5px;
      }
      #errCard .ec-body { color: #3a3a3a; font-size: 12.8px; }
      #errCard .ec-foot { margin-top: 8px; font-size: 11.5px; color: #98a2b3; }
      .err-flag { cursor: pointer; }
      .err-flag.pulse { animation: errPulse 1.1s ease-out 2; }
      @keyframes errPulse {
        0% { box-shadow: 0 0 0 0 rgba(210,31,31,.7); }
        100% { box-shadow: 0 0 0 14px rgba(210,31,31,0); }
      }
      #aiSuppLayer .note a {
        display: inline-block; margin-top: 4px; font-size: 11.5px; color: var(--supp-color, #b45309);
        text-decoration: none; border-bottom: 1px dashed currentColor; cursor: pointer; opacity: .85;
      }
      #aiSuppLayer .note a:hover { opacity: 1; }
      #aiSuppLayer svg { position: absolute; top: 0; left: 0; overflow: visible; pointer-events: none; }
      body.ai-supp-on { padding-right: 288px; }
    </style>`;
  doc.body.appendChild(layer);
  doc.body.classList.toggle('ai-supp-on', supp.on);
  if (!supp.on) return 0;
  const handStack = getComputedStyle(document.documentElement).getPropertyValue('--hand').trim();

  const scrollW = Math.max(doc.documentElement.scrollWidth, doc.body.scrollWidth);
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('width', scrollW);
  svg.setAttribute('height', 100);
  svg.innerHTML = `<defs><marker id="aiArrowHead" markerWidth="9" markerHeight="9" refX="7" refY="3" orient="auto">
      <path d="M0,0 L7,3 L0,6 z" fill="#d97706"/></marker></defs>`;
  layer.appendChild(svg);

  const isDark = document.documentElement.dataset.theme === 'dark';
  const accent = getComputedStyle(document.documentElement).getPropertyValue('--supp-color').trim() || '#b45309';
  // 正文的格子高度：批注的落点也对齐到格子，看起来就像写在同一条横线上
  const ruleH = parseFloat(getComputedStyle(doc.documentElement).getPropertyValue('--rule-h')) || 0;
  const snapTop = (y) => (ruleH > 4 ? Math.max(0, Math.floor(y / ruleH) * ruleH + 2) : y);
  // 批注统一排在正文栏右边的留白里（不能跟着句子走，否则会压住正文）
  const pageEl = doc.querySelector('.page') || doc.body;
  const pageRect = pageEl.getBoundingClientRect();
  const pagePadRight = parseFloat(getComputedStyle(pageEl).paddingRight) || 0;
  const contentRight = pageRect.right - pagePadRight;
  const noteLeft = contentRight + 26;
  const noteW = 240;
  let made = 0;
  let madeAudit = 0;
  const placed = []; // 已经放下的批注，用来避免互相压住
  // 两种批注一起排：琥珀色是 AI 补充，红色是 AI 审校发现的根本错误
  const queue = [
    ...supp.items.map((it) => ({ kind: 'supp', it })),
    ...(audit.items || []).map((it) => ({ kind: 'audit', it })),
  ];
  for (const { kind, it } of queue) {
    const isAudit = kind === 'audit';
    // 审校项的正文已经被换成「改对后的句子」，所以按 fixed 定位（原句已经不在成稿里了）
    const locateText = isAudit ? it.fixed || it.anchor : it.anchor;
    const target = isAudit ? findElementByText(doc, locateText) : findAnchorElement(doc, it);
    if (!target) continue;
    const key = suppKey(locateText);
    const hit = anchorRange(doc, target, key);
    const anchorRect = hit ? hit.rect : target.getBoundingClientRect();
    let top = snapTop(anchorRect.top + win.scrollY + Math.min(10, Math.max(0, anchorRect.height / 2 - 8)));
    const left = noteLeft + win.scrollX;
    const color = isAudit ? '#d21f1f' : accent;

    const note = doc.createElement('div');
    note.className = 'note' + (isDark ? ' dark' : '') + (isAudit ? ' audit' : '');
    note.style.left = left + 'px';
    note.style.top = top + 'px';
    note.style.width = noteW + 'px';
    note.style.setProperty('--hand', handStack);
    note.style.setProperty('--supp-font', getComputedStyle(document.documentElement).getPropertyValue('--supp-font').trim());
    note.style.setProperty('--supp-size', getComputedStyle(document.documentElement).getPropertyValue('--supp-size').trim());
    note.style.setProperty('--supp-color', color);
    if (isAudit) {
      // 批注第一句必须是「与视频几分几秒不符合」，后面再解释
      const head = it.videoTime ? `与视频 ${it.videoTime} 不符` : '此处与视频不符';
      note.innerHTML =
        `<h5><span class="err-flag">!</span> ${esc(head)}</h5>` +
        `<div class="t">${it.detailHtml || esc((it.detail || '').slice(0, 220))}</div>` +
        (it.videoQuote ? `<div class="t" style="opacity:.75;font-size:.92em;margin-top:4px">老师原话：「${esc(it.videoQuote.slice(0, 90))}」</div>` : '');
    } else {
      note.innerHTML = `<h5>${esc(it.title || '补充')}</h5><div class="t">${it.shortHtml || esc(it.short || '')}</div>
      <a data-supp="${made}">了解更多 →</a>`;
      note.querySelector('a').onclick = (ev) => {
        ev.preventDefault();
        // 全屏里就地弹讲解面板（切标签页会被全屏盖住，用户会以为「点了没反应」）
        if (!$('#fsOverlay').classList.contains('hidden')) {
          showFsDetail(it);
          return;
        }
        activateTab('supp');
        const card = $$('#suppList .supp-item')[supp.items.indexOf(it)];
        if (card) {
          card.scrollIntoView({ behavior: 'smooth', block: 'center' });
          card.classList.add('flash');
          setTimeout(() => card.classList.remove('flash'), 2200);
        }
      };
    }
    layer.appendChild(note); // 先放进去才能量到真实高度

    // 用实际高度往下挪，直到不和已放置的批注重叠
    let h = note.offsetHeight || 96;
    for (let guard = 0; guard < 30; guard++) {
      const clash = placed.find((p) => Math.abs(p.left - left) < 260 && top < p.top + p.h + 8 && top + h > p.top);
      if (!clash) break;
      top = snapTop(clash.top + clash.h + 8);
      note.style.top = top + 'px';
      h = note.offsetHeight || h;
    }
    placed.push({ left, top, h });

    // 小曲线虚线：从批注左边缘连到「那一句话」的右上角外侧，
    // 终点用**最后一行**的坐标（多行锚点时用整段并集会和下划线错开），
    // 并抬到这一行的上沿，让线走在行间空隙里，不和正文重叠
    // 只信「够宽」的 rect：文本节点被公式/换行切开时，按偏移映射可能落到别处，
    // getClientRects() 会返回一堆 14px 宽（一个字）的碎片，那些会把下划线和箭头
    // 带到十万八千里外。宽 rect 才是真正选中的那段话。
    const good = hit ? hit.rects.filter((r) => r.width > 24) : [];
    const firstRect = good[0] || null;
    const marks = good;
    const fromX = left - 8;
    const fromY = top + 12;
    // 有可信 rect 就指到那句话；没有就退回段落右边缘（至少不会指错地方）
    // 终点再抬高一些：离文字太近会显得挤，也不好认
    const LINE_GAP = 8;
    const toX = (firstRect ? firstRect.right : anchorRect.right) + win.scrollX + 10;
    const toY = (firstRect ? firstRect.top : anchorRect.top) + win.scrollY - LINE_GAP;
    const p = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', curvePath(fromX, fromY, toX, toY, contentRight + win.scrollX + 14));
    p.setAttribute('fill', 'none');
    p.setAttribute('stroke', color);
    p.setAttribute('stroke-width', '1.4');
    p.setAttribute('stroke-dasharray', '6 4');
    p.setAttribute('stroke-linecap', 'round');
    p.setAttribute('marker-end', 'url(#aiArrowHead)');
    p.setAttribute('opacity', '.9');
    svg.appendChild(p);
    // 句子下面画下划线，一眼看出箭头指的是哪一句。
    // 注意：y 要落在这一行**行框内部** —— mr.bottom 是行框底边，画在那里会压到下一行文字。
    for (const mr of marks.length ? marks : []) {
      const line = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
      // 行框高度通常比字号大（行距），往下沉 24% 正好贴在字的底线下方
      const y = mr.bottom + win.scrollY - Math.max(2.5, mr.height * 0.24);
      line.setAttribute('d', `M ${mr.left + win.scrollX} ${y} L ${mr.right + win.scrollX} ${y}`);
      line.setAttribute('stroke', color);
      line.setAttribute('stroke-width', '1.5');
      line.setAttribute('stroke-dasharray', '4 2');
      line.setAttribute('opacity', '.75');
      line.setAttribute('fill', 'none');
      svg.appendChild(line);
    }
    made++;
    if (isAudit) madeAudit++;
  }
  svg.setAttribute('height', Math.max(doc.body.scrollHeight, 100));
  const auditMsg = madeAudit ? `；另有 ${madeAudit} 处红色❗是 AI 审校发现的根本错误` : '';
  $('#suppHint').textContent = made
    ? `已在右侧空白处标出 ${made} 处批注（虚线箭头指向对应句子，想看详细解释点「了解更多」）${auditMsg}`
    : `生成了 ${supp.items.length} 条补充，但没能在成稿里找到对应段落，请到「补充讲解」页查看`;
  return made;
}

/**
 * 连线：从批注出发，**先走到正文栏右边的留白里**，沿着留白上下走，
 * 最后只在目标那一行切进去。
 * 全部用直线段 + 圆角转折：之前用曲线时，高度差小的情形会画出一条微微弯的线，
 * 看起来「不直」，所以这里一律走折线。
 */
function curvePath(x0, y0, x1, y1, marginX) {
  const mx = Number.isFinite(marginX) ? marginX : Math.min(x0 - 12, Math.max(x1 + 40, x0 - 120));
  const r = 9;
  const dy = y1 - y0;
  if (Math.abs(dy) < r * 2) {
    // 几乎同一高度：一条水平直线（不做任何弯曲，保证「直」）
    return `M ${x0} ${y0} L ${x1} ${y1}`;
  }
  const down = dy > 0 ? 1 : -1;
  return [
    `M ${x0} ${y0}`,
    `L ${mx + r} ${y0}`,
    `Q ${mx} ${y0} ${mx} ${y0 + down * r}`,
    `L ${mx} ${y1 - down * r}`,
    `Q ${mx} ${y1} ${mx - r} ${y1}`,
    `L ${x1} ${y1}`,
  ].join(' ');
}

/** 正文里的红标（排除附录卡片标题里的那个，以及我们自己弹的说明卡片里的）。 */
function auditFlagsIn(doc) {
  if (!doc) return [];
  return [...doc.querySelectorAll('.err-flag')].filter(
    (el) => !el.closest('.appendix') && !el.closest('#errCard'),
  );
}

/**
 * 给成稿里的红色感叹号挂上点击：点一下就地在旁边弹出「这里错在哪」的小卡片。
 * 关掉 AI 批注时红标还在（它烧在 HTML 里），所以这条通道必须独立于批注层。
 */
function hookAuditFlags(doc) {
  const flags = [...doc.querySelectorAll('.err-flag')];
  flags.forEach((el) => {
    // 服务端在 title 里写了问题标题，用它认领属于哪一条；认领完就把 title 换掉
    const title = el.getAttribute('title') || '';
    const idx = (audit.items || []).findIndex((a) => a.title === title);
    el.dataset.auditIdx = String(idx >= 0 ? idx : 0);
    el.style.cursor = 'pointer';
    el.title = '点一下看这里的问题';
    el.onclick = (ev) => {
      ev.preventDefault();
      ev.stopPropagation();
      showErrCard(doc, el);
    };
  });
  return flags.length;
}

/** 在红标旁边弹出说明卡片。 */
function showErrCard(doc, el) {
  const idx = Number(el.dataset.auditIdx || 0);
  const item = (audit.items || [])[idx] || null;
  let card = doc.getElementById('errCard');
  if (!card) {
    card = doc.createElement('div');
    card.id = 'errCard';
    doc.body.appendChild(card);
  }
  card.innerHTML = `
    <div class="ec-head">
      <span class="err-flag">!</span>
      <b>${esc(item?.videoTime ? `与视频 ${item.videoTime} 不符` : '此处与视频不符')}</b>
      <button class="ec-close" title="关闭">✕</button>
    </div>
    <div class="ec-body">${item?.detailHtml || esc(item?.detail || '这一处已由 AI 审校按视频更正。')}</div>
    ${item?.videoQuote ? `<div class="ec-quote">老师原话：「${esc(item.videoQuote)}」</div>` : ''}
    <div class="ec-foot">正文已经改成正确写法了 · 附录里记着这条的出处</div>`;
  card.querySelector('.ec-close').onclick = () => card.remove();

  // 放在红标右边；右边放不下就放左边；上下夹在页面内
  const r = el.getBoundingClientRect();
  const win = doc.defaultView;
  const cardW = 330;
  const pageW = doc.documentElement.clientWidth;
  let left = r.right + win.scrollX + 12;
  if (left + cardW > win.scrollX + pageW - 12) left = Math.max(win.scrollX + 8, r.left + win.scrollX - cardW - 12);
  card.style.left = left + 'px';
  card.style.top = Math.max(win.scrollY + 8, r.top + win.scrollY - 6) + 'px';
  card.style.width = cardW + 'px';
}

/** 定位到第 n 处红标：滚动过去 + 闪一下 + 弹说明。 */
function gotoAuditFlag(n = 0) {
  const frame = activePreviewFrame();
  let doc;
  try {
    doc = frame?.contentDocument;
  } catch {
    doc = null;
  }
  const flags = auditFlagsIn(doc);
  const total = audit.items.length || flags.length;
  if (!flags.length) {
    $('#suppHint').textContent = `没找到红标（预览 ${doc ? '已加载' : '还没加载'}）—— 如果成稿是旧版本，点一次「重新排版」重新生成`;
    return false;
  }
  const i = ((n % total) + total) % total;
  // 优先按问题序号找，找不到再按顺序取
  const el = flags.find((f) => Number(f.dataset.auditIdx) === i) || flags[i];
  if (!el) return false;
  // 瞬时定位 + 兜底直接设滚动位置（有些环境下 scrollIntoView 不会真的滚过去）
  el.scrollIntoView({ block: 'center' });
  try {
    const win = doc.defaultView;
    const y = el.getBoundingClientRect().top + win.scrollY - win.innerHeight / 2;
    win.scrollTo(0, Math.max(0, y));
  } catch {}
  setTimeout(() => {
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
    showErrCard(doc, el);
  }, 260);
  $('#suppHint').textContent = `已定位到第 ${i + 1}/${total} 处审校问题，红色说明就在感叹号旁边（再点一次红字看下一处）`;
  audit.cursor = i + 1;
  renderAuditBadge();
  return true;
}

/** 按「去公式后的纯文本」在成稿里找包含某段话的区块（AI 审校的红标用它定位）。 */
function findElementByText(doc, text) {
  const key = suppKey(text);
  if (!key || key.length < 4) return null;
  for (const el of $$('p, li, td, h3, h4, .callout, .tl-body, .kv-row', doc)) {
    if (suppPlain(el).includes(key)) return el;
  }
  return null;
}

/**
 * 在元素里精确定位 anchor 那段文字（用 Range 拿到那一句的坐标）。
 * 直接拿段落的 rect 是不行的：块级元素的右边缘是整栏的右边缘，
 * 离那句话很远，箭头就成了短短一小截。
 */
function anchorRange(doc, scopeEl, key) {
  if (!key || key.length < 2 || !scopeEl) return null;
  const walker = doc.createTreeWalker(scopeEl, NodeFilter.SHOW_TEXT);
  const nodes = [];
  let n;
  while ((n = walker.nextNode())) {
    if (n.parentElement && n.parentElement.closest('.katex')) continue; // 跳过公式内部文本
    if (n.nodeValue) nodes.push(n);
  }
  const map = [];
  let compact = '';
  for (const node of nodes) {
    const v = node.nodeValue;
    for (let i = 0; i < v.length; i++) {
      if (/\s/.test(v[i])) continue;
      map.push({ node, offset: i });
      compact += v[i];
    }
  }
  const at = compact.indexOf(key);
  if (at < 0) return null;
  const a = map[at];
  const b = map[Math.min(map.length - 1, at + key.length - 1)];
  try {
    const range = doc.createRange();
    range.setStart(a.node, a.offset);
    range.setEnd(b.node, b.offset + 1);
    // 关键校验：真正抽取出来的文字必须**以锚点开头**，而且不能长得离谱。
    // 文本节点被公式、换行切开时，按「去空白偏移」映射可能落到别处，
    // 于是 getClientRects() 会返回跨越好几行的一堆 rect（实测取到过 8 个，
    // 每个只有 14px 宽），下划线和箭头就会一个指这儿一个指那儿。
    const got = String(range.toString()).replace(/\s+/g, '');
    if (!got.startsWith(key.slice(0, 4))) return null;
    if (got.length > Math.max(key.length * 2 + 12, 28)) return null;
    const rects = [...range.getClientRects()].filter((r) => r.width > 1 && r.height > 1);
    const rect = range.getBoundingClientRect();
    return rects.length ? { rect, rects } : null;
  } catch {
    return null;
  }
}

/**
 * 在元素里找到 anchor 所在的段落元素。
 * 注意：成稿里的公式已经被 KaTeX 渲染成 DOM，$f(x)$ 在页面上不是这几个字符了，
 * 所以两边都去掉公式，只拿「普通文字」比对。
 */
function suppPlain(el) {
  const clone = el.cloneNode(true);
  clone.querySelectorAll('.katex, .katex-display, math, annotation').forEach((n) => n.remove());
  return clone.textContent.replace(/\s+/g, '');
}
function suppKey(anchor) {
  return String(anchor || '')
    .replace(/\$\$[^$]*\$\$|\$[^$]*\$/g, '')
    .replace(/\\[a-zA-Z]+/g, '')
    .replace(/\s+/g, '');
}

function findAnchorElement(doc, item) {
  // 只认正文的 <section class="section">——目录、封面、附录也是 <section>，不能算进来
  const secs = [...doc.querySelectorAll('section.section')];
  let scope = secs[item.section - 1];
  // 优先按章节标题定位（笔记重新生成后节号可能变，标题更稳）
  if (item.sectionTitle) {
    const t = String(item.sectionTitle).replace(/\s+/g, '');
    const byTitle = secs.find((s) => (s.querySelector('h2')?.textContent || '').replace(/\s+/g, '').includes(t));
    if (byTitle) scope = byTitle;
  }
  if (!scope) scope = doc.body;
  const cands = [...scope.querySelectorAll('p, li, h3, h4, td, blockquote')].filter((el) => el.textContent.trim().length > 8);

  const key = suppKey(item.anchor);
  if (key.length >= 3) {
    let best = null;
    for (const el of cands) {
      if (suppPlain(el).includes(key)) {
        if (!best || el.textContent.length < best.textContent.length) best = el; // 取最小的那个
      }
    }
    if (best) return best;
  }
  // 锚点几乎全是公式时的兜底：拿原始 anchor（去掉 $）直接比对
  const raw = String(item.anchor || '').replace(/\$/g, '').replace(/\s+/g, '');
  if (raw.length >= 4) {
    for (const el of cands) {
      if (el.textContent.replace(/\s+/g, '').includes(raw)) return el;
    }
  }
  // 再兜底：该节第一个有内容的段落
  return cands.find((el) => el.tagName === 'P' && el.textContent.trim().length > 20) || cands[0] || null;
}

async function aiSend() {
  if (ai.busy) return;
  const input = $('#aiInput');
  const question = input.value.trim();
  if (!question && !ai.chips.length) { toast('先选一段笔记，或输入你的问题', 'warn'); return; }
  const chips = [...ai.chips];
  const sel = chips.filter((c) => c.type === 'text');
  const imgs = chips.filter((c) => c.type === 'image');
  const selection = sel.map((c) => c.content).join('\n---\n');
  const section = sel.find((c) => c.section)?.section || null;

  aiPushMsg('user', mdSafe(question || '（针对所选内容提问）'), {
    quote: selection,
    images: imgs.map((c) => c.url),
    who: '我',
  });
  input.value = '';
  ai.chips = [];
  renderChips();

  ai.busy = true;
  const btn = $('#btnAiSend');
  btn.disabled = true;
  const pending = aiPushMsg('bot', '<span class="tiny">思考中…（带图片时用本地视觉模型，通常 5–20 秒）</span>', {
    who: imgs.length ? '视觉模型' : '文本模型',
  });
  try {
    const r = await api.post(`/api/projects/${state.current.id}/chat`, {
      question,
      selection,
      section,
      images: imgs.map((c) => c.file),
    });
    pending.querySelector('.ai-body').innerHTML = mdSafe(r.answer);
    renderMath(pending);
    pending.querySelector('.who').textContent = r.engine || 'AI';
    $('#aiEngine').textContent = r.engine || '';
  } catch (e) {
    pending.classList.add('err');
    pending.querySelector('.ai-body').innerHTML = '回答失败：' + esc(e.message);
  } finally {
    ai.busy = false;
    btn.disabled = false;
    $('#aiThread').scrollTop = $('#aiThread').scrollHeight;
  }
}

/** 从一段选区里取出正文 + 所属章节，作为提问的背景 */
function contextFromSelection(sel, doc) {
  if (!sel || sel.rangeCount === 0) return null;
  const text = sel.toString().trim();
  if (!text) return null;
  const node = sel.getRangeAt(0).commonAncestorContainer;
  const el = node.nodeType === 1 ? node : node.parentElement;
  if (!el) return null;
  // 笔记章节页（我们自己的 DOM）
  const card = el.closest('.note-card');
  if (card) {
    const title = card.querySelector('h3')?.textContent?.replace(/^\d+\s*/, '').trim() || '';
    const body = card.querySelector('.note-body')?.innerText || '';
    return { text, host: el, section: title ? { title, text: body.slice(0, 3000) } : null };
  }
  // 成稿预览（iframe 里的 notes.html）
  const sectionEl = el.closest('.section');
  if (sectionEl) {
    const title = sectionEl.querySelector('h2')?.innerText?.replace(/\s+/g, ' ').trim() || '';
    return { text, host: el, section: title ? { title, text: (sectionEl.innerText || '').slice(0, 3000) } : null };
  }
  // 板书卡片
  if (el.closest('.board-card')) return { text, host: el, section: null };
  // 补充讲解页 / 全屏讲解面板：把这条补充的上下文带上，问起来更准
  const supp = el.closest('.supp-item, .fs-detail-body');
  if (supp) {
    const title =
      supp.querySelector('h4')?.textContent?.replace(/第\s*\d+\s*节[\s\S]*$/, '').trim() ||
      $('#fsDetailTitle')?.textContent?.trim() ||
      '';
    return { text, host: el, section: title ? { title, text: (supp.innerText || '').slice(0, 3000) } : null };
  }
  // AI 面板里的回答：可以接着追问
  if (el.closest('.ai-msg')) return { text, host: el, section: { title: 'AI 对话', text: (el.closest('#aiThread')?.innerText || '').slice(0, 3000) } };
  // 成稿里的其它位置：本讲概览、学习目标、目录、附录、板书时间线……
  // 这些不在 .section 里，但只要在成稿页面上就应该能问，所以兜底到这里
  const page = el.closest('.page') || (doc && doc !== document ? doc.body : null);
  if (page) {
    const sec = el.closest('.section');
    const title =
      sec?.querySelector('h2')?.innerText?.replace(/\s+/g, ' ').trim() ||
      doc.querySelector('.cover h1')?.innerText?.trim() ||
      '成稿';
    return { text, host: el, section: { title, text: (sec || page).innerText.slice(0, 3000) } };
  }
  return null;
}

/** 划选文字后浮出「问 AI」按钮 */
function setupSelectionAsk() {
  const btn = document.createElement('button');
  btn.className = 'ask-float hidden';
  btn.textContent = '🤖 问 AI';
  document.body.appendChild(btn);
  let current = null;
  const hide = () => { btn.classList.add('hidden'); current = null; };

  document.addEventListener('mouseup', (e) => {
    if (e.target === btn) return;
    setTimeout(() => {
      const info = contextFromSelection(window.getSelection(), document);
      if (!info) return hide();
      current = info;
      const rect = window.getSelection().getRangeAt(0).getBoundingClientRect();
      btn.style.left = `${Math.max(8, Math.min(window.innerWidth - 110, rect.left + rect.width / 2 - 45)) + window.scrollX}px`;
      btn.style.top = `${rect.top + window.scrollY - 38}px`;
      btn.classList.remove('hidden');
    }, 0);
  });
  document.addEventListener('mousedown', (e) => { if (e.target !== btn) hide(); });
  document.addEventListener('scroll', hide, true);
  btn.addEventListener('mousedown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (current) aiAddText(current.text, current.section);
    hide();
  });
}

/** 右键菜单：选中文字后右键 → 询问 AI（不用先复制） */
function setupContextMenu() {
  const menu = document.createElement('div');
  menu.className = 'ctx-menu hidden';
  document.body.appendChild(menu);

  const close = () => menu.classList.add('hidden');

  const openMenu = (x, y, info, doc) => {
    menu.innerHTML = `
      <button data-act="ask">🤖 询问 AI<span class="k">放进输入框</span></button>
      <button data-act="explain">💡 直接解释这段</button>
      <div class="sep"></div>
      <button data-act="copy">📋 复制<span class="k">Ctrl+C</span></button>`;
    menu.classList.remove('hidden');
    const w = menu.offsetWidth;
    const h = menu.offsetHeight;
    menu.style.left = `${Math.min(x, window.innerWidth - w - 8) + window.scrollX}px`;
    menu.style.top = `${Math.min(y, window.innerHeight - h - 8) + window.scrollY}px`;
    menu.querySelectorAll('button').forEach((b) => {
      b.onclick = async () => {
        close();
        if (b.dataset.act === 'copy') {
          try { await navigator.clipboard.writeText(info.text); toast('已复制选中内容', 'ok'); } catch { toast('复制失败', 'err'); }
          return;
        }
        aiAddText(info.text, info.section);
        if (b.dataset.act === 'explain') {
          $('#aiInput').value = '请解释这段内容：它在讲什么？关键概念是什么？';
          aiSend();
        }
      };
    });
  };

  document.addEventListener('contextmenu', (e) => {
    const info = contextFromSelection(window.getSelection(), document);
    if (!info || !info.host || !info.host.contains(e.target)) return; // 没选中就保留系统菜单
    e.preventDefault();
    openMenu(e.clientX, e.clientY, info, document);
  });
  document.addEventListener('click', close);
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  window.addEventListener('blur', close);
  // 便于截图核对菜单样式（?ctxdemo=1 时在页面中间弹一次）
  window.__ctxDemo = () => openMenu(window.innerWidth / 2 - 90, 320, { text: '示例：选中的笔记文字会被放进输入框', section: null }, document);

  // 成稿预览 / 全屏预览的 iframe 是同源的，也把右键接上
  const hookFrame = (frame) => {
    if (!frame) return;
    frame.addEventListener('load', () => {
      try {
        const d = frame.contentDocument;
        if (!d) return;
        d.addEventListener('contextmenu', (e) => {
          const info = contextFromSelection(frame.contentWindow.getSelection(), d);
          if (!info || !info.host || !info.host.contains(e.target)) return;
          e.preventDefault();
          const r = frame.getBoundingClientRect();
          openMenu(r.left + e.clientX, r.top + e.clientY, info, d);
        });
        d.addEventListener('click', close);
        // 点到课程链接（成稿封面上的「来源」）：不跳走，而是直接进视频对照模式，
        // 视频在上面、笔记在下面，随时能退出，不用来回切标签页。
        d.addEventListener('click', (e) => {
          const a = e.target && e.target.closest ? e.target.closest('a[href]') : null;
          if (!a) return;
          const href = a.getAttribute('href') || '';
          if (!/^https?:/i.test(href)) return;
          if (!embedUrlOf(href)) return; // 不认识的外链按原样打开
          e.preventDefault();
          e.stopPropagation();
          toggleVideoMode(true);
        });
      } catch {}
    });
  };
  hookFrame($('#previewFrame'));
  hookFrame($('#fsFrame'));
}

/** 给笔记/板书里的图片挂上「问 AI」 */
function attachImageAsk(root) {
  $$('img[data-full]', root).forEach((img) => {
    if (img.dataset.askBound) return;
    img.dataset.askBound = '1';
    const wrap = document.createElement('span');
    wrap.className = 'img-wrap';
    img.parentNode.insertBefore(wrap, img);
    wrap.appendChild(img);
    const b = document.createElement('button');
    b.className = 'img-ask';
    b.textContent = '🤖 问 AI';
    b.title = '把这张图发给 AI 提问';
    b.onclick = (ev) => {
      ev.stopPropagation();
      const file = String(img.dataset.full || img.src || '').split('/').pop();
      aiAddImage(file, img.dataset.full || img.src);
    };
    wrap.appendChild(b);
  });
}

function showLightbox(src) {
  const d = document.createElement('div');
  d.className = 'lightbox';
  d.innerHTML = `<img src="${src}"><button class="lb-ask">🤖 拿这张问 AI</button>`;
  d.onclick = (e) => { if (e.target === d) d.remove(); };
  d.querySelector('.lb-ask').onclick = (e) => {
    e.stopPropagation();
    aiAddImage(String(src).split('/').pop(), src);
    d.remove();
  };
  document.body.appendChild(d);
}

/* ─────────────── 章节 ─────────────── */
/** 笔记正文用「和 PDF 完全相同」的服务端渲染结果，保证界面与成稿一致。 */
async function renderNotes() {
  const p = state.current;
  if (!p) return;
  try {
    const data = await api.get(`/api/projects/${p.id}/sections`);
    state.notesDoc = data;
    const list = $('#noteList');
    const sections = (data && data.sections) || [];
    $('#badgeNotes').textContent = sections.length;
    if (!sections.length) {
      $('#notesEmpty').classList.remove('hidden');
      list.innerHTML = '';
      return;
    }
    $('#notesEmpty').classList.add('hidden');
    const head = [];
    if (data.overview) head.push(`<div class="note-card"><h3>本讲概览</h3><div class="note-body">${data.overview}</div></div>`);
    if (data.objectives?.length) head.push(`<div class="note-card"><h3>学习目标</h3><div class="note-body"><ul>${data.objectives.map((o) => `<li>${o}</li>`).join('')}</ul></div></div>`);
    const body = sections.map((s) => `
      <div class="note-card">
        <h3><span class="n">${String((s.index ?? 0) + 1).padStart(2, '0')}</span><span class="note-title">${s.titleHtml || esc(s.titleText || s.title)}</span></h3>
        <div class="tiny" style="margin-top:2px">${fmtTime(s.start)} – ${fmtTime(s.end)}</div>
        <div class="note-body">${s.html}</div>
        ${(s.images || []).length ? `<div class="note-figs">${s.images.map((u) => `<img src="${u}" loading="lazy" data-full="${u}">`).join('')}</div>` : ''}
      </div>`).join('');
    const tail = [];
    if (data.formulas) tail.push(`<div class="note-card"><h3>关键公式与定理</h3><div class="note-body">${data.formulas}</div></div>`);
    if (data.glossary) tail.push(`<div class="note-card"><h3>术语表</h3><div class="note-body">${data.glossary}</div></div>`);
    if (data.quiz) tail.push(`<div class="note-card"><h3>复习自测</h3><div class="note-body">${data.quiz}</div></div>`);
    // 板书全时间线（原先在 PDF 附录里，现在只在界面看）
    const board = data.board || [];
    if (board.length) {
      const groups = new Map();
      for (const b of board) {
        const arr = groups.get(b.generation) || [];
        arr.push(b);
        groups.set(b.generation, arr);
      }
      let html = `<div class="note-card"><h3>附录 · 板书全时间线 <span class="tiny" style="font-weight:400">（共 ${groups.size} 块板书）</span></h3>
        <div class="tiny" style="margin:2px 0 8px">按时间顺序列出每一块板书。标记「之后被擦除」的，是程序在老师擦掉它之前抓取保存的完整内容——黑板上已经看不到的，这里还留着。</div><div class="board-timeline">`;
      for (const [gen, items] of [...groups.entries()].sort((a, b) => a[0] - b[0])) {
        const first = items[0];
        const last = items[items.length - 1];
        const erased = items.some((i) => i.erased);
        html += `<div class="bt-group">
          <div class="bt-head"><b>第 ${gen + 1} 块板书</b><span class="tag time">${fmtTime(first.t)} – ${fmtTime(last.t)}</span>
            ${erased ? '<span class="tag erase">之后被擦除，内容已保存</span>' : '<span class="tag keep">课堂末仍保留</span>'}</div>`;
        const shot = items.find((i) => i.image);
        if (shot) html += `<div class="bt-img"><img src="${shot.image}" loading="lazy" data-full="${shot.image}" alt="板书 ${fmtTime(shot.t)}"></div>`;
        for (const it of items) {
          html += `<div class="bt-item"><b>${fmtTime(it.t)}</b>${it.title ? ' · ' + esc(it.title) : ''}<div class="bt-body">${esc(it.text).slice(0, 1500)}</div></div>`;
        }
        html += '</div>';
      }
      html += '</div></div>';
      tail.push(html);
    }
    list.innerHTML = head.join('') + body + tail.join('');
    $$('#noteList img').forEach((im) => {
      if (!im.dataset.full) im.dataset.full = im.src;
      im.onclick = () => showLightbox(im.dataset.full);
    });
    attachImageAsk($('#noteList'));
    renderMath($('#noteList'));
  } catch (e) {
    /* 网络异常时保留已有内容 */
  }
}

/* ─────────────── 预览 ─────────────── */
/* ─────────────── 成稿预览：导出 PDF / 全屏 / 全屏里的 AI ─────────────── */
let aiDockHome = null; // 记住 AI 面板原本的位置，从全屏退出来要放回去

function rememberAiHome() {
  const dock = $('#aiDock');
  if (dock && !aiDockHome) aiDockHome = { parent: dock.parentElement, next: dock.nextSibling };
}

async function exportPdf() {
  const p = state.current;
  if (!p) return;
  const btn = $('#btnExportPdf');
  btn.disabled = true;
  btn.textContent = '正在导出…';
  try {
    const r = await api.post(`/api/projects/${p.id}/export-pdf`, {});
    toast('PDF 已生成：' + r.name, 'ok');
    addLog('📄 PDF 已导出：' + r.name, 'ok');
    if (state.current) state.current.output = { ...(state.current.output || {}), pdf: r.name };
    updatePreviewLinks();
    // 直接开一个新窗口让用户拿到 PDF
    window.open(r.url, '_blank');
  } catch (e) {
    toast('导出失败：' + e.message, 'err');
    btn.textContent = '📄 导出 PDF';
  } finally {
    btn.disabled = false;
    if ($('#btnExportPdf').textContent === '正在导出…') $('#btnExportPdf').textContent = '📄 导出 PDF';
  }
}

function enterFullscreenPreview() {
  const url = $('#previewFrame')?.src;
  if (!url) return;
  fsZoom = 1; // 进全屏先按实际大小显示，需要时点「适应宽度」
  $('#fsFrame').src = url;
  $('#fsOverlay').classList.remove('hidden');
  $('#fsTitle').textContent = state.current?.title || '成稿预览';
  document.body.style.overflow = 'hidden';
  // 全屏里默认收起 AI，留一条窄边
  fsAiShow(false);
  $('#fsFrame').addEventListener(
    'load',
    () => setTimeout(() => {
      const d = $('#fsFrame').contentDocument;
      applyLookToDoc(d);
      applyFsChrome();
      try {
        hookAuditFlags(d);
      } catch {}
      drawMarginNotes();
    }, 250),
    { once: true },
  );
  setTimeout(() => {
    try {
      hookAuditFlags($('#fsFrame').contentDocument);
    } catch {}
    applyFsChrome();
    drawMarginNotes();
  }, 700);
}

function exitFullscreenPreview() {
  $('#fsOverlay').classList.add('hidden');
  $('#fsFrame').src = 'about:blank';
  document.body.style.overflow = '';
  fsAiShow(false);
  hideFsDetail();
}

/** 全屏下点「了解更多」：从右侧滑出这个知识点的详细讲解，不用退出全屏。 */
function showFsDetail(it) {
  if (!it) return;
  $('#fsDetailTitle').textContent = it.title || '补充讲解';
  $('#fsDetailWhere').textContent = `第 ${it.section} 节${it.sectionTitle ? ' · ' + it.sectionTitle : ''}`;
  $('#fsDetailBody').innerHTML = `
    <div class="short">${it.shortHtml || esc(it.short || '')}</div>
    <div class="more">${it.moreHtml || mdSafe(it.more || '')}</div>
    ${it.anchor ? `<div class="anchor">这段批注挂在原文：${esc(it.anchor)}</div>` : ''}`;
  renderMath($('#fsDetailBody'));
  $('#fsDetailBody').scrollTop = 0;
  // 讲解面板和 AI 侧边栏同时开太挤，开讲解就收起 AI
  fsAiShow(false);
  $('#fsDetail').classList.remove('hidden');
}

function hideFsDetail() {
  $('#fsDetail').classList.add('hidden');
}

/** 全屏里把 AI 面板搬进侧边栏 / 搬回原位。 */
function fsAiShow(show) {
  const dock = $('#aiDock');
  const slot = $('#fsAiSlot');
  if (!dock || !slot) return;
  if (show) {
    rememberAiHome();
    slot.appendChild(dock);
    $('#fsAi').classList.remove('hidden');
    $('#fsRail').classList.add('hidden');
    $('#fsAiToggle').classList.add('primary');
    setTimeout(() => $('#aiInput')?.focus(), 60);
  } else {
    if (aiDockHome && dock.parentElement === slot) aiDockHome.parent.insertBefore(dock, aiDockHome.next);
    $('#fsAi').classList.add('hidden');
    const overlayOpen = !$('#fsOverlay').classList.contains('hidden');
    $('#fsRail').classList.toggle('hidden', !overlayOpen);
    $('#fsAiToggle').classList.remove('primary');
  }
}

function updatePreviewLinks() {
  const p = state.current; if (!p) return;
  const done = p.stage === 'done' || p.output?.html;
  $('#previewFrame').classList.toggle('hidden', !done);
  $('#linkHtml').classList.toggle('hidden', !done);
  $('#linkMd').classList.toggle('hidden', !done);
  $('#btnExportPdf').classList.toggle('hidden', !done);
  if (done) {
    $('#previewFrame').src = `/api/projects/${p.id}/html`;
    $('#linkHtml').href = `/api/projects/${p.id}/html`;
    $('#linkMd').href = `/api/projects/${p.id}/file/${encodeURIComponent('notes.md')}?download`;
    $('#previewHint').textContent = '以下为成稿预览。PDF 需要的话点「导出 PDF」。';
    loadSupplements();
  }
  $('#aiSupp').classList.toggle('hidden', !done);
}

/* ─────────────── 日志 ─────────────── */
function addLog(msg, level = '') {
  state.logs.push({ msg, level });
  if (state.logs.length > 600) state.logs.splice(0, state.logs.length - 600);
  const pre = $('#logs');
  const span = document.createElement('div');
  if (level) span.className = 'l-' + level;
  span.textContent = `${new Date().toLocaleTimeString('zh-CN', { hour12: false })}  ${msg}`;
  pre.appendChild(span);
  if ($('#chkAutoScroll').checked) pre.scrollTop = pre.scrollHeight;
}

/* ─────────────── 事件处理 ─────────────── */
function applyEvent(ev, replay = false) {
  switch (ev.type) {
    case 'stage': {
      state.stage = ev.stage;
      state.current.stages = { ...(state.current.stages || {}), [ev.stage]: { status: ev.status } };
      state.current.stage = ev.stage;
      renderStages(); renderProjectHead();
      const label = (state.env?.stages || []).find((s) => s.id === ev.stage)?.label || ev.stage;
      const donePct = ev.status === 'done' ? within(ev.stage, 100) : state.percent;
      setBar(Math.max(state.percent, donePct), `${label}${ev.status === 'running' ? ' 进行中…' : ev.status === 'done' ? ' 完成' : ''}`);
      if (ev.status === 'running' && !replay) addLog(`▶ ${label}`);
      break;
    }
    case 'log': {
      addLog(ev.message, ev.level || '');
      // 错误日志也做去重：批量跑任务时同一句 503 会刷一屏
      if (ev.level === 'error') {
        const msg = String(ev.message || '');
        if (lastToast !== msg || Date.now() - lastToastAt > 8000) {
          toast(msg, 'err');
          lastToast = msg;
          lastToastAt = Date.now();
        }
      }
      break;
    }
  case 'queued':
    // 排队中：明确告诉用户在等什么，避免看起来像卡住
    setBar(0, `排队中（第 ${ev.position} 位，同时最多 ${ev.max} 个任务）`);
    addLog(`⏳ ${ev.message || `已排队（第 ${ev.position} 位）`}`, 'warn');
    break;
    case 'download-progress':
      setBar(within('prepare', ev.percent), `下载视频 ${ev.percent}%  ${ev.size || ''}  ${ev.speed || ''}`);
      break;
    case 'media-info':
      state.current.mediaInfo = ev.info;
      state.current.title = state.current.title || ev.title;
      renderProjectHead();
      addLog(`视频信息：${ev.info.width}×${ev.info.height}，时长 ${ev.durationText}，大小 ${ev.sizeText}`);
      break;
    case 'asr-progress':
      setBar(within('audio', ev.percent), `语音识别 ${ev.percent}%（第 ${ev.chunk}/${ev.total} 段）`);
      break;
    case 'probe-progress':
      setBar(within('visual', ev.percent), `扫描画面 ${ev.percent}%（已抓 ${ev.snapshots} 屏板书）`);
      break;
    case 'board-timeline':
      state.current.generations = ev.generations;
      addLog(`共识别出 ${ev.generations.length} 块板书区域`);
      break;
    case 'capture-point': break;
    case 'generation-end':
      if (ev.generation?.erased) addLog(`第 ${ev.generation.index + 1} 块板书写满后被擦除，已在擦除前保存`, 'ok');
      break;
    case 'read-progress':
      setBar(within('read', ev.percent), `识别板书 ${ev.percent}%（${ev.done}/${ev.total}）`);
      break;
    case 'board-ready': {
      const s = ev.snapshot;
      if (!state.snapshots.some((x) => x.t === s.t)) state.snapshots.push(s);
      state.snapshots.sort((a, b) => a.t - b.t);
      if (!replay) { renderBoard(); }
      setBar(within('read', ev.percent), `识别板书 ${ev.percent}%（${ev.done}/${ev.total}）`);
      break;
    }
    case 'note-progress':
      setBar(within('think', ev.percent), `整理笔记 ${ev.percent}%（第 ${ev.index + 1} 段：${ev.title || ''}）`);
      break;
    case 'section-done':
      state.sections[ev.section.index] = ev.section;
      state.sections = state.sections.filter(Boolean).sort((a, b) => a.index - b.index);
      scheduleNotesRefresh();
      break;
    case 'done':
      addLog(`✅ 全部完成：${ev.title}`, 'ok');
      setBar(100, '已完成');
      toast('笔记生成完成！', 'ok');
      loadProjectFresh();
      break;
    case 'rerender-done':
      toast('排版已更新', 'ok');
      loadProjectFresh();
      break;
    case 'failed': {
      // 中断类的报错原文很晦涩（"The operation was aborted"），翻译成人话；
      // 同一句话短时间内只弹一次，避免刷屏
      const raw = String(ev.message || '处理失败');
      const msg = /aborted|abort/i.test(raw) ? '任务被中断（多半是程序退出或点了取消）' : raw;
      addLog(`❌ ${msg}`, 'error');
      setBar(state.percent, '已中断：' + msg);
      if (lastToast !== msg || Date.now() - lastToastAt > 8000) {
        toast(msg, 'err');
        lastToast = msg;
        lastToastAt = Date.now();
      }
      loadProjectFresh();
      break;
    }
    case 'install-progress':
      state._resProgress = { ...(state._resProgress || {}), [ev.id]: ev };
      renderResList(state._resProgress);
      break;
    case 'install-done': {
      state._resProgress = {};
      addLog('资源安装结束', 'ok');
      refreshEnv();
      break;
    }
  }
}

async function loadProjectFresh() {
  if (!state.current) return;
  const data = await api.get('/api/projects/' + state.current.id);
  state.current = data;
  renderProjectHead(); updatePreviewLinks(); refreshProjects();
  renderNotes();
}

/* 章节陆续产出时，合并刷新，避免频繁请求 */
let notesTimer = null;
function scheduleNotesRefresh() {
  clearTimeout(notesTimer);
  notesTimer = setTimeout(() => renderNotes(), 1200);
}

/* ─────────────── SSE ─────────────── */
function connectSSE() {
  if (state.es) state.es.close();
  const es = new EventSource('/api/events');
  state.es = es;
  let downSince = 0;
  es.onopen = () => {
    downSince = 0;
    hideServerDown();
  };
  es.onmessage = (m) => {
    if (!m.data || m.data.startsWith(':')) return;
    let ev; try { ev = JSON.parse(m.data); } catch { return; }
    if (ev.type === 'server-exit') { showServerDown(ev.message); return; }
    if (ev.type === 'install-progress' || ev.type === 'install-done' || ev.type === 'install-start') { applyEvent(ev); return; }
    if (!state.current || ev.projectId !== state.current.id) { if (ev.type === 'install-done') refreshEnv(); return; }
    applyEvent(ev);
  };
  es.onerror = () => {
    es.close();
    if (!downSince) downSince = Date.now();
    // 连不上超过 12 秒，基本可以确定程序已经退出了
    if (Date.now() - downSince > 12000) showServerDown('程序已退出');
    else setTimeout(connectSSE, 2000);
  };
}

/** 程序退出后的友好提示（不再傻等着重连） */
function showServerDown(reason) {
  if ($('#serverDown')) return;
  const d = document.createElement('div');
  d.className = 'server-down';
  d.id = 'serverDown';
  d.innerHTML = `<div class="sd-card">
      <h3>程序已经退出了</h3>
      <p>${esc(reason || '')}${reason ? '：' : ''}关闭所有页面后，课程笔记工坊会自动结束运行，黑窗口也会一起关掉。</p>
      <p>想继续使用，请到 <code>C:\\Users\\USER\\Desktop\\CourseNoteStudio</code> 双击 <b>启动.bat</b>。</p>
      <button class="btn primary" onclick="location.reload()">重新连接</button>
    </div>`;
  document.body.appendChild(d);
}

function hideServerDown() {
  $('#serverDown')?.remove();
}

/* ─────────────── 新建任务 ─────────────── */
async function startNewProject() {
  // 提交前再清理一遍（用户可能没触发 paste/blur，例如用鼠标中键粘贴）
  const input = normalizeInput($('#inputUrl').value.trim());
  if (!input) { toast('请先粘贴视频链接或本地文件路径', 'warn'); $('#inputUrl').focus(); return; }
  $('#inputUrl').value = input;
  const body = {
    input,
    title: $('#inputCourse').value.trim(),
    options: {
      density: $('#selDensity').value,
      courseName: $('#inputCourse').value.trim(),
      includeTranscript: $('#chkTranscript').checked,
      autoCrop: $('#chkCrop').checked,
    },
  };
  try {
    const p = await api.post('/api/projects', body);
    toast('任务已创建，开始处理…', 'ok');
    await refreshProjects();
    await openProject(p.id);
    await api.post(`/api/projects/${p.id}/run`, {});
    state.current.running = true;
    renderProjectHead();
  } catch (e) { toast(e.message, 'err'); }
}

/* ─────────────── 设置抽屉 ─────────────── */
async function openDrawer() {
  $('#drawer').classList.remove('hidden'); $('#drawerMask').classList.remove('hidden');
  if (location.hash !== '#/settings' && !location.hash.startsWith('#/p/')) location.hash = '#/settings';
  await refreshEnv();
  const cfg = await api.get('/api/config');
  $('#cfgLlmBase').value = cfg.llm.baseUrl || '';
  $('#cfgLlmModel').value = cfg.llm.model || '';
  $('#cfgLlmKey').value = '';
  $('#cfgLlmKey').placeholder = cfg.llm._keyReady
    ? `已配置（${cfg.llm._keyMasked}，${cfg.llm._keySource}），留空则不修改`
    : '粘贴你自己的 API Key（DeepSeek 或任意 OpenAI 兼容接口），必填';
  $('#cfgUseDsh').checked = !!cfg.llm.useDshKey;
  $('#cfgVlmMode').value = cfg.vlm.mode;
  $('#cfgVlmModel').innerHTML = (state.env?.vlm || []).map((v) => `<option value="${v.id}">${v.label}${v.ready ? '（已安装）' : '（未安装）'}</option>`).join('');
  $('#cfgVlmModel').value = cfg.vlm.modelId;
  $('#cfgVlmEndpoint').value = cfg.vlm.endpoint || '';
  $('#cfgVlmModelName').value = cfg.vlm.model || '';
  $('#cfgVlmKey').value = '';
  $('#cfgVlmGpu').value = cfg.vlm.gpuLayers;
  $('#cfgDensity').value = cfg.capture.density;
  $('#cfgMaxSnap').value = cfg.capture.maxSnapshots;
  $('#cfgImgWidth').value = cfg.capture.imageWidth;
  $('#cfgCookies').value = cfg.download.cookiesFromBrowser || '';
  $('#cfgCourse').value = cfg.output.courseName || '';
  $('#cfgAutoPdf').checked = !!cfg.output.autoPdf;
  // 默认开启：跑完删掉下载的视频腾空间（只删下载来的）
  $('#cfgDeleteVideo').checked = cfg.output.deleteVideoAfterDone !== false;
  $('#cfgAuditStrictness').value = cfg.audit?.strictness === 'loose' ? 'loose' : 'strict';
  $('#cfgIncludeTranscript').checked = !!cfg.output.includeTranscript;
  $('#cfgIncludeBoardImages').checked = !!cfg.output.includeBoardImages;
  $('#cfgIncludeBoardTimeline').checked = !!cfg.output.includeBoardTimeline;
}

function closeDrawer() { $('#drawer').classList.add('hidden'); $('#drawerMask').classList.add('hidden'); }

async function saveCfg() {
  const patch = {
    llm: {
      baseUrl: $('#cfgLlmBase').value.trim(), model: $('#cfgLlmModel').value.trim(),
      useDshKey: $('#cfgUseDsh').checked,
    },
    vlm: {
      mode: $('#cfgVlmMode').value, modelId: $('#cfgVlmModel').value,
      endpoint: $('#cfgVlmEndpoint').value.trim(), model: $('#cfgVlmModelName').value.trim(),
      gpuLayers: Number($('#cfgVlmGpu').value) || 0,
    },
    capture: {
      density: $('#cfgDensity').value, maxSnapshots: Number($('#cfgMaxSnap').value) || 300,
      imageWidth: Number($('#cfgImgWidth').value) || 1600,
    },
    download: { cookiesFromBrowser: $('#cfgCookies').value },
    audit: { strictness: $('#cfgAuditStrictness').value },
    output: {
      courseName: $('#cfgCourse').value.trim(),
      autoPdf: $('#cfgAutoPdf').checked,
      deleteVideoAfterDone: $('#cfgDeleteVideo').checked,
      includeTranscript: $('#cfgIncludeTranscript').checked,
      includeBoardImages: $('#cfgIncludeBoardImages').checked,
      includeBoardTimeline: $('#cfgIncludeBoardTimeline').checked,
    },
  };
  const key = $('#cfgLlmKey').value.trim();
  if (key) patch.llm.apiKey = key;
  const vkey = $('#cfgVlmKey').value.trim();
  if (vkey) patch.vlm.apiKey = vkey;
  try {
    await api.post('/api/config', patch);
    $('#saveHint').textContent = '已保存 ✓  ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
    toast('设置已保存', 'ok');
    await refreshEnv();
  } catch (e) { toast(e.message, 'err'); }
}

/* ─────────────── 初始化 ─────────────── */
function bind() {
  $('#btnNew').onclick = () => goHome();
  $('#btnStart').onclick = startNewProject;
  $('#inputUrl').addEventListener('keydown', (e) => { if (e.key === 'Enter') startNewProject(); });
  // 分享文案（【标题】https://...&vd_source=...）粘进来时自动只留链接，
  // 不然用户每次都要手动删中文；失焦时也顺手清一遍
  const cleanInput = () => {
    const el = $('#inputUrl');
    const before = el.value.trim();
    const after = normalizeInput(before);
    if (after && after !== before) {
      el.value = after;
      $('#pasteHint').classList.remove('hidden');
      setTimeout(() => $('#pasteHint').classList.add('hidden'), 2600);
    }
  };
  $('#inputUrl').addEventListener('paste', () => setTimeout(() => { cleanInput(); checkMultiParts(); }, 0));
  $('#inputUrl').addEventListener('blur', () => { cleanInput(); checkMultiParts(); });
  $('#btnPickParts').onclick = openPartsPicker;
  $('#partsClose').onclick = () => $('#partsMask').classList.add('hidden');
  $('#partsMask').onclick = (e) => {
    if (e.target === $('#partsMask')) $('#partsMask').classList.add('hidden');
  };
  $('#partsFilter').addEventListener('input', (e) => filterParts(e.target.value));
  $('#partsAll').onclick = () => {
    $$('#partsList label').forEach((el) => {
      if (el.style.display === 'none') return;
      const cb = el.querySelector('.part-cb');
      cb.checked = true;
      el.classList.add('on');
    });
    partsCount();
  };
  $('#partsNone').onclick = () => {
    $$('#partsList label').forEach((el) => {
      el.querySelector('.part-cb').checked = false;
      el.classList.remove('on');
    });
    partsCount();
  };
  $('#partsInvert').onclick = () => {
    $$('#partsList label').forEach((el) => {
      if (el.style.display === 'none') return;
      const cb = el.querySelector('.part-cb');
      cb.checked = !cb.checked;
      el.classList.toggle('on', cb.checked);
    });
    partsCount();
  };
  $('#partsGo').onclick = createBatch;
  $('#btnSettings').onclick = openDrawer;
  $('#btnCloseDrawer').onclick = closeDrawer;
  $('#drawerMask').onclick = closeDrawer;
  $('#btnSaveCfg').onclick = saveCfg;
  // 知识库（可选）：重建索引 / 检索测试
  $('#btnKbRebuild').onclick = rebuildKb;
  $('#btnKbTest').onclick = testKb;
  refreshKb();
  $('#btnStopVlm').onclick = async () => { try { await api.post('/api/vlm/stop', {}); toast('已停止视觉引擎，显存已释放', 'ok'); } catch (e) { toast(e.message, 'err'); } };
  $('#btnInstallCore').onclick = () => install(['ytdlp', 'ffmpeg', 'llamacpp-vulkan', 'sherpa', 'asr-sensevoice', 'asr-vad', 'asr-punct', 'vlm-qwen3vl-4b']);
  $('#btnInstallAll').onclick = () => install(['ytdlp', 'ffmpeg', 'llamacpp-vulkan', 'llamacpp-cpu', 'sherpa', 'asr-sensevoice', 'asr-vad', 'asr-punct', 'vlm-qwen3vl-4b', 'vlm-qwen25vl-3b']);
  $('#btnRun').onclick = async () => {
    if (!state.current) return;
    try {
      await api.post(`/api/projects/${state.current.id}/run`, {});
      state.current.running = true; renderProjectHead();
      addLog('▶ 开始处理');
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#btnCancel').onclick = async () => { await api.post(`/api/projects/${state.current.id}/cancel`, {}); toast('已请求取消', 'warn'); };
  $('#btnReThink').onclick = async () => {
    if (!state.current) return;
    try {
      await api.post(`/api/projects/${state.current.id}/run`, { force: { think: true, render: true } });
      state.current.running = true; renderProjectHead();
      addLog('▶ 重新整理笔记（沿用已有板书识别结果）');
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#btnReCapture').onclick = async () => {
    if (!state.current) return;
    if (!armConfirm($('#btnReCapture'), '再点一次开始')) return;
    try {
      await api.post(`/api/projects/${state.current.id}/run`, { force: { visual: true, read: true, think: true, render: true } });
      state.current.running = true; renderProjectHead();
      addLog('▶ 重新抓拍板书 + 重新识别（沿用已下载的视频与讲稿）');
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#btnReRender').onclick = async () => {
    if (!state.current) return;
    try {
      await api.post(`/api/projects/${state.current.id}/rerender`, {});
      addLog('▶ 重新排版（沿用已有笔记内容，不调用模型）');
      toast('正在重新排版…', 'ok');
    } catch (e) { toast(e.message, 'err'); }
  };
  $('#btnDelete').onclick = async () => {
    if (!state.current) return;
    const p = state.current;
    const ok = await askConfirm({
      title: '删除这个任务？',
      text: `「${esc(p.title || p.input || p.id)}」<br>视频、板书截图、笔记与已生成的 PDF 都会被删掉，<b>不能恢复</b>。`,
      yesText: '删除',
    });
    if (!ok) return;
    await doDeleteProject(p.id, null);
  };
  $('#btnClearLog').onclick = () => { $('#logs').textContent = ''; state.logs = []; };

  // 版本检查：改了代码后标签页里的脚本不会自己更新，提示用户刷新
  checkBuild();
  setInterval(checkBuild, 20000);
  $('#verReload').onclick = () => location.reload();

  // 兜底：任何没被捕获的脚本错误都弹出来。
  // 之前「点删除没反应」就是一个函数名写错导致点击时静默抛异常，
  // 界面上完全没有提示，只能靠猜。有了这个，类似问题一眼就能看到。
  window.addEventListener('error', (e) => {
    const msg = e?.message || '脚本出错';
    if (/ResizeObserver/.test(msg)) return; // 无关紧要的浏览器噪音
    addLog(`脚本错误：${msg}（${String(e?.filename || '').split('/').pop()}:${e?.lineno || 0}）`, 'error');
    toast('界面脚本出错：' + msg, 'err');
  });
  window.addEventListener('unhandledrejection', (e) => {
    const msg = e?.reason?.message || String(e?.reason || '未知');
    if (/aborted|abort/i.test(msg)) return; // 中断已单独处理
    addLog(`未处理的错误：${msg}`, 'error');
    toast('操作失败：' + msg, 'err');
  });

  // AI 面板：常驻右栏，可收起
  $('#btnAiClose').onclick = () => aiToggle(false);
  $('#aiRail').onclick = () => aiToggle(true);
  $('#btnAiClear').onclick = async () => {
    if (!armConfirm($('#btnAiClear'), '再点一次清空')) return;
    $('#aiThread').innerHTML = '<div class="ai-empty" id="aiEmpty">对话已清空。</div>';
    try { await api.post(`/api/projects/${state.current.id}/chat/clear`, {}); } catch {}
  };
  $('#btnAiSend').onclick = aiSend;
  $('#aiInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); aiSend(); }
  });
  $('#aiInput').addEventListener('input', (e) => {
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(150, e.target.scrollHeight) + 'px';
  });
  // 外观设置标签页
  $('#previewFrame')?.addEventListener('load', () => {});
  const lookInputs = ['#lookPaper', '#lookFont', '#lookFontSize', '#lookTextColor', '#lookSuppFont', '#lookSuppSize', '#lookSuppColor'];
  lookInputs.forEach((sel) => {
    const el = $(sel);
    if (!el) return;
    el.addEventListener('input', () => {
      const l = readLookTab();
      $('#lookFontSizeV').textContent = l.fontSize + ' pt';
      $('#lookSuppSizeV').textContent = l.suppSize + ' px';
      $('#lookMsg').textContent = '正在应用…';
      applyLook(l);
      scheduleLookSave(l); // 自动存为默认，之后点「重新排版」就用这一套
    });
  });
  $('#lookTextColorAuto').onclick = () => {
    const b = $('#lookTextColorAuto');
    b.dataset.auto = b.dataset.auto === '1' ? '0' : '1';
    b.classList.toggle('primary', b.dataset.auto === '1');
    b.textContent = b.dataset.auto === '1' ? '跟随纸张 ✓' : '跟随纸张';
    const l = readLookTab();
    applyLook(l);
    scheduleLookSave(l);
  };
  $('#btnLookReset').onclick = () => {
    $('#lookPaper').value = 'white';
    $('#lookFont').value = 'wenkai';
    $('#lookFontSize').value = 10.8;
    $('#lookTextColorAuto').dataset.auto = '1';
    $('#lookTextColorAuto').textContent = '跟随纸张 ✓';
    $('#lookSuppFont').value = 'wenkai';
    $('#lookSuppSize').value = 14.5;
    $('#lookSuppColor').value = '#b45309';
    const l = readLookTab();
    applyLook(l);
    scheduleLookSave(l);
    $('#lookMsg').textContent = '已恢复默认并保存';
  };
  $('#btnLookApply').onclick = async () => {
    const btn = $('#btnLookApply');
    btn.disabled = true;
    btn.textContent = '正在重新排版…';
    try {
      const l = readLookTab();
      clearTimeout(lookSaveTimer);
      const cfg = await api.get('/api/config');
      cfg.output = { ...cfg.output, ...l };
      delete cfg.llm;
      delete cfg.vlm;
      await api.post('/api/config', { output: cfg.output });
      if (state.current) {
        await api.post(`/api/projects/${state.current.id}/rerender`, {});
        toast('已应用到成稿（PDF 需要时点「导出 PDF」）', 'ok');
      } else {
        toast('设置已存为默认；打开任务后点一次「重新排版」即可应用', 'ok');
      }
      $('#lookMsg').textContent = '✓ 已写进成稿；需要 PDF 时到「成稿预览」点「导出 PDF」';
      await openProject(state.current?.id, { setHash: false });
    } catch (e) {
      $('#lookMsg').textContent = '失败：' + e.message;
    } finally {
      btn.disabled = false;
      btn.textContent = '保存并重新排版';
    }
  };

  setupSelectionAsk();
  setupContextMenu();
  setupResizers();

  // 全局搜索
  $('#searchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runSearch(); });
  $('#searchInput').addEventListener('input', (e) => { if (!e.target.value.trim()) { if (location.hash === '#/search') goHome(); } });
  $$('.side-search .seg').forEach((b) => (b.onclick = () => { searchSetMode(b.dataset.mode); if ($('#searchInput').value.trim()) runSearch(); }));
  $$('#viewSearch .seg').forEach((b) => (b.onclick = () => { searchSetMode(b.dataset.smode); runSearch(search.q); }));
  $('#btnSearchBack').onclick = () => (state.current ? (location.hash = `#/p/${state.current.id}`) : goHome());

  // 导出 PDF / 全屏预览 / 全屏里的 AI
  $('#btnExportPdf').onclick = exportPdf;

  // ── 选中文字 → 右键 → 问 AI（全局）──
  document.addEventListener('contextmenu', (e) => {
    // 输入框/文本域里保留原生菜单，别抢
    if (e.target && e.target.closest && e.target.closest('input, textarea')) return;
    let t = '';
    try {
      t = String(window.getSelection()?.toString() || '').trim();
    } catch {}
    if (!t) {
      hideCtxMenu();
      return; // 没选中 → 交给浏览器原生菜单
    }
    e.preventDefault();
    showCtxMenu(e.clientX, e.clientY, t);
  });
  document.addEventListener('mousedown', (e) => {
    if (!(e.target && e.target.closest && e.target.closest('#ctxMenu'))) hideCtxMenu();
  });
  document.addEventListener('scroll', hideCtxMenu, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      hideCtxMenu();
      $('#askMask').classList.add('hidden');
    }
  });
  $('#ctxAsk').onclick = () => openAsk(askContext);
  $('#ctxCopy').onclick = () => {
    try {
      navigator.clipboard?.writeText(askContext);
      toast('已复制', 'ok');
    } catch {}
    hideCtxMenu();
  };
  $('#askClose').onclick = () => $('#askMask').classList.add('hidden');
  $('#askMask').onclick = (e) => {
    if (e.target === $('#askMask')) $('#askMask').classList.add('hidden');
  };
  $('#askGo').onclick = runAsk;
  $('#askAgain').onclick = () => {
    $('#askAnswer').classList.add('hidden');
    $('#askAgain').classList.add('hidden');
    $('#askQ').focus();
  };
  $('#askQ').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      runAsk();
    }
  });
  // 笔记预览在 iframe 里，每次内容加载完都给它装一份右键菜单
  $('#previewFrame').addEventListener('load', () => {
    try {
      installCtxInFrame();
    } catch {}
  });

  $('#btnSummary').onclick = openSummary;
  $('#btnSumList').onclick = openSummaryList;
  $('#sumNew').onclick = openSummary;
  $('#sumBack').onclick = openSummaryList;
  // 删除当前这份（详情页底部，不用退回列表去找）
  $('#sumDel').onclick = async () => {
    if (!currentSummaryId) return;
    const title = ($('#sumOut').querySelector('.sum-title')?.textContent || '这份做题技巧').trim();
    const ok = await askConfirm({
      title: '删除这份做题技巧？',
      text: `「${esc(title)}」<br>删掉就没了（课堂笔记本身不受影响）。`,
      yesText: '删除',
    });
    if (!ok) return;
    try {
      await api.del('/api/summary/' + currentSummaryId);
      toast('已删除', 'ok');
      currentSummaryId = null;
      openSummaryList();
    } catch (e) {
      toast('删除失败：' + e.message, 'err');
    }
  };
  // 放大 / 缩小正文（给觉得字小的人）
  $('#sumZoom').onclick = () => {
    const m = $('#sumModal');
    m.classList.toggle('zoom-big');
    toast(m.classList.contains('zoom-big') ? '正文已放大' : '正文已恢复', 'ok');
  };
  $('#sumClose').onclick = () => $('#sumMask').classList.add('hidden');
  $('#sumMask').onclick = (e) => {
    if (e.target === $('#sumMask')) $('#sumMask').classList.add('hidden');
  };
  // 启动时把「我生成过的做题技巧」的条数显示在侧栏
  api
    .get('/api/summary')
    .then((r) => updateSumBadge((r.items || []).length))
    .catch(() => {});
  $('#sumGo').onclick = runSummary;
  $('#btnVideoMode').onclick = () => toggleVideoMode(true);
  $('#vmClose').onclick = () => toggleVideoMode(false);
  $('#vmOpen').onclick = () => {
    const u = currentVideoUrl();
    if (u) window.open(u, '_blank');
  };
  $('#btnPreviewFs').onclick = enterFullscreenPreview;
  $('#fsClose').onclick = exitFullscreenPreview;
  $('#fsAiToggle').onclick = () => fsAiShow($('#fsAi').classList.contains('hidden'));
  $('#fsAiHide').onclick = () => fsAiShow(false);
  $('#fsRail').onclick = () => fsAiShow(true);
  $('#fsZoomIn').onclick = () => setFsZoom(Math.min(2.5, (fsZoom || 1) + 0.1));
  $('#fsZoomOut').onclick = () => setFsZoom(Math.max(0.4, (fsZoom || 1) - 0.1));
  $('#fsZoomFit').onclick = () => fsZoomFit();
  $('#fsDetailClose').onclick = () => hideFsDetail();
  $('#fsDetailAll').onclick = () => {
    hideFsDetail();
    exitFullscreenPreview();
    activateTab('supp');
  };
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    // Esc 逐层退出：讲解面板 → AI 侧边栏 → 全屏 → 视频对照
    if (!$('#fsDetail')?.classList.contains('hidden')) return hideFsDetail();
    if (!$('#fsAi')?.classList.contains('hidden')) return fsAiShow(false);
    if (!$('#fsOverlay').classList.contains('hidden')) return exitFullscreenPreview();
    if (!$('#videoMode')?.classList.contains('hidden')) return toggleVideoMode(false);
  });

  // AI 补充
  $('#btnSupp').onclick = () => runSupplements(false);
  $('#btnSuppRegen').onclick = () => { if (armConfirm($('#btnSuppRegen'), '再点一次重生成')) runSupplements(true); };
  $('#linkSupp').onclick = () => activateTab('supp');
  $('#chkSuppOn').onchange = (e) => { supp.on = e.target.checked; drawMarginNotes(); };
  $('#previewFrame').addEventListener('load', () =>
    setTimeout(() => {
      // 红标是烧在成稿里的，和批注开关无关，每次加载都要重新挂点击
      try {
        hookAuditFlags($('#previewFrame').contentDocument);
      } catch {}
      drawMarginNotes();
    }, 300),
  );
  // 面板默认常驻（除非用户上次主动收起）
  aiToggle(localStorage.getItem('cns-ai-open') !== '0');
  $$('#tabs .tab, #tabsSub .tab').forEach((t) => t.onclick = () => {
    $$('#tabs .tab, #tabsSub .tab').forEach((x) => x.classList.toggle('active', x === t));
    $$('.pane').forEach((p) => p.classList.toggle('hidden', p.dataset.pane !== t.dataset.tab));
    if (t.dataset.tab === 'preview') setTimeout(drawMarginNotes, 350); // iframe 尺寸变了要重画
    if (t.dataset.tab === 'look') loadLookTab();
  });

  // 拖拽视频文件
  const drop = $('#dropHint');
  const main = document.body;
  main.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  main.addEventListener('dragleave', () => drop.classList.remove('over'));
  main.addEventListener('drop', async (e) => {
    e.preventDefault(); drop.classList.remove('over');
    const f = e.dataTransfer.files?.[0];
    if (!f) return;
    if (!/\.(mp4|mkv|flv|mov|webm|ts|avi|wmv)$/i.test(f.name)) return toast('请拖入视频文件（mp4/mkv/flv/mov/webm…）', 'warn');
    toast(`正在导入本地视频「${f.name}」…`);
    await uploadFile(f);
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeDrawer();
    if (e.ctrlKey && e.key === 'Enter' && !$('#viewHome').classList.contains('hidden')) startNewProject();
  });
}

function uploadFile(file) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const hint = $('#dropHint');
    xhr.open('POST', '/api/upload?name=' + encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) hint.textContent = `导入本地视频中 ${Math.round(e.loaded / e.total * 100)}%`; };
    xhr.onload = () => {
      try {
        const j = JSON.parse(xhr.responseText);
        if (j.path) {
          $('#inputUrl').value = j.path;
          hint.textContent = `已导入「${file.name}」，点击「开始生成」`;
          toast('本地视频已就绪，点击「开始生成」', 'ok');
          resolve(j);
        } else reject(new Error('上传失败'));
      } catch (e) { reject(e); }
    };
    xhr.onerror = () => reject(new Error('上传失败'));
    xhr.send(file);
  });
}

async function install(ids) {
  try {
    await api.post('/api/install', { ids });
    toast('开始下载安装，可在下方查看进度', 'ok');
  } catch (e) { toast(e.message, 'err'); }
}

(async function init() {
  initTheme();
  bind();
  await refreshEnv();
  await refreshProjects();
  await routeFromHash();
  const params = new URLSearchParams(location.search);
  const wantTab = params.get('tab');
  if (wantTab) activateTab(wantTab);
  if (params.get('ai') === '1') aiToggle(true);
  if (params.get('ctxdemo') === '1') setTimeout(() => window.__ctxDemo?.(), 1500);
  // 支持 /?q=关键词&mode=ai 直接搜索（可用于收藏夹/深链）
  const q0 = params.get('q');
  if (q0) {
    $('#searchInput').value = q0;
    searchSetMode(params.get('mode') === 'ai' ? 'ai' : 'exact');
    runSearch(q0);
  }
  // 支持 /?audit=1 打开任务后直接跳到第一处审校红标（也便于截图核对）
  // 支持 /?parts=BVxxxx 直接打开选集弹窗（也便于截图核对）
  if (params.get('parts')) {
    setTimeout(() => {
      $('#inputUrl').value = 'https://www.bilibili.com/video/' + params.get('parts');
      openPartsPicker();
    }, 800);
  }
  // 支持 /?video=1 打开任务后直接进视频对照模式（也便于截图核对）
  if (params.get('video') === '1') setTimeout(() => state.current && toggleVideoMode(true), 1800);
  if (params.get('summary') === '1') setTimeout(openSummary, 1500);
  // 用「数据加载完成后再跳」而不是轮询：轮询在无头浏览器的虚拟时间下会先跑完
  if (params.get('audit') === '1') pendingAuditJump = true;
  // 支持 /?fs=1 打开任务后直接进全屏预览；&fsai=1 顺带把 AI 面板拉出来
  if (params.get('fs') === '1') {
    const tryFs = (n = 0) => {
      if (state.current) {
        activateTab('preview');
        setTimeout(() => {
          enterFullscreenPreview();
          if (params.get('fsai') === '1') setTimeout(() => fsAiShow(true), 800);
          const fd = params.get('fsdetail');
          if (fd !== null) setTimeout(() => showFsDetail(supp.items[Number(fd) || 0]), 1400);
        }, 900);
      } else if (n < 20) setTimeout(() => tryFs(n + 1), 300);
    };
    tryFs();
  }
  window.addEventListener('hashchange', routeFromHash);
  // 支持 ?nosse 用于静态截图/调试（避免长连接让无头浏览器一直处于加载状态）
  if (!location.search.includes('nosse')) connectSSE();
  setInterval(refreshEnv, 20000);
})();
