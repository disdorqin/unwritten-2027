# Q1-03 旧捕获 Hook 最小补丁请求（crater + mountain）

状态：待 AB 确认，不直接改 AB 树。
请求方：Q1（`v4-qoder-legacy`）。只读证据：`assets-source/world-v4/legacy/q1/collision/q1-collision-readiness.json`。

## 1 结论（已核实）

`tools/voxel-tavern/town-blockout/legacy-capture-adapter.ts` 的 `supportData()` 只投影：

- `userData.floors`
- `userData.colliders`
- `userData.anchors`

默认捕获工具（`b-collision-sidecars.mjs`）也只跑 `town-core` / `town-street` / `town-landmark`。因此下列 6 个 crater/mountain 资产在**不改 hook**的前提下无法产出真实 sidecar：

| 资产 | 真实碰撞来源（源码） | 当前 hook 看不到 |
| --- | --- | --- |
| `uw.crater.meteor-crater.floor-worklight.01` | `group.userData.bR30PhysicalSolids`（`meteor-crater-floor-worklight-chain.ts:156`） | 键名不被 `supportData` 读取 |
| `uw.crater.meteor-crater.interior-dressing.01` | 无 `floors/colliders/anchors/blocked()`，纯陈设 | 需 AB 裁定是否本就不需要碰撞 |
| `uw.mountain.front-ridge.ridge-proxy.01` | 视觉壳；源码明确“地表真值以 grid.heightAt 为准” | 壳不是碰撞；应走 `terrainAt` 网格，不得拿壳当剖面 |
| `uw.mountain.main-summit.cloud-terrace-art.01` | `cloudStoneRingAnchor` + ring/furnishings `blocked()`（`main-summit-cloud-terrace-ring.ts`） | 内部对象，无 userData 盒 |
| `uw.mountain.main-summit.wing-rack.01` | 内部 `frameColliders` + `wingCollider`（`main-summit-wing-rack.ts:30`） | 内部数组，未挂 userData |
| `uw.mountain.north-ridge.middle-station.01` | 内部 `solids` + `middleStationSurfaceAt`（`north-ridge-middle-station.ts`） | 内部数组/函数，未挂 userData |

**未产出任何 sidecar，未用网格 AABB 伪造碰撞**，冻结账仍为 `collisionHasSidecar=false`。

## 2 最小补丁（建议，只影响 `?bCapture=1` 只读捕获）

文件：`tools/voxel-tavern/town-blockout/legacy-capture-adapter.ts`，`supportData()` 内。

1. 在读取 `floors/colliders/anchors` 后，追加读取并世界变换：
   - `data.bR30PhysicalSolids` → `colliders`
   - `data.bCollisionSolids` → `colliders`
   - `data.bAnchors` → `anchors`
2. 允许 builder 以 `userData.bCollisionSolids` 暴露内部 `frameColliders` / `solids`（AB 只加一行投影，不改物理）。
3. `cloud-terrace`：把 `cloudStoneRingAnchor` 挂到 `group.userData.anchors`；ring/furnishings 的盒挂 `userData.bCollisionSolids`。
4. `middle-station`：把 `solids` 挂 `userData.bCollisionSolids`；`middleStationSurfaceAt` 作为可序列化采样结果（或 `userData.bSurfaceSamples`）暴露，避免传函数。
5. 无生产行为变化；不启用时零开销；不写 presence/authority。

## 3 验收（AB 合入后 Q1 执行）

- 隔离 headless 捕获（独立临时上下文、`?bCapture=1`、不接管用户浏览器）。
- `supportData` 能返回上述 6 个节点，且 `floors/colliders` 非空或明确 `decorative`。
- Q1 输出到 `assets-source/world-v4/legacy/q1/collision/`，附 per-asset `source/revision/GLB sha/许可`，由 AB 审后提升到公共 `collision/`。
- 断言：不得把 `ridge-proxy` 壳网格当碰撞；不得为 `interior-dressing` 发明碰撞；`front-ridge` 仅用 `terrainAt` 真实高度。

## 4 不做什么

- 不在 Q1 树内改 AB 的 `legacy-capture-adapter.ts` / `b-collision-sidecars.mjs`。
- 不把 GLB 视觉 AABB 直接当碰撞（违反项目“真实支撑/阻挡”约定）。
- 不以关闭墙、传送或空 sidecar 掩盖缺失。
