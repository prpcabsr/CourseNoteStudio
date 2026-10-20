// 板书配图的判断规则：只给"文字表达不了"的板书配原图。
//
// 用户明确要求：成稿预览里不要出现普通板书的截图（那些已经被识别成文字了，再贴图纯属重复、
// 还把页面撑爆）；只有电路图、示意图、坐标曲线这类**画出来的**内容才贴原图
// （因为让模型"重画电路图"必然出错，原图才可靠）。
// 用法：node tests/figure-check.mjs
import fs from 'node:fs';
import { looksLikeFigureImage } from '../app/lib/fusion.mjs';

let bad = 0;
const say = (ok, name) => {
  if (!ok) bad++;
  console.log(`${ok ? '✓' : '✗'} ${name}`);
};

const s = (text, title = '', layout = '') => ({ ocr: { text, title, layout } });

// 1) 真正带图的板书 → 要贴图
say(looksLikeFigureImage(s('画了共射极放大电路的电路图，标出输入输出阻抗')), '电路图板书 → 贴原图');
say(looksLikeFigureImage(s('左边是三极管的符号，右边是等效电路')), '元件符号 + 等效电路 → 贴原图');
say(looksLikeFigureImage(s('给出输入输出特性曲线，横轴是 Uce，纵轴是 Ic')), '坐标曲线 → 贴原图');
say(looksLikeFigureImage(s('如图所示，梯形截面绕轴旋转', '旋转体的几何图')), '几何图 → 贴原图');
say(looksLikeFigureImage(s('下面画了系统的方框图')), '框图 → 贴原图');
say(looksLikeFigureImage(s('图中箭头表示电流方向')), '箭头/连线 → 贴原图');

// 2) 纯文字/纯公式的板书 → 不贴图（这就是用户抱怨的那种）
say(!looksLikeFigureImage(s('罗朗定理：在环域内解析的函数可展开为罗朗级数，系数由积分给出')), '纯公式推导板书 → 不贴图');
say(!looksLikeFigureImage(s('定义：设 f(z) 在区域 D 内解析', '解析函数')), '纯定义板书 → 不贴图');
say(!looksLikeFigureImage(s('这节课讲电路的基本概念', '', '')), '只是文字里提到"电路" → 不贴图（不能误判）');
say(!looksLikeFigureImage(s('板书纯文字，没有图')), '明确写了"没有图" → 不贴图');
say(!looksLikeFigureImage(s('', '', '')), '描述为空 → 不贴图');

// 3) pickImages 必须真的用了这个判断（防止以后被改回去）
const fusion = fs.readFileSync('app/lib/fusion.mjs', 'utf8');
say(/function pickImages\(w, max = 4, figuresOnly = true\)/.test(fusion), 'pickImages 带 figuresOnly 开关');
say(/figuresOnly[\s\S]{0,200}looksLikeFigureImage/.test(fusion), 'figuresOnly 打开时只挑图型板书');
say(/pickImages\(w, 4, \!\!cfg\?\.output\?\.includeBoardImages\)/.test(fusion), '调用处把"板书原图"开关接上了');

// 4) 默认必须是关的（用户的第一句要求：成稿预览里不要图片）
const cfg = fs.readFileSync('app/lib/config.mjs', 'utf8');
say(/includeBoardImages: false/.test(cfg), '默认不附板书图（成稿预览保持干净）');

console.log(bad ? `\n✗ ${bad} 项失败` : '\n✓ 板书配图规则检查通过');
process.exit(bad ? 1 : 0);
