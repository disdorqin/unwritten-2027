# Friend1 F-J02 生产前山森林：每帧更新成本实测与写入缓存

## 改了什么

`engine-perf/adapters/ridge-forest-impostor.ts`（F-F04 既有候选，默认关 `?perfForestImpostor=1`）：

- 新增相机位姿缓存：位置变化 ≤0.05m 且朝向点积变化 ≤1e-5 时跳过 116 张卡片的实例矩阵重写；
- `stats` 新增 `writes / lastWriteMs / averageWriteMs / maxWriteMs`，用于区分“调用 update 次数”和“真正写矩阵次数”；
- 不新增森林、不改 `forest.placements/blocked/field/road/owner`、不改近景 3D 回退、不删树。

## 实测（真实宿主 `mountProductionRidge().forest`，广场，warm，433/404 帧）

- 修改前：每次 `updateView` 都重写全部 116 张卡（无 skip）。
- 修改后：update 461 次 / 写 139 次（skip ≈70%），平均写 0.050ms、最大一次 0.3ms；整段 433 帧累计写矩阵 ≈7ms（≈0.016ms/帧）。
- 同内容对照：draws 29→3 far batches 隐藏、tris 卡片 232，画面与 3D 臂同内容；本轮 p95 原始数字（66.7/100.0ms still）受机器负载漂移，**不能当作收益**，也不掩盖“更新不是瓶颈”的结论。
- 结论：`forest.updateView` 与卡片写入不是可测帧瓶颈；写入缓存保留为低风险默认关候选，**不宣称性能收益**；F-J02 的“重复森林/零缩放实例”审计仍以 B `46fc0c33` 的 96m 格 LOD 为后续方向，未在本轮重复实现。

## 证据

- `.evidence/engine-perf/ff04-forest-writeguard-ab.json`（完整帧与 stats）
- `.evidence/engine-perf/shots-forest3/forestImpostor-plaza.png`（同机位画面）
- 复现：`node tools/verify-engine-perf-profile.mjs --sites plaza --configs forestImpostor --rounds 2 --steps 24`
- 单测：`node --import tsx tests/town-engine-perf-ridge-forest-impostor.test.ts` 通过。

## 回退

删除本提交中 `ridge-forest-impostor.ts` 的位姿缓存与 stats 字段即可恢复每帧重写；默认关闭，不影响生产路径。
