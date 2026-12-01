# 3.3 F-F04 前山森林远景替身图证（候选，默认关闭）

- 源基线：lane-friend `f4ee787f`（父 `c0996e6a`），总控集成参考 `1a1b5616`。
- 宿主：真实 `viewer.ts → mountProductionRidge(scene,grid,…)` 返回对象上的 `forest`（`town-d-r30-forest.ts: mountRidgeForest`），**未新建森林、未改 placements / blocked / near 批次 / 昼夜 / 道路与支撑**。
- 候选：`engine-perf/adapters/ridge-forest-impostor.ts`，URL 开关 `?perfForestImpostor=1`；只隐藏 29 个 `ridge-forest-*-far` 3D 批次，对同一 `forest.placements`（124 棵）中距离 >95m 的 116 棵用 `assets-source/impostor/front-ridge` 烘焙图（pine/flagpine/shrub 三原型）画 Y 轴朝向相机卡片；俯视/缆车（相机高度 >90m 或前向 |y|>0.45）恢复 3D；`pagehide` 释放并恢复批次。
- 画面对照（1280×720，同机位、同内容、同画质）：
  - `f04-plaza-3d.png` vs `f04-plaza-cards.png`（广场南侧朝北，近景 3D 保持，远景树换卡片）
  - `f04-ridgePass-3d.png` vs `f04-ridgePass-cards.png`（山口）
- 同机位实测（`verify-engine-perf-profile.mjs`，2 轮 16 步；原始输出见两个 bench log）：
  - 广场 default-first：default 热 firstTurn p95 66.4ms / max 166.6ms，候选 59.1–66.5ms / 166.5–166.7ms；两臂 still p95 均 17.0–17.2ms，repeatTurn 16.8–17.0ms；compiles 均 356。
  - 山口：两臂热 firstTurn p95 33.3–33.5ms，still p95 33.4–33.5ms，repeatTurn 均 16.8ms，compiles 均 378–380。
  - 候选 stats：`placements=124, billboardTrees=116, farBatches=29, hiddenFarBatches=29, draws=3`，无回退；每帧更新约 30 次。
- 结论：**画质同内容可读、draw 批次由 29 降为 3；帧时间在暖机段无重复收益（首转/静止 p95 持平，个别场次 59 vs 66ms 属顺序噪声）。候选默认关，保留为可选远景模块。**
- 未验：真实手机；缆车/高空俯视回退只做了单元测试断言，未做浏览器截图；未改 D 浮庭星森林（需要 D `27104b43`，本轮网络阻断无法取得快照）。
- 回退：去掉 `?perfForestImpostor=1` 即完全走原 3D；或 `ridgeForestImpostor.dispose()` 恢复全部 far 批次。

复现：

```bash
PERF_SHOTS=.evidence/engine-perf/shots-forest node --import tsx tools/verify-engine-perf-profile.mjs \
  --sites plaza --configs default,forestImpostor --rounds 2 --steps 16 \
  --out .evidence/engine-perf/ff04-forest-plaza-ab3.json
node --import tsx tests/town-engine-perf-ridge-forest-impostor.test.ts
```
