# Q1-04/05 旧捕获 Hook 最小补丁请求（underground + starport）

状态：待 AB 确认，不直接改 AB 树。
请求方：Q1（`v4-qoder-legacy`）。只读证据：`assets-source/world-v4/legacy/q1/collision/q1-underground-starport-readiness.json`。

## 1 结论（已核实，12 项真实来源）

`tools/voxel-tavern/town-blockout/legacy-capture-adapter.ts` 的 `supportData()` 只投影 `userData.floors/colliders/anchors`。冻结账 §4.1 中除 Q1-03 已覆盖的 6 项外，地下 10 + 星港 2 共 12 项仍 `collisionHasSidecar=false`。逐源核查后分三类，只有 4 项真正需要 hook，其余需 AB 裁定或保持权威：

### 1.1 需 hook 暴露内部实体（4）
| 资产 | 真实碰撞来源（源码） | 当前 hook 看不到 |
| --- | --- | --- |
| `uw.underground.underground-crystal.warrior-forge-dressing.01` | `warriorForgeDressing.solids`（quench trough + repair stand，`underground-warrior-forge-dressing.ts:60,92`） | 内部 `solids` 数组，未挂 userData；厅墙碰撞才是通行权威 |
| `uw.underground.underground-mine.crystal-side-art.01` | `mountR30CrystalSideArt().bounds`（干砌石肩/端挡，`town-c-r30-crystal-side-art.ts:85`） | 返回对象内的 `bounds`，未挂 userData |
| `uw.underground.underground-mine.crystal-support.01` | `crystalRouteFloor`/`crystalRoutePassage` + 内部 solids（`town-c-r30-crystal-support.ts:25,36,40`） | 闭包函数与保守 AABB，supportData 无法采样 |
| `uw.underground.underground-mine.crystal-vestibule.01` | `mountR30CrystalVestibule().bounds`（门柱/过梁，`town-c-r30-crystal-vestibule.ts:103`） | 返回对象内的 `bounds`，未挂 userData；handle/state 属权威 |

### 1.2 碰撞权威在别处，不应捕获为 sidecar（7）
| 资产 | 真实权威 |
| --- | --- |
| `uw.starport.starport.carry-formation.01` | D 视觉游行；A 镇段、C 返程笼、B 提供 accepted 快照；无物理表面 |
| `uw.starport.starport.flight-site.01` | `createStarportReviewWorld().world`（surfaceAt/sweep/recoveryAt）；地形+包络，不能拿绘制盒当碰撞 |
| `uw.underground.underground-crystal.crystal-vault.01` | 源码明确低岩壁/地面/门/码头/路径碰撞仍属 `underground-crystal-cavern` 正典；本模块只替换高处装饰盒 |
| `uw.underground.underground-crystal.palace-dressing.01` | 纯附加视觉层；`does NOT ... claim colliders`；U-4/U-15 权威 |
| `uw.underground.underground-mine.crystal-endcaps.01` | 视觉端帽；`No pickup, ore or new traversal authority` |
| `uw.underground.underground-mine.first-mine-deep-works.01` | 共享 solid envelope 属 `src/shared/town-c-first-mine-deep-works`；雪痕无碰撞 |
| `uw.underground.underground-mine.interlayer-lift.01` | 动态电梯权威（`sampleR30InterlayerRide`/`riderView` + 修订）；`r30InterlayerLiftSite` 为楼层/天花板开口；不可静态冻结（**需 AB 裁定**） |

### 1.3 未生产候选（1）
`uw.underground.underground-mine.return-relocation-candidate.01`：`r30ReturnRelocationCandidate.productionReady=false`，源码明确 `no live wall cut`，需 B 认证轴/A 公共碰撞移交/批准西墙切割/唯一电梯权威。候选几何不得作为生产碰撞捕获。

**未产出任何 sidecar、未用视觉 AABB 伪造碰撞**，冻结账 18 项缺碰撞全部保持 `collisionHasSidecar=false`。

## 2 最小补丁（建议，只影响 `?bCapture=1` 只读捕获）

文件：`tools/voxel-tavern/town-blockout/legacy-capture-adapter.ts`，`supportData()` 内。

1. 追加读取 opt-in 键 `userData.bDressingSolids`（世界空间盒数组）→ `colliders`。
2. 追加读取 opt-in 键 `userData.bRouteFloor`（`{ e, n } -> height | undefined` 的采样表，不传函数）→ `floors`。
3. 由 builder 侧把内部 `solids`/`bounds` 投影到上述键：forge dressing、crystal-side-art、crystal-vestibule、crystal-support。
4. 明确不投影 crystal-vault / palace-dressing / endcaps / deep-works / carry-formation / flight-site / return-candidate；它们权威在别处。
5. 电梯为动态权威，走 Presence 接线，不进静态 sidecar。
6. 无生产行为变化、不启用零开销、不写 presence/authority。

## 3 验收（AB 合入后 Q1 执行）

- 隔离 headless 捕获（独立临时上下文、`?bCapture=1`、不接管用户浏览器）。
- 4 个目标节点返回真实 `floors/colliders`；其余 8 项明确 `decorative/external/dynamic/candidate`。
- Q1 输出 `q1/collision/` 并附 per-asset `source/revision/GLB sha/许可`，由 AB 审后提升公共 `collision/`。
- 断言：不拿 GLB 视觉 AABB 当碰撞；不把 flight-site 绘制盒当地形真值；不冻结动态电梯/候选搬迁。

## 4 不做什么

- 不在 Q1 树内改 AB 的 `legacy-capture-adapter.ts` / `b-collision-sidecars.mjs`。
- 不把 GLB 视觉 AABB 直接当碰撞。
- 不以关闭墙/传送/空 sidecar 掩盖缺失。
- 不抢 C 地下扩建与 D 天空/星港扩建正在写的新资产。
