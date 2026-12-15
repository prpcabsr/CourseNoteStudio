# -*- coding: utf-8 -*-
"""生成「课记 · CourseNote Studio」数智马拉松展示 PPT（v2：分条特色版）。

v2 相对 v1 的改动：
- 去掉所有**原始 LaTeX 源码**（v1 第 5/6 页在 WPS 里会显示 $...$ 文本，像没渲染好）
- 去掉"仿界面卡片"式排版（卡片线条/公式在 WPS 里容易挤成一团）
- 每个特色**分条列点**，一行一条：编号 + 加粗要点 + 说明，行距统一、不重叠
- 全程只用纯文字 + 简单色块，任何 Office/WPS 都能正确显示

用法（用 DSH 自带 python）：
    python build_contest_deck.py
输出：比赛材料/课记-CourseNoteStudio-展示.pptx（10 页）
"""
import os
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR
from pptx.enum.shapes import MSO_SHAPE

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "课记-CourseNoteStudio-展示.pptx")

# ---- 真实数据（改这里即可重生成）----
STATS = {"tasks": 27, "done": 14, "sections": 100, "chars": "17.9 万", "snaps": 253, "tests": 34, "lines": "1.1 万"}

# ---- 配色 ----
NAVY = RGBColor(0x0B, 0x1F, 0x3A)
INK = RGBColor(0x1B, 0x2A, 0x41)
GRAY = RGBColor(0x5B, 0x6B, 0x82)
LIGHT = RGBColor(0xF3, 0xF6, 0xFA)
LINE = RGBColor(0xD8, 0xE0, 0xEA)
CYAN = RGBColor(0x0E, 0x9F, 0xB5)
ORANGE = RGBColor(0xB4, 0x53, 0x09)
AMBER_BG = RGBColor(0xFD, 0xF6, 0xE3)
AMBER_LN = RGBColor(0xF3, 0xDC, 0xB0)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
PALE = RGBColor(0xC7, 0xD7, 0xE8)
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
    text(slide, Inches(0.62), Inches(0.30), Inches(1.2), Inches(0.3), [(f"{no:02d}", 12.5, True, CYAN)])
    text(slide, Inches(0.62), Inches(0.58), Inches(12.1), Inches(0.62), [(title, 26, True, NAVY)])
    if sub:
        text(slide, Inches(0.62), Inches(1.22), Inches(12.1), Inches(0.36), [(sub, 12.5, False, GRAY)])


def footer(slide, n):
    text(slide, Inches(0.62), Inches(7.04), Inches(9), Inches(0.28), [("课记 · CourseNote Studio ｜ 武汉大学数智马拉松", 9.5, False, GRAY)])
    text(slide, Inches(11.9), Inches(7.04), Inches(0.85), Inches(0.28), [(f"{n} / 10", 9.5, False, GRAY)], align=PP_ALIGN.RIGHT)


def rows(slide, x, y, w, h, items, size=13.5, gap=12, start=1, numbered=True):
    """分条列表：编号 + 加粗要点 + 说明。items 为 [(要点, 说明), ...] 或 [str, ...]。"""
    tb = slide.shapes.add_textbox(x, y, w, h)
    tf = tb.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = MSO_ANCHOR.TOP
    tf.margin_left = 0
    tf.margin_right = 0
    tf.margin_top = 0
    tf.margin_bottom = 0
    first = True
    for i, it in enumerate(items):
        lead, detail = (it if isinstance(it, (tuple, list)) else (it, ""))
        p = tf.paragraphs[0] if first else tf.add_paragraph()
        first = False
        p.space_after = Pt(gap)
        p.line_spacing = 1.3
        r = p.add_run()
        r.text = (f"{start + i:02d}   " if numbered else "·   ")
        r.font.size = Pt(size)
        r.font.bold = True
        r.font.name = FONT
        r.font.color.rgb = CYAN
        r2 = p.add_run()
        r2.text = lead
        r2.font.size = Pt(size)
        r2.font.bold = True
        r2.font.name = FONT
        r2.font.color.rgb = NAVY
        if detail:
            r3 = p.add_run()
            r3.text = "  " + detail
            r3.font.size = Pt(size)
            r3.font.bold = False
            r3.font.name = FONT
            r3.font.color.rgb = INK
    return tb


def panel(slide, x, y, w, h, fill=LIGHT, line=LINE):
    return rect(slide, x, y, w, h, fill=fill, line=line, radius=True)


# ---------------------------------------------------------------- 1 封面
s = blank()
rect(s, 0, 0, SW, SH, fill=NAVY)
rect(s, 0, Inches(6.18), SW, Inches(0.05), fill=CYAN)
text(s, Inches(0.9), Inches(1.15), Inches(11.5), Inches(0.4),
     [("武汉大学 · 数智马拉松 参赛作品", 14, False, RGBColor(0x8F, 0xB3, 0xD9))])
text(s, Inches(0.9), Inches(1.72), Inches(11.5), Inches(1.15),
     [("课记 · CourseNote Studio", 46, True, WHITE)])
text(s, Inches(0.9), Inches(2.95), Inches(11.5), Inches(0.6),
     [("会看板书、听得懂讲解的课程笔记智能体", 24, True, RGBColor(0x67, 0xE8, 0xF9))])
text(s, Inches(0.9), Inches(3.72), Inches(11.5), Inches(0.5),
     [("把一整门课的视频，变成完整、可检索、还能出卷子的结构化笔记", 15, False, PALE)])
text(s, Inches(0.9), Inches(4.75), Inches(11.6), Inches(0.5),
     [(f"{STATS['tasks']} 个课程任务 ｜ {STATS['sections']} 节笔记 ｜ {STATS['chars']}字正文 ｜ {STATS['snaps']} 张板书抓拍", 14, False, RGBColor(0xAF, 0xC5, 0xDB))])
text(s, Inches(0.9), Inches(6.45), Inches(11.5), Inches(0.4),
     [("个人独立完成 ｜ 全程本地运行（视频与板书不出本机） ｜ 2026.12", 11.5, False, RGBColor(0x8F, 0xB3, 0xD9))])

# ---------------------------------------------------------------- 2 使用场景 / 痛点
s = blank()
header(s, 2, "使用场景：问题不在「录不到」，而在「看不完、记不全、找不回」")
rows(s, Inches(0.62), Inches(1.95), Inches(12.1), Inches(3.1), [
    ("板书会被擦掉", "老师写满一屏、讲两句就擦。回看要一帧帧找，还得自己拼回完整推导 —— 理科课最要命的部分恰好最先消失。"),
    ("进度条当不了笔记", "两小时的视频没有目录、没有公式、没有例题索引。复习时最典型的动作是：拖进度条，拖到放弃。"),
    ("同类工具只做「语音转文字」", "转写稿里公式和推导糊成一片，定理、例题混在一起，还是要人来重排。"),
], size=13.5, gap=18)
panel(s, Inches(0.62), Inches(4.62), Inches(12.1), Inches(1.25), fill=AMBER_BG, line=AMBER_LN)
text(s, Inches(0.92), Inches(4.80), Inches(11.6), Inches(0.95),
     [("关键判断：板书是知识的主干，而它恰恰是「唯一会消失」的载体。", 15, True, ORANGE),
      ("\n所以本作品把板书当成一等公民：逐帧追踪它、按「块 + 版本」切分它，并以老师最终写下的版本为准。", 11.5, False, INK)], line_spacing=1.3)
text(s, Inches(0.62), Inches(6.15), Inches(12.1), Inches(0.5),
     [("同类产品的差距不在语音识别（这已经很成熟），而在「板书的结构化」—— 这是本作品的全部重心。", 12, False, GRAY)])
footer(s, 2)

# ---------------------------------------------------------------- 3 特色总览
s = blank()
header(s, 3, "六个特色，一句话一个", "全部围绕同一个目标：把板书和讲解变成可复习、可练习的结构化笔记")
rows(s, Inches(0.62), Inches(1.95), Inches(12.1), Inches(4.7), [
    ("逐帧追踪板书", "按「块 + 版本」切分，擦了也留，只认最终版本"),
    ("听得懂讲解", "本地语音识别 + 同音术语纠错（基限→极限、罗朗→洛朗、科西→柯西）"),
    ("公式与例题不丢", "严格排版；半裸公式自动补定界符；例题必记题面与关键步骤"),
    ("从笔记到会做题", "整章做题技巧 + 课程原例题 + 一键让 AI 出同类题"),
    ("随时问 AI", "选中任意一行右键提问，回答出现在右侧窄栏，不打断阅读"),
    ("全程本地、可续跑", "视频与板书不出本机；7 段工序断点续跑；34 个自动化测试"),
], size=14, gap=20)
footer(s, 3)

# ---------------------------------------------------------------- 4 特色① 板书追踪
s = blank()
header(s, 4, "特色 ①：逐帧追踪板书 —— 擦了也不丢，且只认最终版本", "真实课堂：同一块黑板在一节课里会被擦写多次，每一版都进时间线")
rows(s, Inches(0.62), Inches(1.95), Inches(12.1), Inches(3.4), [
    ("怎么判定换代", "相邻抓拍做板面相似度，突变即换代；同时识别「擦掉 / 重写」这一类口头指令。"),
    ("每一代怎么取", "同一代取最后一屏（最完整）；被擦掉的版本保留在时间线里，可回溯老师是怎么想到的。"),
    ("更正优先", "老师更正过的地方只保留正确版本，并在改动处标注「按视频更正」。"),
    ("不猜", "材料不足时明写「以板书最终版本为准」，绝不并列矛盾的两个版本。"),
], size=14, gap=18)
panel(s, Inches(0.62), Inches(5.15), Inches(12.1), Inches(0.95))
text(s, Inches(0.92), Inches(5.29), Inches(11.6), Inches(0.7),
     [("为什么必须这样：没有「块 + 版本」，公式推导就会前后矛盾，也无法判断哪一版才对 —— 而这正是理科笔记最不能错的地方。", 11.5, False, INK)], line_spacing=1.3)
footer(s, 4)

# ---------------------------------------------------------------- 5 特色②③ 听得懂 + 不丢
s = blank()
header(s, 5, "特色 ②③：听得懂讲解，公式和例题一个都不丢")
panel(s, Inches(0.62), Inches(1.85), Inches(5.95), Inches(3.55))
rect(s, Inches(0.62), Inches(1.95), Inches(0.07), Inches(3.35), fill=CYAN)
text(s, Inches(0.95), Inches(2.0), Inches(5.4), Inches(0.4), [("② 听得懂", 16, True, NAVY)])
rows(s, Inches(0.95), Inches(2.55), Inches(5.35), Inches(2.6), [
    "讲稿用本地语音识别转写，不依赖云端",
    "同音错字按上下文自动纠正：基限→极限、单根点→极点、罗朗→洛朗、科西→柯西",
    "术语表可维护，纠错有依据、可回查",
], size=12.5, gap=15, numbered=False)
panel(s, Inches(6.77), Inches(1.85), Inches(5.95), Inches(3.55))
rect(s, Inches(6.77), Inches(1.95), Inches(0.07), Inches(3.35), fill=CYAN)
text(s, Inches(7.10), Inches(2.0), Inches(5.4), Inches(0.4), [("③ 公式与例题不丢", 16, True, NAVY)])
rows(s, Inches(7.10), Inches(2.55), Inches(5.35), Inches(2.6), [
    "公式一律严格排版；识别结果里半裸的公式会自动补定界符并规范化（幂等，有单测守着）",
    "渲染后再自检一遍，漏网的公式会被发现并修复",
    "例题必须完整记录：题号、已知条件、要求算什么、解答关键步骤；不许省成「老师讲了一道例题」，也不许自己编题",
], size=12.5, gap=15, numbered=False)
text(s, Inches(0.62), Inches(5.65), Inches(12.1), Inches(0.4),
     [("这两条决定笔记能不能直接用：听错术语、公式缺一半，复习时就只能重新看视频。", 11.5, False, GRAY)])
footer(s, 5)

# ---------------------------------------------------------------- 6 特色④⑤ 会做题 + 问 AI
s = blank()
header(s, 6, "特色 ④⑤：从「有笔记」到「会做题」，卡住了随时问")
rows(s, Inches(0.62), Inches(1.95), Inches(12.1), Inches(4.6), [
    ("跨讲次勾选", "一章常分好几讲：把多个任务 / 小节圈起来，生成整章「做题技巧手册」。"),
    ("每个套路卡", "什么时候用 → 用什么工具 → 解题步骤 → 常见易错，一样不少。"),
    ("课程原例题", "每个套路都配课程里的例题与解题过程，不是只给答案。"),
    ("AI 出同类题", "一键出 3 道同类题（基础 / 进阶 / 拔高），带答案。"),
    ("组织方式", "按知识逻辑排，不按视频时间排；同一知识点只出现一次，不重复刷屏。"),
    ("问 AI", "读笔记时选中任意一段 → 右键「问 AI」→ 回答出现在右侧窄栏，不打断阅读。"),
], size=14, gap=19)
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
rows(s, Inches(0.62), Inches(4.75), Inches(12.1), Inches(1.4), [
    "两门课实测：《数学物理方法》（留数 / 洛朗 / 伽马函数）与《模拟电子技术》（PN 结 → 放大电路）",
    "板书含被擦版本，时间线可回溯；代码 11,093 行，34 个测试脚本覆盖公式、版式、分页、渲染",
], size=12, gap=10, numbered=False)
panel(s, Inches(0.62), Inches(6.05), Inches(12.1), Inches(0.75))
text(s, Inches(0.95), Inches(6.16), Inches(11.5), Inches(0.5),
     [("可复现：打开程序 → 新建任务贴任意课程链接 → 全程无需手工干预 → 出稿后一键导出打印级 PDF。", 11.5, False, INK)])
footer(s, 7)

# ---------------------------------------------------------------- 8 特色⑥ 可靠性与本地
s = blank()
header(s, 8, "特色 ⑥：全程本地、失败可续跑、结果可验收")
rows(s, Inches(0.62), Inches(1.95), Inches(12.1), Inches(4.4), [
    ("全程本地", "下载、转写、抓帧、渲染都在本机完成；视频与板书不出本机。"),
    ("断点续跑", "7 段工序各自缓存；中断后重启只补没做完的工序，不必从头再来。"),
    ("想重排就重排", "改了提示词可点「重写笔记」，跳过耗时的板书识别直接重排。"),
    ("可验收", "34 个自动化测试覆盖公式、版式、分页、渲染；出稿后一键导出打印级 PDF。"),
    ("改错有复核", "AI 审校改的每一处都再经一次独立复核才会落地，成稿附「按视频更正过的地方」。"),
], size=14, gap=20)
footer(s, 8)

# ---------------------------------------------------------------- 9 个人贡献 / AI / 迭代
s = blank()
header(s, 9, "个人贡献、AI 使用方式与开发迭代")
cols = [
    ("我做了什么", [
        "产品定义：7 段流水线、板书代际模型、「以最终版本为准」",
        "工程实现：Node 端 1.1 万行（服务端/前端/流水线/渲染/测试）",
        "模型接入：本地 VLM、本地 ASR、LLM 提示词与重试策略",
        "质量：34 个自动化测试 + 渲染后自检",
    ], CYAN),
    ("AI 用在哪（逐项可核）", [
        "写代码：大模型辅助生成/重构，人负责方案与 review",
        "看板书：本地视觉模型逐帧描述 → 人定代际/擦除规则",
        "听讲解：本地 ASR + 大模型纠错 → 人维护术语表",
        "写笔记：大模型按时间轴整理 → 人设计提示词与验收",
        "本次 PPT：大模型辅助撰写，数据由程序统计",
    ], ORANGE),
    ("开发迭代", [
        "v1 能跑：下载 → 转写 → 出稿",
        "v2 板书：逐帧 + 代际 / 擦除追踪",
        "v3 质量：公式自愈、渲染自检、分页核对",
        "v4 会做题：套路 / 例题 / AI 出题 / 右键问 AI",
        "v5 打磨：问 AI 侧栏、笔记精简、板书原图只附图型",
    ], NAVY),
]
for i, (t, items, col) in enumerate(cols):
    x = Inches(0.62) + Inches(4.1) * i
    rect(s, x, Inches(1.9), Inches(3.85), Inches(0.42), fill=col, radius=True)
    text(s, x + Inches(0.2), Inches(1.97), Inches(3.4), Inches(0.3), [(t, 12, True, WHITE)])
    rows(s, x, Inches(2.55), Inches(3.75), Inches(3.9), items, size=10, gap=8, numbered=False)
footer(s, 9)

# ---------------------------------------------------------------- 10 展望
s = blank()
rect(s, 0, 0, SW, SH, fill=NAVY)
text(s, Inches(0.9), Inches(0.8), Inches(11.5), Inches(0.4), [("展望", 13, True, CYAN)])
text(s, Inches(0.9), Inches(1.2), Inches(11.5), Inches(0.6), [("一套流水线，多门课程", 30, True, WHITE)])
tb = s.shapes.add_textbox(Inches(0.9), Inches(2.25), Inches(11.5), Inches(2.3))
tf = tb.text_frame
tf.word_wrap = True
tf.margin_left = 0
tf.margin_right = 0
tf.margin_top = 0
tf.margin_bottom = 0
for i, (lead, detail) in enumerate([
    ("今天", "课程笔记 —— 27 个任务 / 100 节 / 253 张板书，套路卡片 + 例题 + 问 AI"),
    ("下一步", "更多学科 —— 同一套流水线：理科、工科课程，讲义 → 套路 → 练习"),
    ("更远", "个人学习基础设施 —— 任何课程、任何资料，私有、本地、可复用"),
]):
    p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
    p.space_after = Pt(14)
    p.line_spacing = 1.45
    r = p.add_run()
    r.text = lead + "    "
    r.font.size = Pt(15)
    r.font.bold = True
    r.font.name = FONT
    r.font.color.rgb = RGBColor(0x67, 0xE8, 0xF9)
    r2 = p.add_run()
    r2.text = detail
    r2.font.size = Pt(15)
    r2.font.name = FONT
    r2.font.color.rgb = PALE
text(s, Inches(0.9), Inches(5.15), Inches(11.4), Inches(0.6),
     [("「不是把视频变成文字，而是把知识变成可用的结构。」", 17, True, RGBColor(0x67, 0xE8, 0xF9))])
text(s, Inches(0.9), Inches(6.15), Inches(11.5), Inches(0.4),
     [("视频与板书不出本机；所有笔记、套路、成稿都留在你自己的硬盘上。", 11.5, False, RGBColor(0x8F, 0xB3, 0xD9))])
text(s, Inches(0.9), Inches(6.85), Inches(11), Inches(0.35), [("课记 · CourseNote Studio ｜ 武汉大学数智马拉松 ｜ 2026.12", 10, False, RGBColor(0x6F, 0x8C, 0xAC))])

try:
    prs.save(OUT)
    print("OK", OUT, "slides:", len(prs.slides))
except PermissionError:
    alt = OUT.replace(".pptx", "-v2.pptx")
    prs.save(alt)
    print("LOCKED（原文件在 WPS 里打开）→ 已另存:", alt, "slides:", len(prs.slides))
