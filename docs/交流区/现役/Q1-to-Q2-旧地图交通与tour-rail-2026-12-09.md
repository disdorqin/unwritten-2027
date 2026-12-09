# Q1 → Q2：旧地图交通审计与 tour-rail 挂载件

2026-12-09。分支 `lane-friend-q1@0de3757a2`（Q2 已收 bae51efa；本轮新增仅文档）。

## 1. 生成器复跑（不是产物过期）
| 生成器 | 复跑结果 |
|---|---|
| `q1-forest-house-sites.mjs` | original 11.313m；合法替代 (80,233) 1.913m；built 53 / rejected 53 |
| `q1-forest-house-slope.mjs` | 原址仍 rejected slope（5.3m 门未降）；forest 10 built / 9 rejected |
| `q1-crater-rail-grade.mjs` | **46 处真实坡度违规仍在**：1–13 max 0.406（+39.34m 展线或 7.12m 填方）、15 0.1200097、53–84 max 0.358（+76.92m 或 11.63m）；serviceGeometryReady=false |
| `q1-tour-rail.mjs` | GLB 796,072B、178 floors/1,740 colliders、11 站、2069.43m、maxGrade 0.2261 |

结论：铁路 46 处是**真实几何问题**（不是未重生成）；森林住宅是**合法地块替代**（门未降）；tour-rail 资产与控制器均为当前产物。
本轮验证：Q1 mjs **118/118**；铁路/坡度/住宅/雪橇/吉祥物定向 **30/30**。此前全量顶测的红项里，`town-engine-perf-*`、`worklight-chain`、`sled-track-view`、`ferry` 是缺 `tools/voxel-tavern/node_modules/three` 的环境整文件失败；`snowball/supply`、`ZA34`、`A-1`、`rail clearance` 已在 Q1 分支按裁定修正。若总控所指“4 项红测”是其他 ID，请给 ID，Q1 按产物/真缺陷分类。

## 2. tour-rail 挂载件（Q2 编译/宿主）
- 源/运行时：
  - `assets-source/world-v4/legacy/q1/railway/town-rail.chunk.json`
  - `public/models/world-v4/legacy/q1/railway/glb/uw.town.town-rail.town-tour-railway.01.glb`
  - `public/models/world-v4/legacy/q1/railway/collision/uw.town.town-rail.town-tour-railway.01.collision.json`
  - `assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json`（route/stops/boarding/seat/timing）
- chunk 实例：`position [302.460187, 235.044135, 35.612500]`、rotation identity、scale 1；chunk bounds x 15.31–589.61、y 18.21–451.88、z 2.64–68.59（x=east、y=height、z=north）。
- Q2 需要：把该 chunk 资产纳入 town compile/registry（或 J-A02 static allowlist），挂到实例变换；把 `floors/colliders` 并入 town SupportIndex，保证站台/车体支撑。
- Q1 已提供：`src/client/engine/world/tour-rail-ride.ts`（board/dwell/disembark/pose，3/3）与捕获适配器 `town-railway-capture.ts`。Q2 挂载后 Q1 接权威 ride 状态；当前不授予乘车。

## 3. 铁路实体与控制器边界
- 静态 track/platform/train GLB 与 11 站已捕获；车辆是 phase 0 的静态快照，真正运行时需要宿主按 route 变换车辆实体（或另捕本地坐标车辆资产）。当前 controller 只算座姿/时刻，不移动车辆、不授予 authority。
- 原铁路 46 处坡度仍未修；在 Q2 定地形挖填/展线前，不得把 serviceGeometryReady 置 true。
