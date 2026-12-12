# C 线地表保真证据｜P0（2026-12-12）

基线（带真实证据的固定派工 SHA）：`3ac554c8b5177670c6eba23984fdfc94a1620921`
候选分支：`codex/v4-p0-c-surface-parity`（从上述基线建立，未重置/覆盖任何旧分支）
唯一集成目标：`town-blockout-integration`（本线不推主干，交 F7 串行收件）

## C0-a｜三栋未审计住宅/商店的真实挂载与绘制：CONFIRMED

P0 审计逐对象闭环只覆盖街景 root 51（tavern）/164（post-office）/242（lighthouse）。本批补测 root 201（long-hall）/204（cabins）/207（lantern-workshop），确认它们不是"已挂载零 draw"或"场景未创建"：

| root | 对象 | chunk 状态 | entity | render mesh | culled draw |
|---|---|---|---|---|---|
| 201 | long-hall | mounted | 是 | 4 | 2 |
| 204 | cabins | mounted | 是 | 4 | 2 |
| 207 | lantern-workshop | mounted | 是 | 10 | 7 |

- 正式宿主：真实 PlayCanvas WebGL2，`v4-slice.html` + `tools/start-j-a02-v4-slice.ts` + 真实 Presence，`prewarm=off`。
- 访客脚点全程 E223/N180/H12、phase=day、domain=town、零 pageerror、零 HTTP 4xx（`issues: []`）。
- 诊断相机只放在作者 transform 处数 culled draw，**不作为自然实游证据**（诊断相机不能替代实走）。
- raw 数据：`CS-residence-parity.json`；诊断机位截图 `CS-residence-{long-hall,cabins,lantern-workshop}.png`（机位被近处雪坡部分遮挡，只证明画面在渲染，不作美术验收）。

### 复现
```bash
# 从本候选工作树，受管 D 盘临时目录，串行独立 headless
python -B "D:/computer learning/vibe_coding/codex_mcp/tools/managed_temp.py" run --disposable \
  --total-gib 40 --max-gib 5 --floor-gib 5 -- \
  node tools/q2-release-qa/c-surface-isolated.mjs
```
`c-surface-isolated.mjs` 只持有 C 自有的 spec 列表，复用审计已验证的 build+host 路径，不改公共 runner、不复制工程、不装依赖、不碰浏览器 profile。

## C0-b｜6 个命名 root 的静态闭环：CONFIRMED

`tests/world-v4/c-p0-surface-closure.test.ts`（3/3）：
- split index 对 51/164/201/204/207/242 的 GLB 逐字节 SHA256 一致；
- registry sharedAsset visual LOD 的 uri/sha256 与 index、磁盘三方一致；
- 每个 root 解析到唯一 `town` chunk instance（`...i01.node-<rootId>`），无重复物理 owner；
- 51/164/242 三个审计闭环 root 的 placement 身份唯一。

## C2｜陨石坑 floor/工坊保真：CONFIRMED（静态闭环，复用既有实走）

`tests/world-v4/c-p0-crater-parity.test.ts`（2/2）与既有 `b-original-crater-floor-worklights.test.ts`（3/3）：
- 原坑底工坊 patch（`tools/f3-handoff/b-original-crater-floor-worklights-host.patch`）已接线进正式宿主 `vertical-slice-main.ts:534`，且只有**一个**宿主 owner（无 H2 双物理 owner）；
- per-cell lease、scoped companion 生命周期、12 个具名光源与 6 纹理族、2520 三角面同位配对完整；
- rim→floor 的真实键盘实走由 D 线 `d-west-crater-walk.spec.ts` 覆盖（floor 分支 H<-24.1、blocked 不变、零错误），本线不重复造路、不放宽坡道碰撞。
- 未做：本候选上的一次独立 floor 实拍（复用 D 线证据，不重复长 GPU 路径）。

## C1｜前山林木：UNVERIFIED（缺口已精确固化）

`tests/world-v4/c-p0-front-forest.test.ts`（3/3）：
- 3.6 原组 `town-d-r30-forest` 有 `planRidgeForest`/`mountRidgeForest` 与道路/缆车避让，四类 pine/flagpine/shrub/rock；
- 4.0 注册表的 `front-ridge` chunk **只有** `ridge-proxy.01` 地形代理（1 实例），无任何林木 V/S；
- 正式宿主 `vertical-slice-main.ts` 无 forest 接线，`town-skyline` 是独立视觉远景，两者都不得冒充近山林木。

结论：这是真实缺口，但把 Three.js 林木 InstancedMesh 转成 4.0 PlayCanvas V/S 需新建 manifest 并在 F7 单写的宿主接线后才可"真实帧配对"。按"禁止把候选当生产"与"返回 Solar"条件，列为**需 F7 宿主接线的跨窗项**，不由 C 单方造无法验证的资产；C 已交付精确缺口专测与来源链。原树干阻挡、实例 RGB 与服务器山域政策待接线后在真实帧配对，本批不宣称恢复。

## C3｜街景树根保真盘点（2026-12-12）

正式 WebGL2 宿主、`issues: []`，对 `town-walk-subtrees.index.json` 全部 13 个 root 分类：

| root | 对象 | 分类 | 证据 |
|---|---|---|---|
| 51 | tavern | CONFIRMED | P0 审计：原纹理 captured V/S 同位、100 配对 draw；本线静态链 |
| 164 | post-office | CONFIRMED | P0 审计：基体 17 + 铭牌 2/0/2 + 窗 2/0/2；本线静态链 |
| 242 | lighthouse | CONFIRMED | P0 审计：唯一 additive beam 重挂 root 242；本线基线浏览器 2 passed |
| 201 | long-hall | CONFIRMED | 本线：mounted + 4 mesh + 2 culled draw |
| 204 | cabins | CONFIRMED | 本线：mounted + 4 mesh + 2 culled draw |
| 207 | lantern-workshop | CONFIRMED | 本线：mounted + 10 mesh + 7 culled draw |
| 184 | memorial | CONFIRMED(存在) | 本线：mounted + entity + 17 mesh |
| 216 | market-stalls | CONFIRMED(存在) | 本线：mounted + entity + 9 mesh |
| 226 | glasshouse | CONFIRMED(存在) | 本线：mounted + entity + 15 mesh |
| 255 | stage | CONFIRMED(存在) | 本线：mounted + entity + 2 mesh |
| 258 | unnamed-258 | CONFIRMED(存在) | 本线：mounted + entity + 7 mesh |
| 266 | mascot-sheep-pen | CONFIRMED(存在) | 本线：mounted + entity + 6 mesh |
| — | 街景整体 | CONFIRMED | P0 审计：原大 GLB 26.89MB 解压字节与 c88 blob 一致 |

- CONFIRMED(存在)：实体确已挂载且有真实 render mesh（非"已挂载零 draw"、非"场景未创建"）；未逐件数 culled draw，不冒充美术验收。
- 无 REJECTED 项：本批未发现"有 GLB 但被错误分区隐藏"或"两个不等价物理 owner"的根因。
- UNVERIFIED / 返回项（不以 draw 数或诊断机位替代）：
  - 酒馆 NPC 出场：跨公共宿主接线，返回 Solar/F7（见上）。
  - 前山原林木：C1，需 F7 宿主接线后真实帧配对。
  - 出生→酒馆自然实走：**已确认为跨窗真实阻塞，不重复 bot 路线**。AB 长期状态与 G1 诊断已定位两处卡点：E156.554/N220.927/H16 卡在真实捕获楼梯踏步 `floor:9`（ENH E156.514–161.486、N221–221.5、H15.775–16），E161.7572/N222.7065/H16 卡在 `floor:6`/`floor:7`；属 A 公共 terrain/support 与真实楼梯碰撞领地，AB 已明确 no door/interior/stairs/return acceptance、no G1 certification 并叫停重复尝试。本线附代表坐标与来源回执返回 AB/Solar，不在 C 线改碰撞或阈值，也不宣称酒馆进出通过。

## 哈希（sha256 / bytes）

| 文件 | sha256 | bytes |
|---|---|---|
| CS-residence-parity.json | 01a87d80a9cd4606f33338d87187529b378d2caa247412f7c9e6fd4acd28ed15 | 2918 |
| CS-residence-long-hall.png | 242a281aecb22643fec6ebd7019c42f4745bf88f19c37a4e389580c3c1168b84 | 310722 |
| CS-residence-cabins.png | b9b2d1f7814a0cf90ef92627664d2b354f69ed24ccc9ca2bbea6b87011515be4 | 213403 |
| CS-residence-lantern-workshop.png | 5c0cc12212032a3a3c9cf8e959c7ceaf94b2a0037467574221e6b40082c04522 | 237878 |

## 未验证 / 不宣称

- 诊断机位被雪坡遮挡，三张图不作为建筑美术或实游验收；正式自然走进/进出仍在待办。
- 出生走到酒馆并进出、走街角：本批未跑（下批 C0 实游）。
- NPC（罗大江/跑堂）：3.6 由 `viewer.ts::createTownNpcActivity` + `town-npc.ts` + `tavern-waiter.ts` 深度耦合创建（雪球/骰子/生肖/对话/Presence 时间）。4.0 PlayCanvas 宿主 `src/client/engine/world/` 无对应 actor 模块。这属于**公共接线缺件**，超出 C 的"地表专属 V/S manifest"领地，且提示词禁止以雕塑/共享新角色替代。按"返回 Solar"条件上报：**需公共宿主接线，不由 C 自建替代角色**。C0 静态链确认无该客体的地表 owner 缺失。
- 受管临时目录有 3 个归属其他窗口的 `active_or_uncertain` run 与 1 个 window-s 保留证据 run；本线一律未清理/未干扰，只用工具公开的 budget 参数合法提交自己的 disposable run，自己的 run 用 `finish` 正规收口。
