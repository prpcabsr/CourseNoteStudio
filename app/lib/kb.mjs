// 知识库（seekdb / OceanBase 系向量库）的 Node 侧薄封装。
//
// 设计原则：**可选增强，绝不拖垮主流程**。
//   - 项目自己带一个 venv（.kb-venv/），里面装 pyseekdb；没装或没跑起来时，
//     这里返回 {available:false}，调用方（问 AI、检索接口）就当没有知识库，行为不变。
//   - 所有耗时操作都有超时；子进程输出按 JSON 解析，解析失败也只记日志。
//
// 为什么用 Python 子进程：seekdb 的官方客户端是 pyseekdb（Python），
// Node 侧没有等价实现；一层薄封装比重写协议稳。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..'); // CourseNoteStudio/
const VENV_PY = path.join(ROOT, '.kb-venv', 'Scripts', 'python.exe');
const SCRIPT = path.join(HERE, 'kb', 'kb.py');

/** 环境是否就绪（venv 里的 python + pyseekdb）。 */
export function kbStatus() {
  const py = fs.existsSync(VENV_PY);
  const script = fs.existsSync(SCRIPT);
  return {
    available: py && script,
    python: VENV_PY,
    script,
    hint: py ? '' : '未找到 .kb-venv：运行 npm run kb:setup 安装（需要系统 Python 3.10+）',
  };
}

/** 跑一次 kb.py，返回解析后的 JSON；失败返回 {ok:false,error}。 */
function runKb(args, { timeoutMs = 120000 } = {}) {
  return new Promise((resolve) => {
    const st = kbStatus();
    if (!st.available) return resolve({ ok: false, error: st.hint || '知识库不可用' });
    const child = spawn(VENV_PY, [SCRIPT, ...args], {
      cwd: ROOT,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
      // 中文 Windows 上 Python 的 stdout 默认是 GBK，输出里带 ▸ 这类字符会直接抛
      // UnicodeEncodeError。强制子进程用 UTF-8，和这边拼接的 JSON 对齐。
      env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' },
    });
    let out = '';
    let err = '';
    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {}
    }, timeoutMs);
    child.stdout.on('data', (d) => (out += d.toString('utf8')));
    child.stderr.on('data', (d) => (err += d.toString('utf8')));
    child.on('error', (e) => {
      clearTimeout(timer);
      resolve({ ok: false, error: '启动 python 失败：' + e.message });
    });
    child.on('close', () => {
      clearTimeout(timer);
      // 原生库（seekdb/MNN）会往 stdout 打 "The device supports: ..." 之类的行，
      // 所以不能只取最后一行 —— 从后往前找第一个以 { 开头的行。
      const lines = out
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean);
      let parsed = null;
      for (let i = lines.length - 1; i >= 0; i--) {
        if (!lines[i].startsWith('{')) continue;
        try {
          parsed = JSON.parse(lines[i]);
          break;
        } catch {}
      }
      if (parsed) return resolve(parsed);
      resolve({ ok: false, error: (lines.slice(-2).join(' / ') || err || '无输出').slice(0, 400) });
    });
  });
}

/**
 * 语义检索。
 * @param {string} query
 * @param {number} k
 * @param {{ns?:'notes'|'problems', year?:number, code?:string, level?:string, method?:string}} opts
 */
export async function kbSearch(query, k = 8, opts = {}) {
  const args = ['search', '--q', String(query || ''), '--k', String(k), '--ns', opts.ns || 'notes'];
  if (opts.year) args.push('--year', String(opts.year));
  if (opts.contest) args.push('--contest', String(opts.contest));
  if (opts.code) args.push('--code', String(opts.code));
  if (opts.level) args.push('--level', String(opts.level));
  if (opts.method) args.push('--method', String(opts.method));
  const r = await runKb(args, { timeoutMs: 60000 });
  if (!r.ok) return { ok: false, error: r.error, hits: [] };
  return {
    ok: true,
    ns: r.ns || opts.ns || 'notes',
    q: r.q,
    hits: (r.hits || []).map((h) => ({
      id: String(h.id || ''),
      text: String(h.text || ''),
      project: String(h.meta?.project || ''),
      section: String(h.meta?.section || ''),
      kind: String(h.meta?.kind || ''),
      year: h.meta?.year == null ? null : Number(h.meta.year),
      code: h.meta?.code == null ? '' : String(h.meta.code),
      title: String(h.meta?.title || ''),
      methods: String(h.meta?.methods || ''),
      level: String(h.meta?.level || ''),
      distance: typeof h.distance === 'number' ? h.distance : null,
    })),
  };
}

export async function kbStats(ns = 'notes') {
  const st = kbStatus();
  if (!st.available) return { ok: false, available: false, error: st.hint };
  const r = await runKb(['stats', '--ns', ns], { timeoutMs: 60000 });
  return { available: true, ...r };
}

export async function kbIngest({ reset = false, ns = 'all' } = {}) {
  return runKb(['ingest', '--ns', ns, ...(reset ? ['--reset'] : [])], { timeoutMs: 15 * 60 * 1000 });
}

/** 题库按方法族 / 年份的分布（直接读 problems/*.md，不连数据库）。 */
export async function kbTaxonomy() {
  return runKb(['taxonomy', '--json'], { timeoutMs: 60000 });
}
