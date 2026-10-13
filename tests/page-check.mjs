// 页面冒烟检查：用无头 Edge 打开界面，捕获控制台里的脚本错误。
// 用法：node tests/page-check.mjs [url]
//
// 为什么需要：曾经有个 bug 是「点删除没反应」—— 点击处理里调用了一个
// 已经改名的函数，点击时静默抛 ReferenceError，界面完全看不出来。
// 这类错误静态检查很难发现，打开页面看控制台就会暴露。
//
// 注意：Windows 上 child.kill() 之后调用 process.exit() 会触发 libuv 断言
// （0xC0000409），所以这里全程只用 process.exitCode，让脚本自然结束；
// 子进程用 unref() 不占事件循环。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const url = process.argv[2] || 'http://127.0.0.1:7788/?nosse';

function findEdge() {
  return [
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].find((p) => fs.existsSync(p));
}

async function main() {
  const edge = findEdge();
  if (!edge) {
    console.log('· 没找到 Edge，跳过页面冒烟检查');
    return 0;
  }

  // 1) 服务在跑吗
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(4000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
  } catch (e) {
    console.log(`· 服务没在跑（${e.message}），跳过页面冒烟检查`);
    return 0;
  }

  // 2) 服务正忙（在跑任务/转写，CPU 被占满）时无头浏览器起不来也拿不到 DOM，
  //    这属于环境问题、不是界面坏了 —— 跳过，别报假失败。
  try {
    const life = await (await fetch(new URL('/api/life', url).href, { signal: AbortSignal.timeout(4000) })).json();
    if ((life.queue?.active || 0) > 0 || (life.queue?.waiting || []).length > 0) {
      console.log('· 服务正在跑任务（CPU 被占满），跳过页面冒烟检查');
      return 0;
    }
  } catch {}

  const tmp = path.join(os.tmpdir(), 'cns-console-' + Date.now() + '.log');
  const domFile = path.join(os.tmpdir(), 'cns-dom-' + Date.now() + '.html');
  const child = spawn(
    edge,
    ['--headless=new', '--disable-gpu', '--no-first-run', '--enable-logging=stderr', '--v=0', '--virtual-time-budget=15000', '--dump-dom', url],
    { stdio: ['ignore', fs.openSync(domFile, 'w'), fs.openSync(tmp, 'w')], windowsHide: true },
  );
  child.unref();

  await new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    child.on('close', finish);
    setTimeout(() => {
      try {
        child.kill();
      } catch {}
      finish();
    }, 40000);
  });

  const log = fs.existsSync(tmp) ? fs.readFileSync(tmp, 'utf8') : '';
  const bad = log
    .split(/\r?\n/)
    .filter((l) => /Uncaught|ERROR:CONSOLE|ReferenceError|TypeError|SyntaxError/i.test(l))
    .filter((l) => !/ResizeObserver/.test(l));
  const html = fs.existsSync(domFile) ? fs.readFileSync(domFile, 'utf8') : '';

  // 环境问题（不是界面问题）时跳过并返回 0：
  //   ① DSH 沙箱的临时目录 ACL 太严 → Edge 起不来（日志里会报 mojo / 拒绝访问 0x5）
  //   ② 服务正忙（在跑任务/转写，CPU 被占满）
  if (html.length < 2000) {
    const sandboxBlocked = /platform_channel|mojo|拒绝访问|Access is denied/i.test(log);
    let busy = false;
    try {
      const life = await (await fetch(new URL('/api/life', url).href, { signal: AbortSignal.timeout(4000) })).json();
      busy = (life.queue?.active || 0) > 0 || (life.queue?.waiting || []).length > 0;
    } catch {}
    if (sandboxBlocked || busy) {
      console.log(
        sandboxBlocked
          ? '· 无头 Edge 被沙箱临时目录权限挡住（mojo/拒绝访问），跳过页面冒烟检查；界面结构由 tests/dom-id-check.mjs 兜底'
          : '· 服务正在跑任务（CPU 被占满），跳过页面冒烟检查',
      );
      fs.rmSync(tmp, { force: true });
      fs.rmSync(domFile, { force: true });
      process.exitCode = 0;
      return 0;
    }
  }

  const checks = [
    ['页面有内容（DOM 不为空）', html.length > 2000],
    ['顶栏渲染出来了', html.includes('课程笔记工坊')],
    ['任务列表容器在', html.includes('id="projList"')],
    ['AI 面板在 </main> 之后（右栏）', html.indexOf('id="aiDock"') > html.indexOf('</main>')],
  ];

  let fail = 0;
  for (const [name, ok] of checks) {
    if (!ok) fail++;
    console.log(`${ok ? '✓' : '✗'} ${name}`);
  }
  if (bad.length) {
    fail++;
    console.log(`✗ 控制台有 ${bad.length} 条脚本错误：`);
    for (const l of bad.slice(0, 5)) console.log('   ' + l.slice(0, 160));
  } else {
    console.log('✓ 控制台没有脚本错误（不会出现「点了没反应」的静默异常）');
  }

  fs.rmSync(tmp, { force: true });
  fs.rmSync(domFile, { force: true });
  console.log(fail ? `\n✗ ${fail} 项失败` : '\n✓ 页面冒烟检查通过');
  return fail ? 1 : 0;
}

process.exitCode = await main();
