// 提示词模板的静态自检：模板字符串里不能出现反引号。
//
// 为什么需要：我已经两次在 SYSTEM/PRACTICE_SYSTEM 这些模板字符串里写反引号
// （例如把字段名写成 `text`），模板字符串会当场被截断，整个文件语法错误。
// 这个错误很蠢但很容易犯，所以用一条测试永久盯住。
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.dirname(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')));
const files = [
  'app/lib/summary.mjs',
  'app/lib/fusion.mjs',
  'app/lib/audit.mjs',
  'app/lib/supplement.mjs',
  'app/lib/ask.mjs',
];

let bad = 0;
for (const rel of files) {
  const p = path.join(ROOT, rel);
  if (!fs.existsSync(p)) continue;
  const src = fs.readFileSync(p, 'utf8');
  const lines = src.split('\n');
  // 只数**未转义**的反引号：模板里合法的写法是 \` （转义），那种不算
  const countTicks = (s) => (s.match(/(?<!\\)`/g) || []).length;
  // 找出每个以 `const NAME = \`` 开头的模板字符串，检查它内部有没有裸反引号
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^\s*(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*`/);
    if (!m) continue;
    const name = m[1];
    let j = i;
    let body = lines[i].slice(lines[i].indexOf('`') + 1);
    let ticks = countTicks(body);
    // 单行就闭合的模板：正常
    if (ticks >= 1) continue;
    j++;
    while (j < lines.length) {
      const t = countTicks(lines[j]);
      ticks += t;
      if (t) break;
      j++;
    }
    // 结束时那个反引号属于收尾；中间还有反引号才算错
    const inner = ticks - 1;
    if (inner > 0) {
      bad++;
      console.log(`✗ ${rel}:${i + 1} 模板字符串 ${name} 内部有 ${inner} 个反引号（会把字符串截断，导致语法错误）`);
      for (let k = i; k <= j && k < lines.length; k++) {
        if (/`/.test(lines[k].slice(0, lines[k].indexOf('`') >= 0 && k === i ? lines[k].indexOf('`') + 1 : undefined))) {
          console.log(`      ${k + 1}: ${lines[k].trim().slice(0, 90)}`);
        }
      }
    }
  }
}

if (!bad) console.log('✓ 提示词模板里没有裸反引号（不会再被截断）');
process.exit(bad ? 1 : 0);
