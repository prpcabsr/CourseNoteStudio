# -*- coding: utf-8 -*-
"""生成「课记 · CourseNote Studio」数智马拉松展示 PPT（≤10 页）。

用法（用 DSH 自带 python）：
    python build_contest_deck.py
输出：比赛材料/课记-CourseNoteStudio-展示.pptx

数据来自项目真实统计，不编造：
  27 个任务 / 14 已出稿 / 100 节 / 17.9 万字 / 253 张板书抓拍 / 33 个测试
"""
import os
import sys
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "课记-CourseNoteStudio-展示.pptx")

# ---- 真实数据（改这里即可重生成）----
STATS = {
    "tasks": 27,
    "done": 14,
    "sections": 100,
    "chars": "17.9 万",
    "snaps": 253,
    "tests": 33,
    "lines": "1.1 万",
    "kb_chunks": 541,   # 知识库实测入库段数
    "kb_query": "留数定理 无穷远点的留数怎么算",
}

# ---- 配色 ----
NAVY = RGBColor(0x0B, 0x1F, 0x3A)
INK = RGBColor(0x1B, 0x2A, 0x41)
GRAY = RGBColor(0x5B, 0x6B, 0x82)
LIGHT = RGBColor(0xF3, 0xF6, 0xFA)
LINE = RGBColor(0xD8, 0xE0, 0xEA)
CYAN = RGBColor(0x0E, 0x9F, 0xB5)
ORANGE = RGBColor(0xD9, 0x77, 0x06)
RED = RGBColor(0xB9, 0x1C, 0x1C)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
FONT = "微软雅黑"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
SW, SH = prs.slide_width, prs.slide_height


def blank():
    return prs.slides.add_slide(prs.slide_layouts[6])


def rect(slide, x, y, w, h, fill=None, line=None, radius=False, shape=MSO_SHAPE.ROUNDED_RECTANGLE):
    s = slide.shapes.add_shape(shape if radius else MSO_SHAPE.RECTANGLE, x, y, w, h)
    if fill is None:
        s.fill.background()
    else:
        s.fill.solid()
        s.fill.fore_color.rgb = fill
    if line is None:
        s.line.fill.background()
    else:
        s.line.color.rgb = line
        s.line.width = Pt(1)
    s.shadow.inherit = False
    return s


def text(slide, x, y, w, h, runs, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, line_spacing=1.25):
    """runs: [(text, size, bold, color), ...] 都放同一段；\n 换段落。"""
    tb = slide.shapes.add_textbox(x, y, w, h)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    first = True
    for item in runs:
        t, size, bold, color = item
        for i, line in enumerate(str(t).split("\n")):
            p = tf.paragraphs[0] if (first and i == 0) else tf.add_paragraph()
            p.alignment = align
            p.line_spacing = line_spacing
            r = p.add_run()
            r.text = line
            r.font.size = Pt(size)
            r.font.bold = bold
            r.font.name = FONT
            r.font.color.rgb = color
        first = False
    return tb


def header(slide, no, title, sub=""):
    rect(slide, 0, 0, SW, Inches(0.06), fill=CYAN)
    text(slide, Inches(0.62), Inches(0.34), Inches(11.6), Inches(0.5),
         [(f"{no:02d}", 13, True, CYAN)])
    text(slide, Inches(0.62), Inches(0.62), Inches(11.9), Inches(0.62),
         [(title, 27, True, NAVY)])
    if sub:
        text(slide, Inches(0.62), Inches(1.24), Inches(11.9), Inches(0.4),
             [(sub, 13, False, GRAY)])


def footer(slide, n):
    text(slide, Inches(0.62), Inches(7.02), Inches(9), Inches(0.3),
         [("课记 · CourseNote Studio ｜ 武汉大学数智马拉松", 9.5, False, GRAY)])
    text(slide, Inches(11.9), Inches(7.02), Inches(0.9), Inches(0.3),
         [(f"{n} / 10", 9.5, False, GRAY)], align=PP_ALIGN.RIGHT)


def bullets(slide, x, y, w, h, items, size=14.5, gap=8, marker="·", color=INK):
    tb = slide.shapes.add_textbox(x, y, w, h)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.margin_left = 0
    tf.margin_right = 0
    first = True
    for it in items:
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.space_after = Pt(gap)
        p.line_spacing = 1.3
        r = p.add_run()
        r.text = f"{marker} {it}"
        r.font.size = Pt(size)
        r.font.name = FONT
        r.font.color.rgb = color
    return tb


# ---------------------------------------------------------------- 1 封面
s = blank()
rect(s, 0, 0, SW, SH, fill=NAVY)
rect(s, 0, Inches(6.18), SW, Inches(0.05), fill=CYAN)
text(s, Inches(0.9), Inches(1.5), Inches(11.5), Inches(0.5),
     [("武汉大学 · 数智马拉松 参赛作品", 14, False, RGBColor(0x8F, 0xB3, 0xD9))])
text(s, Inches(0.9), Inches(2.05), Inches(11.5), Inches(1.1),
     [("课记 · CourseNote Studio", 46, True, WHITE)])
text(s, Inches(0.9), Inches(3.25), Inches(11.5), Inches(1.4),
     [("会看板书、听得懂讲解的课程笔记智能体", 24, True, RGBColor(0x67, 0xE8, 0xF9)),
      ("\n把一整门课的视频，变成完整、可检索、还能出卷子的结构化笔记", 15, False, RGBColor(0xC7, 0xD7, 0xE8))])
# 三个数字
for i, (big, small) in enumerate([("27", "个课程任务已跑通"), ("253", "张板书逐帧追踪"), ("17.9 万", "字结构化笔记正文")]):
    x = Inches(0.9) + Inches(3.9) * i
    rect(s, x, Inches(4.85), Inches(3.5), Inches(0.95), fill=RGBColor(0x14, 0x2E, 0x52), line=RGBColor(0x27, 0x4A, 0x75), radius=True)
    text(s, x + Inches(0.24), Inches(4.95), Inches(3.1), Inches(0.4), [(big, 20, True, CYAN)])
    text(s, x + Inches(0.24), Inches(5.34), Inches(3.1), Inches(0.3), [(small, 10.5, False, RGBColor(0xAF, 0xC5, 0xDB))])
text(s, Inches(0.9), Inches(6.35), Inches(11), Inches(0.4),
     [("个人独立完成 ｜ 全程本地运行（视频与板书不出本机）｜ 2026.12", 12, False, RGBColor(0x8F, 0xB3, 0xD9))])

# ---------------------------------------------------------------- 2 痛点
s = blank()
header(s, 2, "使用场景：问题不在「录不到」，而在「看不完、记不全、找不回」")
cards = [
    ("板书会被擦掉", "老师写满一屏、讲两句就擦。视频回看要一帧帧找，还得自己拼回完整推导 —— 理科课最要命的部分恰好最先消失。"),
    ("进度条当不了笔记", "两小时的视频没有目录、没有公式、没有例题索引。复习时最典型的动作是：拖进度条，拖到放弃。"),
    ("市面上只做「语音转文字」", "转写稿里公式全是乱的（\\int_{-\\infty}^{+\\infty} 变成 int 无穷），定理和例题糊成一片，还是要人来重排。"),
]
for i, (t, d) in enumerate(cards):
    x = Inches(0.62) + Inches(4.1) * i
    rect(s, x, Inches(1.95), Inches(3.85), Inches(2.05), fill=LIGHT, line=LINE, radius=True)
    text(s, x + Inches(0.26), Inches(2.14), Inches(3.35), Inches(0.4), [(t, 15, True, NAVY)])
    text(s, x + Inches(0.26), Inches(2.6), Inches(3.35), Inches(1.3), [(d, 11.5, False, INK)], line_spacing=1.35)
rect(s, Inches(0.62), Inches(4.25), Inches(12.1), Inches(1.15), fill=RGBColor(0xFE, 0xF7, 0xE8), line=RGBColor(0xF3, 0xDC, 0xB0), radius=True)
text(s, Inches(0.9), Inches(4.45), Inches(11.5), Inches(0.8),
     [("关键判断：板书是知识的主干，而它恰恰是「唯一会消失」的载体。", 15, True, ORANGE),
      ("\n所以本作品把板书当成一等公民：逐帧追踪它、按「块 + 版本」切分它、并以老师最终写下的版本为准。", 11.5, False, INK)])
text(s, Inches(0.62), Inches(5.72), Inches(12), Inches(0.9),
     [("同类产品的差距不在语音识别（这已经很成熟），而在「板书的结构化」—— 这是本作品的全部重心。", 12, False, GRAY)])
footer(s, 2)

# ---------------------------------------------------------------- 3 方案总览
s = blank()
header(s, 3, "方案总览：7 段流水线，每一步都可单独重跑")
steps = [("① 取流", "视频下载\n/ 本地拖入"), ("② 听", "本地语音识别\n+sherpa-onnx"), ("③ 看", "逐帧抓拍\n+本地视觉模型"),
         ("④ 读", "板书代际\n/擦除判定"), ("⑤ 想", "讲稿×板书\n时间轴对齐"), ("⑥ 校", "大模型审校\n数学错误"), ("⑦ 出稿", "KaTeX 渲染\n→ 打印级 PDF")]
w = Inches(1.62)
gap = Inches(0.145)
for i, (t, d) in enumerate(steps):
    x = Inches(0.62) + (w + gap) * i
    rect(s, x, Inches(2.1), w, Inches(1.5), fill=NAVY if i in (2, 3, 4) else RGBColor(0x1E, 0x33, 0x52), radius=True)
    text(s, x + Inches(0.14), Inches(2.24), w - Inches(0.2), Inches(0.35), [(t, 13.5, True, CYAN)])
    text(s, x + Inches(0.14), Inches(2.65), w - Inches(0.2), Inches(0.8), [(d, 10, False, RGBColor(0xD3, 0xDF, 0xEC))], line_spacing=1.2)
    if i < len(steps) - 1:
        text(s, x + w - Inches(0.02), Inches(2.62), Inches(0.2), Inches(0.4), [("›", 16, True, CYAN)])
text(s, Inches(0.62), Inches(3.85), Inches(12), Inches(0.4),
     [("深色三步是本作品的差异点：把「板书」从图片变成可推理的结构（块 → 版本 → 事实）", 11.5, False, GRAY)])
bullets(s, Inches(0.62), Inches(4.35), Inches(5.9), Inches(2.2), [
    "全程本地：下载 / 转写 / 抓帧 / 渲染都在本机；只有「整理成笔记」调用用户自备的大模型 Key",
    "零构建前端 + Node 24 ESM，无外部服务依赖，双击启动",
    "每一步都有断点与缓存：失败可单步重跑，不必从头再来",
], size=12.5)
bullets(s, Inches(6.9), Inches(4.35), Inches(5.9), Inches(2.2), [
    "板书代际：同一块黑板被擦写多次 → 按「代」切分，保留被擦内容",
    "「以最终版本为准」：老师更正过的地方，只留正确版本并标注",
    "公式硬化：裸 LaTeX 自动补定界符（幂等），KaTeX 渲染后自检",
], size=12.5)
footer(s, 3)

# ---------------------------------------------------------------- 4 板书追踪
s = blank()
header(s, 4, "核心功能 ①：板书逐帧追踪 —— 擦了也不丢，且只认最终版本", "真实课堂：同一块黑板在一节课里被擦了 3 次，每一版都进了时间线")
rows = [("第 1 版", "定义 + 前提条件", "被擦（保留在时间线）", GRAY),
        ("第 2 版", "推导过程（含一处写错）", "被擦 + 口头更正", GRAY),
        ("第 3 版", "最终结论（正确版）", "进笔记正文", CYAN)]
for i, (a, b, c, col) in enumerate(rows):
    y = Inches(1.95) + Inches(0.62) * i
    rect(s, Inches(0.62), y, Inches(1.3), Inches(0.5), fill=LIGHT, line=LINE, radius=True)
    text(s, Inches(0.75), y + Inches(0.13), Inches(1.1), Inches(0.3), [(a, 11, True, NAVY)])
    text(s, Inches(2.05), y + Inches(0.13), Inches(3.4), Inches(0.3), [(b, 11.5, False, INK)])
    text(s, Inches(5.55), y + Inches(0.13), Inches(3.2), Inches(0.3), [(c, 11.5, True, col)])
rect(s, Inches(9.0), Inches(1.9), Inches(3.75), Inches(2.0), fill=RGBColor(0xEF, 0xF8, 0xFA), line=RGBColor(0xB6, 0xE0, 0xE8), radius=True)
text(s, Inches(9.2), Inches(2.05), Inches(3.4), Inches(1.7),
     [("怎么判定「擦了」", 12.5, True, CYAN),
      ("\n· 相邻抓拍做板面相似度，突变即换代\n· 识别“擦掉/重写”类口头指令\n· 同一代取最后一屏（最完整）", 10.5, False, INK)], line_spacing=1.3)
text(s, Inches(0.62), Inches(3.95), Inches(8.3), Inches(0.4), [("为什么必须这样：没有「块+版本」，公式推导就会前后矛盾，且无法判断哪一版才对。", 11.5, False, GRAY)])
for i, t in enumerate(["① 板书是骨架：公式、定理、例题步骤一律以板书为准", "② 擦除不是丢失：被擦版本进时间线，可回溯老师怎么想到的", "③ 更正优先：材料里给出「★老师曾更正」清单，逐条落实", "④ 不猜：材料不足时明写「以板书最终版本为准」，不并列矛盾版本"]):
    y = Inches(4.45) + Inches(0.52) * i
    rect(s, Inches(0.62), y, Inches(0.34), Inches(0.34), fill=CYAN, radius=True)
    text(s, Inches(0.7), y + Inches(0.06), Inches(0.3), Inches(0.25), [("✓", 10, True, WHITE)])
    text(s, Inches(1.12), y + Inches(0.02), Inches(11.4), Inches(0.4), [(t, 12, False, INK)])
footer(s, 4)

# ---------------------------------------------------------------- 5 听得懂 + 想得深
s = blank()
header(s, 5, "核心功能 ②：听得懂（术语纠错）＋ 想得深（例题与公式不缺）")
rect(s, Inches(0.62), Inches(1.95), Inches(5.95), Inches(2.55), fill=LIGHT, line=LINE, radius=True)
text(s, Inches(0.85), Inches(2.1), Inches(5.5), Inches(0.35), [("术语纠错：把同音错字改正", 13.5, True, NAVY)])
fixes = [("基限", "极限"), ("单根点", "极点"), ("罗朗", "洛朗"), ("科西", "柯西"), ("留数定理／留数定律", "留数定理")]
for i, (a, b) in enumerate(fixes):
    y = Inches(2.55) + Inches(0.36) * i
    text(s, Inches(0.9), y, Inches(2.4), Inches(0.3), [(a, 11, False, RED)])
    text(s, Inches(2.5), y, Inches(0.5), Inches(0.3), [("→", 11, True, GRAY)])
    text(s, Inches(2.75), y, Inches(2.0), Inches(0.3), [(b, 11, True, CYAN)])
    text(s, Inches(4.3), y, Inches(2.1), Inches(0.3), [("（按上下文自动判定）", 9, False, GRAY)])
rect(s, Inches(6.75), Inches(1.95), Inches(5.95), Inches(2.55), fill=LIGHT, line=LINE, radius=True)
text(s, Inches(6.98), Inches(2.1), Inches(5.5), Inches(0.35), [("公式硬化：一个符号都不许裸着", 13.5, True, NAVY)])
text(s, Inches(6.98), Inches(2.55), Inches(5.4), Inches(0.9),
     [("识别结果常把公式写成半裸状态：", 10.5, False, GRAY),
      ("C_{-1}、e^{1/z}、lim_{r→0}", 11.5, True, RED),
      ("→ 自动补定界符 + 规范化 → ", 10.5, False, GRAY),
      ("$C_{-1}$、$e^{1/z}$、$\\lim_{r\\to 0}$", 11.5, True, CYAN)], line_spacing=1.35)
text(s, Inches(6.98), Inches(3.55), Inches(5.4), Inches(0.8),
     [("幂等修复：同一段重复处理不会越修越坏（有单测守着）；渲染后再自检一遍，漏网的公式会被发现。", 10.5, False, INK)], line_spacing=1.3)
rect(s, Inches(0.62), Inches(4.7), Inches(12.08), Inches(1.65), fill=RGBColor(0xEF, 0xF8, 0xFA), line=RGBColor(0xB6, 0xE0, 0xE8), radius=True)
text(s, Inches(0.88), Inches(4.86), Inches(11.6), Inches(1.35),
     [("例题必须完整记录（这是笔记里最值钱的部分）", 13, True, CYAN),
      ("\n题号、已知条件、要求算什么 —— 全部写出来；老师随堂举的例子同样算例题；解答保留关键步骤。", 11, False, INK),
      ("\n不允许把题面省略成「老师讲了一道例题」，也不允许自己编题。", 11, True, ORANGE)], line_spacing=1.35)
footer(s, 5)

# ---------------------------------------------------------------- 6 会做题
s = blank()
header(s, 6, "核心功能 ③：从「有笔记」到「会做题」", "跨讲次勾选 → 整章做题技巧手册：套路卡片 + 课程原例题 + AI 出同类题")
rect(s, Inches(0.62), Inches(1.9), Inches(7.55), Inches(4.8), fill=WHITE, line=LINE, radius=True)
text(s, Inches(0.88), Inches(2.02), Inches(7.0), Inches(0.35), [("套路 3 ｜ 实轴有单极点：小圆弧引理", 14, True, NAVY)])
text(s, Inches(0.88), Inches(2.40), Inches(7.0), Inches(0.4),
     [("什么条件：", 10, True, GRAY), ("$f(z)e^{ipz}$ 在实轴上有单极点（如 $e^{iz}/z$ 在 $z=0$）", 10, False, INK)], line_spacing=1.2)
text(s, Inches(0.88), Inches(2.84), Inches(7.0), Inches(0.4),
     [("用哪个工具：", 10, True, GRAY), ("$\\lim_{r\\to0}\\int_{C_r}f\\,dz=i(\\theta_2-\\theta_1)\\operatorname{Res}_{z=a}f$", 10, False, INK)], line_spacing=1.2)
text(s, Inches(0.88), Inches(3.30), Inches(7.0), Inches(0.3), [("解题步骤", 10.5, True, GRAY)])
for i, t in enumerate(["1. 实轴单极点处作小圆弧绕开（常取上半平面小圆弧）", "2. 围道内只含上半平面奇点，用留数定理", "3. 小圆弧贡献：上半圆弧为 $i\\pi\\operatorname{Res}$，顺时针为 $-i\\pi\\operatorname{Res}$"]):
    text(s, Inches(0.95), Inches(3.58) + Inches(0.30) * i, Inches(7.0), Inches(0.28), [(t, 9.5, False, INK)])
rect(s, Inches(0.88), Inches(4.55), Inches(7.0), Inches(1.28), fill=RGBColor(0xFE, 0xF7, 0xE8), line=RGBColor(0xF3, 0xDC, 0xB0), radius=True)
text(s, Inches(1.05), Inches(4.66), Inches(6.7), Inches(1.05),
     [("课程里的例题与解题过程", 10.5, True, ORANGE),
      ("\n题目｜计算 $\\int_0^{2\\pi}\\frac{d\\theta}{1+a\\cos\\theta}\\ (|a|<1)$", 9, False, INK),
      ("\n解题过程｜$z=e^{i\\theta}$ 化单位圆 → 两根之积为 1，取圆内一根 → 求留数 → $\\frac{2\\pi}{\\sqrt{1-a^2}}$", 9, False, INK)], line_spacing=1.2)
rect(s, Inches(0.88), Inches(5.98), Inches(2.1), Inches(0.42), fill=CYAN, radius=True)
text(s, Inches(1.0), Inches(6.08), Inches(2.0), Inches(0.3), [("AI 出类似题目", 10.5, True, WHITE)])
bullets(s, Inches(8.5), Inches(1.95), Inches(4.3), Inches(4.6), [
    "套路按「知识逻辑」排，不按视频时间排",
    "每个套路配课程原例题 + 解题过程（不是只给答案）",
    "一键让 AI 出 3 道同类题（基础/进阶/拔高），带答案",
    "删掉重复内容：同一知识点只出现一次",
    "整套手册可存、可删、可下载 Markdown",
    "读笔记时选中任意一段 → 右键「问 AI」→ 右侧窄栏回答，不打断阅读",
], size=11.5)
footer(s, 6)

# ---------------------------------------------------------------- 7 运行效果
s = blank()
header(s, 7, "运行效果：这些数字来自真实跑过的任务，不是演示样例")
metrics = [(str(STATS["tasks"]), "课程任务已跑通"), (str(STATS["done"]), "已完成出稿"), (str(STATS["sections"]), "个笔记小节"),
           (STATS["chars"], "字结构化正文"), (str(STATS["snaps"]), "张板书逐帧抓拍"), (str(STATS["tests"]), "个自动化测试")]
for i, (big, small) in enumerate(metrics):
    col, row = i % 3, i // 3
    x = Inches(0.62) + Inches(4.1) * col
    y = Inches(1.9) + Inches(1.32) * row
    rect(s, x, y, Inches(3.85), Inches(1.12), fill=LIGHT, line=LINE, radius=True)
    text(s, x + Inches(0.24), y + Inches(0.16), Inches(3.3), Inches(0.5), [(big, 26, True, CYAN)])
    text(s, x + Inches(0.24), y + Inches(0.72), Inches(3.3), Inches(0.3), [(small, 10.5, False, GRAY)])
bullets(s, Inches(0.62), Inches(4.7), Inches(5.9), Inches(2.0), [
    "两门课实测：《数学物理方法》（留数/洛朗/伽马函数）、《模拟电子技术》（PN 结 → 放大电路）",
    "板书 253 张：含被擦版本，时间线可回溯",
    "代码 11,093 行、33 个测试脚本，覆盖公式、版式、分页、渲染",
], size=11.5)
rect(s, Inches(6.9), Inches(4.7), Inches(5.8), Inches(1.95), fill=RGBColor(0xEF, 0xF8, 0xFA), line=RGBColor(0xB6, 0xE0, 0xE8), radius=True)
text(s, Inches(7.14), Inches(4.86), Inches(5.35), Inches(1.65),
     [("可复现的验收方式", 12.5, True, CYAN),
      ("\n· 打开程序 → 新建任务贴任意课程链接 → 全程无需手工干预\n· 出稿后点「导出 PDF」，得到打印级 PDF（A4 / 米黄横线纸可选）\n· 33 个测试可一键跑：npm run test:ui / test:render / …", 10.5, False, INK)], line_spacing=1.3)
footer(s, 7)

# ---------------------------------------------------------------- 8 OceanBase 数据层
s = blank()
header(s, 8, "数据层：接入 OceanBase 系向量库（seekdb），从「单段问答」到「全库问答」")
layers = [("笔记 / 做题技巧", "100 节 · 17.9 万字", LIGHT, NAVY),
          ("切片 + 本地向量化", "字符 n-gram → 384 维（无需外部 embedding 服务）", LIGHT, NAVY),
          ("seekdb（OceanBase 系）", "嵌入式运行 · 向量索引 · 无需 Docker", RGBColor(0xE7, 0xF4, 0xF7), CYAN),
          ("问 AI / 检索", "先召回全库最相关片段 → 再交给大模型", LIGHT, NAVY)]
for i, (t, d, fill, col) in enumerate(layers):
    y = Inches(1.9) + Inches(0.86) * i
    rect(s, Inches(0.62), y, Inches(6.6), Inches(0.7), fill=fill, line=LINE, radius=True)
    text(s, Inches(0.86), y + Inches(0.08), Inches(6.1), Inches(0.28), [(t, 11.5, True, col)])
    text(s, Inches(0.86), y + Inches(0.36), Inches(6.1), Inches(0.26), [(d, 9.5, False, GRAY)])
    if i < len(layers) - 1:
        text(s, Inches(3.7), y + Inches(0.68), Inches(0.4), Inches(0.2), [("▼", 8, True, GRAY)])
kb_rows = [
    ("为什么用库里做检索", "笔记是「你自己的私有语料」，检索必须本地；向量索引比关键词更能扛同义改写"),
    ("为什么选 seekdb", "OceanBase 系的单机/嵌入式向量库：pip 装即可跑，比赛演示不需要 Docker 与网络"),
    ("换来什么", "问一道题时，模型能看到你「所有笔记」里最相关的几段，而不是只有选中的那一段"),
    ("往哪走", "同一套检索层换数据集 = 数模题库（真题/解法/代码），见可行性分析"),
]
for i, (t, d) in enumerate(kb_rows):
    y = Inches(1.9) + Inches(1.16) * i
    rect(s, Inches(7.55), y, Inches(5.15), Inches(1.02), fill=LIGHT, line=LINE, radius=True)
    text(s, Inches(7.76), y + Inches(0.1), Inches(4.75), Inches(0.3), [(t, 11, True, NAVY)])
    text(s, Inches(7.76), y + Inches(0.4), Inches(4.75), Inches(0.55), [(d, 9.5, False, INK)], line_spacing=1.25)
if STATS.get("kb_chunks"):
    text(s, Inches(0.62), Inches(6.55), Inches(12.2), Inches(0.4),
         [(f"实测：{STATS['kb_chunks']} 段笔记入库（0.87 秒）；检索「{STATS['kb_query']}」命中 29.29 第 2 节「无穷远点的留数」，并作为上下文注入问 AI。", 9.5, True, CYAN)])
else:
    text(s, Inches(0.62), Inches(6.35), Inches(12), Inches(0.4),
         [("实现方式：pyseekdb 嵌入式客户端（项目自带 .kb-venv，不污染系统 Python）；检索失败自动降级，不影响主流程。", 10.5, False, GRAY)])
footer(s, 8)

# ---------------------------------------------------------------- 9 个人贡献 / AI / 迭代
s = blank()
header(s, 9, "个人贡献、AI 使用方式与开发迭代")
cols = [
    ("我做了什么", ["产品定义：7 段流水线、板书代际模型、「以最终版本为准」", "工程实现：Node 1.1 万行（服务端/前端/流水线/渲染/测试）", "模型接入：本地 VLM、本地 ASR、LLM 提示词与重试策略", "数据层：OceanBase 侧向量检索与 AI 函数实现（AI_EMBED / AI_COMPLETE / AI_RERANK、AI MODEL DDL、OLLAMA provider、max_concurrency）", "质量：33 个自动化测试 + 渲染后自检"], CYAN),
    ("AI 用在哪（逐项可核）", ["写代码：大模型辅助生成/重构，人负责方案与 review", "看板书：本地视觉模型逐帧描述 → 人设计代际/擦除规则", "听讲解：本地 ASR + 大模型纠错 → 人维护术语表", "写笔记：大模型按时间轴整理 → 人设计提示词与验收", "本次 PPT 文案：大模型辅助撰写，数据由程序统计核对"], ORANGE),
    ("开发迭代", ["v1 能跑：下载→转写→出稿", "v2 板书：逐帧 + 代际/擦除追踪", "v3 质量：公式自愈、渲染自检、分页核对", "v4 会做题：套路/例题/AI 出题/右键问 AI", "v5 知识库：seekdb 向量检索接入（本次）"], NAVY),
]
for i, (t, items, col) in enumerate(cols):
    x = Inches(0.62) + Inches(4.1) * i
    rect(s, x, Inches(1.9), Inches(3.85), Inches(0.42), fill=col, radius=True)
    text(s, x + Inches(0.2), Inches(1.97), Inches(3.4), Inches(0.3), [(t, 12, True, WHITE)])
    bullets(s, x, Inches(2.48), Inches(3.7), Inches(4.1), items, size=10, gap=7, marker="·")
footer(s, 9)

# ---------------------------------------------------------------- 10 展望
s = blank()
rect(s, 0, 0, SW, SH, fill=NAVY)
text(s, Inches(0.9), Inches(0.85), Inches(11.5), Inches(0.5), [("展望", 13, True, CYAN)])
text(s, Inches(0.9), Inches(1.25), Inches(11.5), Inches(0.6), [("一套底座，多套数据集", 30, True, WHITE)])
text(s, Inches(0.9), Inches(2.15), Inches(11.4), Inches(0.5),
     [("课程笔记是这个知识库的第一个数据集；同样的「切片 → 向量 → 检索 → 交给模型」可以复用到任何学科资料。", 13, False, RGBColor(0xC7, 0xD7, 0xE8))])
boxes = [("今天", "课程笔记库", "27 个任务 / 100 节 / 253 张板书\n套路卡片 + 例题 + 问 AI"),
         ("下一步", "数模题库", "真题 · 解法 · 可运行代码 · 论文骨架\n同一套检索层，换数据集"),
         ("更远", "个人知识基础设施", "任何课程、任何资料\n私有、本地、可检索、可复用")]
for i, (tag, t, d) in enumerate(boxes):
    x = Inches(0.9) + Inches(3.95) * i
    rect(s, x, Inches(2.95), Inches(3.6), Inches(1.85), fill=RGBColor(0x14, 0x2E, 0x52), line=RGBColor(0x27, 0x4A, 0x75), radius=True)
    text(s, x + Inches(0.24), Inches(3.08), Inches(3.1), Inches(0.3), [(tag, 10, True, CYAN)])
    text(s, x + Inches(0.24), Inches(3.38), Inches(3.1), Inches(0.35), [(t, 14, True, WHITE)])
    text(s, x + Inches(0.24), Inches(3.8), Inches(3.1), Inches(0.85), [(d, 9.5, False, RGBColor(0xAF, 0xC5, 0xDB))], line_spacing=1.3)
text(s, Inches(0.9), Inches(5.35), Inches(11.4), Inches(1.2),
     [("「不是把视频变成文字，而是把知识变成可用的结构。」", 17, True, RGBColor(0x67, 0xE8, 0xF9)),
      ("\n\n视频与板书不出本机；所有笔记、套路、索引都留在你自己的硬盘上。", 11.5, False, RGBColor(0x8F, 0xB3, 0xD9))], line_spacing=1.35)
text(s, Inches(0.9), Inches(6.85), Inches(11), Inches(0.35), [("课记 · CourseNote Studio ｜ 武汉大学数智马拉松 ｜ 2026.12", 10, False, RGBColor(0x6F, 0x8C, 0xAC))])

prs.save(OUT)
print("OK", OUT, "slides:", len(prs.slides))
