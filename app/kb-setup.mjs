// 一键安装知识库依赖：在项目里建一个独立 venv，装 pyseekdb + numpy。
//
// 为什么要独立 venv：seekdb 的官方客户端是 Python 包（pyseekdb），
// 而本项目本体是 Node。把它装在项目自己的 .kb-venv 里，
// **不动系统 Python、不动 DSH 运行时**，删掉目录即可完全卸载。
//
// 用法： npm run kb:setup
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const VENV = path.join(ROOT, '.kb-venv');
const PY = path.join(VENV, 'Scripts', 'python.exe');

function findSystemPython() {
  const cands = [
    process.env.CNS_PYTHON,
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python312', 'python.exe'),
    path.join(process.env.LOCALAPPDATA || '', 'Programs', 'Python', 'Python311', 'python.exe'),
  ].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return c;
  return 'python';
}

function run(cmd, args, label) {
  return new Promise((resolve, reject) => {
    console.log(`\n▶ ${label}`);
    const p = spawn(cmd, args, { cwd: ROOT, stdio: 'inherit' });
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`${label} 失败，退出码 ${code}`))));
  });
}

const sysPy = findSystemPython();
console.log('系统 Python：' + sysPy);

if (!fs.existsSync(PY)) {
  await run(sysPy, ['-m', 'venv', VENV], '创建 .kb-venv');
}
await run(PY, ['-m', 'pip', 'install', '--upgrade', 'pip', '--quiet', '--disable-pip-version-check'], '升级 pip');
await run(PY, ['-m', 'pip', 'install', 'pyseekdb', 'numpy', '--disable-pip-version-check'], '安装 pyseekdb + numpy');

console.log('\n✅ 知识库依赖装好了。下一步：');
console.log('   npm run kb:init     # 建库');
console.log('   npm run kb:ingest   # 把笔记切成向量入库');
console.log('   npm run kb:stats    # 看条目数');
console.log('   npm run kb:search -- "留数定理 无穷远点"');
