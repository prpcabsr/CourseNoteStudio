---
id: code-evaluation
kind: code
title: 代码模板：评价与图论
methods: [代码, 评价决策, 图论]
contest: both
---

## 评价（三步，缺一步都扣分）

1 指标同向化 + 归一化（效益型 max，成本型 min）
2 权重：熵权（客观）/ AHP（主观），**两种都算并对比**
3 TOPSIS 贴近度排序

加分：两种权重下排名一致 → 结论稳健；不一致 → 讨论差异来源。
必做：删掉一个指标，看排名是否大幅变化。

## 图论

```python
import networkx as nx
G = nx.from_pandas_edgelist(df, "src", "dst", edge_attr="w")
print(nx.shortest_path(G, s, t, weight="w"))
print(nx.pagerank(G, weight="w"))
```

## 常见坑

成本型指标忘反向；AHP 一致性 CR>0.1 还硬用；重边/自环没处理导致最短路错。
