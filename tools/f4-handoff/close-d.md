# 4.0 最终收官 · D 线（codex/v4-close-d-orbit）

**固定基线**：`e745d90ee29f1ec6396cfb807a67fdb39855079a`（执行令 `6b03f6e0c`，审计分支 `codex/v4-p0-independent-audit`）。
**工作树**：`.worktrees/close-d`，分支 `codex/v4-close-d-orbit`。Node v22.23.4，PlayCanvas 2.24.3。
**边界**：天空/未央/宇宙专属模块、空天资产源、专测由 D 写；`vertical-slice-main.ts`/`server.ts`/`start.ts`/cable-policy/registry 等公共文件由 Solar 单写，D 只交可执行补丁并在隔离宿主实测。不伪造授权/脚点/存档/剧情，不直接推主干或发布，不部署。
**本轮已读 Muse 新文件**：无新增（执行令指定必读：`4.0-CD最终闭环执行令.md`、`4.0-P0-independent-audit.md` 末三节、`friend-d-handoff.md`、`friend-c-handoff.md`、`4.0-朋友CD双线远程接任与自举.md` §2/§3）。

## 第一汇合：接口清单（首件，先交后施工）

### 与 C 的装备接口（C 生产 → Solar 持久化 → D 只读消费）
- `underground-inventory-store.ts`
  - `loadout(id) → {snowWingClaimed, boosterOwned, aircraftAssembled}`，`readAssembly(id) → GoalBStoredAssembly`。
  - 三件装配收据：`boosterReceipt`/`snowWingReceipt`/`navigationReceipt`，装配 `installed` 含 `booster|snow-wing|navigation-core`。
  - D 只读这些结果；**拒绝条件**：无 receipt 不得出现在 installed（ledger 第 56 行校验）。C 负责矿核→锻造→助推器与守卫→导航芯的自然领取；D 不生产、不代签。
- 接口结论：C 的自然装备回执尚未在本基线出现（审计 §末三节：深域装备/天空梦境/未央电梯/星球任务仍未签字）。D 的飞行/轨道判据在缺收据时必须保持拒绝，见下。

### 与 Solar 的权限接口（公共接线已在固定基线就位，逐项核签名/消费者/拒绝）
| 权限点 | 函数/接线 | 消费者 | 拒绝条件 | 基线状态 |
| --- | --- | --- | --- | --- |
| S1 梦境访问 | `createSkyDreamVisitPort({active,visit})→0\|1\|2\|4` | `mounted-presence-sky.ts:106` → `mounted-cable-policy.ts:479` → `start.ts:185` → `server.ts:2890` | `active!==true`、非三处正典步行锚点、domain≠sky、`walkLedger.skyWalkFor!==7` | 已接；步行访问 bit 由 ledger 累计 |
| 梦境→轨道只读 | `createSkyDreamOrbitalRead({active,skyDreamFor,readAssembly})→boolean` | `server.ts:781` `orbitalAllowed` → transport `ports.orbitalAllowed` → `goal-b-mounted-policy.ts:21` earned | `skyDreamFor!==15`、`assembly.revision<4`、未装齐三件、`ignited!==true`、非 fresh/connected/正确域 | 已接；判据完备 |
| 轨道门 | `createGoalBMountedOrbitalGate(sky,ship,authorized)` | `goal-b-expedition-service.ts:22` | `!authorized(id,dir)`→locked；非站位→out-of-reach；prepare 失败→unavailable | 已接；`authorized` 来自上面 earned |
| 未央电梯 | `createGoalBExpeditionService.installElevator(host)` / `goal-b-transport-installation.ts` | `start.ts:162` `goalBFactory` | `prepareAcceptedDomains` 失败、`elevator.snapshot()` 假、`supportsStep` 跨层越界 | 已接；三层环廊逐层拒步已修 |
| 雪翼返航 | `goal-b-transport-installation.ts` wing | `allowLegacyTransport` sky-wing launch (`vertical-slice-main.ts:1002`) | `canUseSnowWing(id)` 依赖 `snowWingReceipt`、`checkpointWalk` | 已接；领取收据依赖 C |
| 宇宙任务 transport | `createMountedSpaceMissionRuntime(port)` | 无（**D 缺口**）；wire 框架已在 `server.ts:879-934` | `mountedSpaceMission` 无提供方→`spaceMissionSupported` 不发 | **缺 runtime 提供方** |
| 星球逐域转域 | `createGoalBExpeditionService(base,story)` | `goal-b-mounted-policy.ts:13` | `story` 未提供时 `expedition:()=>false`；manifest `wireEnabled:false`、`candidate-unverified` | **按令保持拒绝，待 Solar 核定** |

### 三处真实缺口与处置（逐项，不空等）
1. **梦境对话框无消息入口**（D1）：`createSkyDreamDialogue` 的 `begin/finish` 无服务端 wire（server.ts 无 `sky-dream-dialogue` 消息），skuDream mask 无法从 0 推进到 15 →  orbital 门实际不可达。台账侧 `skyDreamFor/commitSkyDream`（ledger.ts:180-185）与校验完备，旧 `sky-dream-ledger.1de2ef6d.patch` 已合入基线，不再套。台词正典：**设计-天空之城梦境章**给了三位灵魂（陈星垣/罗望舒/沈望云）与未竟之事，但**逐字台词未定稿**（全图文字件总表 T 区仅 3 件环境字，U-03 标"缺·未定稿"）。D 不编造台词：交 dialog wire port 与状态机补丁，逐字台词汇总为待裁定项请 Solar/总控定稿。
2. **宇宙任务 runtime 无提供方**（D3）：`mountedSpaceMission` 的 read/commit/hullClear 需真实 departure journal owner，`bindAcceptedSpaceMission` 在生产无 caller，manifest 仍 candidate。D 交可运行 reducer 宿主补丁，但在自然装备回执与 Solar 核定 provider 前，出发/返航/重连保持 BLOCKED，不写假收据、不默认全开。
3. **星球逐域授权**（D3）：`story.expedition` 默认 false 且 manifest `wireEnabled:false`，按令保持；只交逐域授权消费补丁，禁止全局 true。

### 复跑（基线烟雾，先建立可信底）
- 双 tsc：`node node_modules/typescript/bin/tsc --noEmit` 与 `-p tsconfig.server.json`。
- D 域基线：`node tests/browser/d-a01-run-isolated.mjs --friend-sky-resources`（只验资产，待隔离宿主）。
- 专测：`node --import tsx --test --test-concurrency=1 tests/world-v4/u-original-depth-portals.test.ts tests/world-v4/space/f4-original-weiyang-ring.test.ts tests/world-v4/space/f4-original-orbital-door.test.ts tests/world-v4/space/d12-facility-door-motion.test.ts tests/world-v4/space/f4-sky-dream-dialogue.test.ts tests/world-v4/space/f4-sky-dream-orbital-read.test.ts tests/world-v4/space/f4-sky-dream-visit-host.test.ts tests/world-v4/space/d-friend-resource-audit.test.ts`（基线 12/12）。

（后续每笔施工、补丁、实测证据与 SHA 在下方滚动追加。）
