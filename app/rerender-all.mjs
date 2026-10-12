/**
 * 重排成稿（不重新识别、不调模型）：
 *
 *     node app/rerender-all.mjs            # 重排所有已有成稿的任务
 *     node app/rerender-all.mjs <id> [...] # 只重排指定的任务
 *
 * 用途：渲染逻辑（公式、版式、字体）改了之后，把已经跑完的任务重新出稿。
 * 它会用当前磁盘上的代码，所以**不需要重启正在跑的服务**也能把成稿修好。
 */
import path from 'node:path';
import fs from 'node:fs';
import { renderProject, STAGES } from './lib/pipeline.mjs';
import { loadConfig } from './lib/config.mjs';

const DIR = path.join(process.cwd(), 'data', 'projects');

function targets() {
  if (process.argv.length > 2) return process.argv.slice(2);
  if (!fs.existsSync(DIR)) return [];
  return fs
    .readdirSync(DIR)
    .filter((id) => fs.existsSync(path.join(DIR, id, 'work', 'doc.json')))
    .filter((id) => fs.existsSync(path.join(DIR, id, 'out', 'notes.html')))
    .sort();
}

const ids = targets();
if (!ids.length) {
  console.log('没有需要重排的任务');
  process.exit(0);
}
const cfg = loadConfig();
console.log(`重排 ${ids.length} 个任务（不重新识别板书、不调用模型）\n`);

let ok = 0;
let fail = 0;
for (const id of ids) {
  try {
    const r = await renderProject({
      projectId: id,
      onEvent: () => {},
      cfgIn: cfg,
      makePdf: null, // 有 PDF 就跟着更新，没有就不生成
    });
    console.log(`✓ ${id}  ${String(r.doc?.title || '').slice(0, 30)}`);
    ok++;
  } catch (e) {
    console.log(`✗ ${id}   ${e.message.slice(0, 90)}`);
    fail++;
  }
}
console.log(`\n完成：${ok} 个成功${fail ? `，${fail} 个失败` : ''}`);
void STAGES;
