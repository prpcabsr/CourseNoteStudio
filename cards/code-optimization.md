---
id: code-optimization
kind: code
title: 代码模板：优化与预测
methods: [代码, 优化, 预测]
contest: both
---

## 优化

```python
import pulp
m = pulp.LpProblem("plan", pulp.LpMaximize)
x = [pulp.LpVariable(f"x{i}", lowBound=0) for i in range(n)]
m += pulp.lpSum(c[i] * x[i] for i in range(n))
m += pulp.lpSum(a[i][j] * x[i] for i in range(n)) <= b[j]
m.solve(pulp.PULP_CBC_CMD(msg=0))
print(pulp.LpStatus[m.status], [v.value() for v in x])
```

```python
from scipy.optimize import minimize
res = minimize(f, x0, method="SLSQP", bounds=bnds,
               constraints=[{"type": "ineq", "fun": g}])
assert res.success, res.message      # 一定要检查
```

## 预测

先用最简单模型跑通再谈提升；交叉验证别只在训练集报 $R^2$。

```python
import statsmodels.api as sm
print(sm.OLS(y, sm.add_constant(X)).fit().summary())
```

## 三个坑

1 求解失败没检查（返回的是初始点）；2 目标量级差 1e6 导致小项被忽略（先归一化）；
3 只报最优值不报可行性。
