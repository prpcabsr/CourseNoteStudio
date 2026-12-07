# problems/ —— 数模题库（数据源）

这个目录是**知识库中「题库」的数据源**：一道题一个 Markdown 文件，`kb.py` 读取后写进 seekdb 的
`cns_problems` 集合。**它进版本库**（不在 `.gitignore` 里），所以题库是资产、可回溯。

方法论 / 代码模板卡片不在这里，在 `cards/`（写作规范 4 张 + 代码模板 2 张）。

## 文件命名

```
problems/cumcm-2023-C.md    # 国赛 2023 C
problems/mcm-2024-A.md      # 美赛 MCM 2024 A
problems/icm-2024-D.md      # 美赛 ICM 2024 D
```

前缀必须是 `cumcm` / `mcm` / `icm`（国赛与美赛有同号题，前缀是主键的一部分）。

## 文件格式

```markdown
---
year: 2023
code: C
contest: CUMCM             # CUMCM / MCM / ICM
title: 蔬菜类商品的自动定价与补货决策
level: 本科                 # 国赛用；美赛留空
methods: [需求预测, 定价优化, 规划]     # 方法族，检索与过滤都靠它
tags: [销量相关, 损耗, 品类]
status: meta-only           # meta-only（只有元数据）| text-ready（题面已补）
source: http://www.mcm.edu.cn
---

## 题目原文

（从官网 PDF 粘过来）
```

**字段是硬约定**：`kb.py` 就按这些键读，改名字会导致该题被跳过。

## 两个状态

| status | 入库内容 | 检索效果 |
|---|---|---|
| `meta-only`（默认） | 只入一条「标题 + 方法族 + 标签」的元数据块 | 能按题型/方法族找到这题，但看不懂题面细节 |
| `text-ready` | 元数据块 + **题面全文切片** | 能按题目里的具体条件检索（推荐补全） |

> 补题面的流程：粘文本 → 把 `status` 改成 `text-ready` → `npm run kb:ingest:problems`。

## 当前覆盖

| 赛事 | 年份 | 题号 | 数量 |
|---|---|---|---|
| 国赛 CUMCM | 2016–2025 | A/B/C | 30 |
| 美赛 MCM | 2016–2025 | A/B/C | 30 |
| 美赛 ICM | 2016–2025 | D/E/F | 30 |

合计 **90 道**（`npm run kb:taxonomy` 看分布）。题名据公开整理，**以 COMAP / CUMCM 原题为准**。

## 版权

真题题面版权归全国大学生数学建模竞赛组委会。这里的用途是**个人学习与备赛**；
不要把整库题面公开发布或商用。优秀论文**不要整篇复制**进来，只抽结构骨架与图表清单。
