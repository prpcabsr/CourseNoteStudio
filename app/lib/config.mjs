// 配置：读写 data/config.json；DeepSeek key 优先复用本机 DSH 已保存的凭据。
import fs from 'node:fs';
import { CONFIG_FILE, dshCredentialFile } from './paths.mjs';

export const DEFAULTS = {
  llm: {
    // 「思考」环节使用的文本大模型
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-chat',
    apiKey: '',
    useDshKey: true,
    temperature: 0.3,
    maxTokens: 4096,
    concurrency: 3,
  },
  vlm: {
    // 「看」环节使用的视觉模型
    mode: 'local', // local | openai-compatible
    modelId: 'vlm-qwen3vl-4b',
    endpoint: '',
    apiKey: '',
    model: '',
    gpuLayers: 99,
    ctxSize: 8192,
    maxTokens: 1200,
    threads: 8,
    parallel: 1,
  },
  asr: {
    enabled: true,
    threads: 8,
    chunkMinutes: 8,
  },
  capture: {
    probeFps: 1,
    density: 'balanced', // sparse | balanced | dense（抓拍间隔与阈值由档位决定）
    eraseRatio: 0.35,
    maxSnapshots: 300,
    autoCrop: true,
    imageWidth: 1600,
  },
  // 同时运行几个任务。视觉模型只有一个实例，一次跑太多会互相抢资源、反而更慢。
  run: {
    maxConcurrentTasks: 2,
  },
  // AI 审校的严格程度。
  //   strict（默认）：只改「确定的数学错误」，边界情况一律不动 —— 误改比漏改危险。
  //   loose：连「推断不严谨、条件不足」也标出来并改正（例如由 |z1z2|<1 就断定恰有一根在单位圆内）。
  audit: {
    strictness: 'strict', // strict | loose
  },
  output: {
    courseName: '',
    // 板书原图：**默认关闭**（普通板书已经被识别成文字了，再贴图纯属重复，还会把页面撑爆）。
    // 打开后**只附"文字表达不了"的板书** —— 电路图、示意图、框图、坐标曲线、几何图这类，
    // 判断依据是这块板书的识别描述里有没有"在画图"的信号（电路图/示意图/波形/坐标/相量…）。
    // 电路课建议打开（保证电路图不被"重画"出错）；纯文字课不用开。
    includeBoardImages: false,
    includeBoardTimeline: false,
    includeTranscript: false,
    includeTimestamp: true,
    paper: 'A4',
    paperStyle: 'white', // white | cream | lined（米黄横线笔记本纸）
    autoPdf: false, // 关掉：生成笔记后不自动出 PDF，由「导出 PDF」按钮触发
    // 跑完之后自动删掉**我们自己下载的**课程视频，腾出磁盘空间。
    // 注意：只删下载来的视频，用户自己拖进来的本地视频**永远不会删**。
    // 想保留视频就把它关掉（设置 → 外观设置 里有开关）。
    deleteVideoAfterDone: true,
    // 正文外观
    font: 'wenkai', // system | wenkai | kaiti | songti
    fontSize: 10.8, // pt
    textColor: '', // 留空＝跟随纸张的墨色
    // AI 补充（旁注）外观：与正文分开设置，写在同一张纸上
    suppFont: 'wenkai',
    suppSize: 14.5, // px
    suppColor: '#b45309',
    theme: 'paper',
  },
  download: {
    cookiesFromBrowser: '',
    quality: '1080',
  },
};

function deepMerge(base, patch) {
  if (Array.isArray(base) || typeof base !== 'object' || base === null) return patch ?? base;
  const out = { ...base };
  for (const [k, v] of Object.entries(patch ?? {})) {
    out[k] = k in base && typeof base[k] === 'object' && base[k] && !Array.isArray(base[k]) ? deepMerge(base[k], v) : v;
  }
  return out;
}

export function loadConfig() {
  let saved = {};
  try {
    saved = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
  } catch {}
  return deepMerge(DEFAULTS, saved);
}

export function saveConfig(cfg) {
  fs.writeFileSync(CONFIG_FILE, JSON.stringify(cfg, null, 2), 'utf8');
  return cfg;
}

export function updateConfig(patch) {
  const cfg = deepMerge(loadConfig(), patch);
  return saveConfig(cfg);
}

/** 从 DSH 的凭据文件里读取 DeepSeek key（不复制、不落盘到项目里）。 */
export function readDshDeepseekKey() {
  try {
    const text = fs.readFileSync(dshCredentialFile(), 'utf8');
    const m = text.match(/DEEPSEEK_API_KEY:\s*(\S+)/);
    return m ? m[1].trim() : '';
  } catch {
    return '';
  }
}

export function resolveLlmKey(cfg) {
  if (cfg.llm.apiKey) return { key: cfg.llm.apiKey, source: 'config' };
  if (cfg.llm.useDshKey) {
    const k = readDshDeepseekKey();
    if (k) return { key: k, source: 'dsh' };
  }
  if (process.env.DEEPSEEK_API_KEY) return { key: process.env.DEEPSEEK_API_KEY, source: 'env' };
  return { key: '', source: 'none' };
}

export function maskKey(k) {
  if (!k) return '';
  return k.slice(0, 6) + '…' + k.slice(-4);
}
