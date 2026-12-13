# 4.0 最终收官 · D 线（codex/v4-close-d-orbit）

## 2026-12-13 续建：D-A05 联机性能候选（发布门未过）

- 同一工作树、真实 localhost mounted 服务独立进程、56 WS + 8 POLL、64 人阶段各约 60 秒：原调度 sent-to-near P95 115.9474ms，echo RTT P95 40.2026ms，CPU 16.84% 单核，loop P95 25.30ms，出口 P95 326929.8 B/s；候选调度分别为 106.6983ms、20.6995ms、12.63%、22.41ms、348970.2 B/s。候选匹配近邻样本 96968（原 143648），出口峰值 421202.4 B/s（原 386145.6），不能忽略覆盖率与带宽代价。
- 根据出口压力调整近邻间隔 50/65/80ms、每帧 6/4/3 记录，保持完整 AOI、原协议、反压、最近两人优先和轮转。相关单测与真实 socket 回归 7/7；两次全负载均正确拒绝第 65 人（503）、持久访客重连成功、errors=[]。但两次均未通过严格 100ms near gate，未改阈值。仅性能候选，不签发布；无真实浏览器样本、无全域 100 倍证明。
- 复跑：`set D_A05_CANDIDATE_MOTION=on&& set D_A05_SPLIT_AUTHORITY=on&& set D_A05_RELEASE_GATE=on&& node --import tsx --test tests/server/d-a05-real-connection-load.test.ts`。

## 2026-12-13 最新接任 · D1 服务端首包（覆盖下文旧公共 owner 约束）

用户新令：D 接任公共 Presence 与最终 RC 总装；C 独占公共客户端实际消费。已合入 Solar 固定审核 4d9d9674c，合并提交 06c114d21。保留旧 window-d 脏树；本工作树 close-d。

### C 立即接入的正式消息合同（无需等待 Solar）

- 访客在 sky 的真实到达或重连：私有 `{type:'event',kind:'sky-dream-state',domainRevision,active,mask}`。以 accepted revision 匹配，active 驱动原活城/空城双态；mask 不显示计数 UI。离开 sky 清理对话。已完成剧情、离岛再入时 active=false，持久 mask=15 不丢。提前离岛但未完成者可续梦，防软锁；这一点是待审核的具体产品取舍。
- 普通显式 E/长按交互在居民站位发 `{type:'event',kind:'sky-dream-dialogue',domainRevision,intent:{action:'begin'}}`。服务端自行检查实际认证脚点、域、owner、fresh、保护运输及 mask。
- 同一访客收到 `{type:'event',kind:'sky-dream-dialogue',domainRevision,who,handoff,lines,ticket:{id},review:'candidate'}` 后逐行展示。玩家确认最后一句才发相同 kind/revision，intent={action:'finish',ticket:{id}}；中途关闭发 action:'cancel'。不自行加 bit，不展示其他访客票据，不缓存跨 revision 的 ticket。server 只认成功发送后保存的原进程内 ticket，收到正确随机 token 并重新核对站位与状态才提交。发送不等同证明用户实际阅读，客户端仍须等实际最后一句确认。
- 完成后等正式 sky-dream-state，mask 15 仅为叙事回执，既有装配、点火、轨道门及落地判据不变。
- 台词见 src/presence/sky-dream-dialogue-candidate.ts，三位居民及交棒按正典拟定，明确候选待审核，不新增人物或剧情门槛。

验证：双 tsc（首轮接线）、原 dream/journal 10/10、实际 WS 双访客与真实 sky mounted geometry（从隔离恢复站位，非自然首次登岛）/walk ledger 2/2。首轮真实 WS 红测定位 receiveText 私有消息白名单未包含新 kind，已修复并复跑通过。客户端未接入，普通出生全章及空城画面仍未签。宇宙 runtime、departure、hullClear、provider、正式全域与 RC 未完成。

### 2026-12-13 续建：X01 固定资源与类型化磁盘任务桥

- 资源漂移根因为 Windows autocrlf；三处原 LF 摘要逐字节匹配历史 receipt，不改 pin：threshold-v2 variant `6c84a6103010262630bff663f2aeb293c9491010521ba61fd2b829615be1fb1f`、stowed hull receipt `df0bef8b2ed55c9a727b58eabd3f68b54e30368787b609bfaa7c9fbc21919d97`、threshold feet `96ef8fa21041f8056daa1c4518988c15fb1bed07e6baa8c0d59d85895834ed81`；.gitattributes 固定 LF。D19/D22 完整离线航行回归 3/3，247 个源资源，D22 154908 tick、609 battle tick、502 events、原泊位返回、journal replay。均为离线/host fixture 证据，不是自然访客在线全程。
- `durable-mounted-space-mission.ts` 将现有 D22 reducer 接到原 journal：已受理出发绑定、严格读、控制/释放/物理 tick、精确运动和事件摘要、历史 hull witness 复验、持久 sequence、断线清除输入并恢复 reducer；损坏日志抛错防止走路解锁。combined command cap 24000（不是替换 reducer 6000 tick limit）。新 typed bridge + 原 mounted runtime/WS/POLL + journal 8/8，测试使用真实 X01 静态 hull 和明确隔离的在线租约 fixture。server tsc PASS。
- 未完成：正式 X01 原泊位/驾驶席/舰体 V/S 真实 lease owner、在线物理出发到 free-flight 的持久 readback、实时动态占用 clearance、终局返航及消费和多舰/多站授权。typed bridge 不装入无真实 owner 的生产入口，不改变 manifest 锁；本包不宣称生产 runtime 放行。

### 2026-12-13 续建：公共存档占用查询热路径

- 原因：每次舰内占用查询扫描所有访客文件，超过 256 行时持续淘汰缓存；改为独占 writer 下按域建立紧凑索引，写入 fsync + rename 成功后才更新，查询仍检查过期、撤销及真实存档。离线访客仍占位。启动或首次查询扫描一次，内存随历史存档数量增长，不改变鉴权。
- 同一台机器同一基准：512 条磁盘存档、4 位舰内访客、100 次热查询。优化前 cold=978.1487ms，P50=977.1176ms，P95=1416.7001ms，total=107244.7688ms；优化后 cold=1066.051ms，P50=0.0063ms，P95=0.0077ms，total=0.6541ms。仅此查询约 184000x P95，不代表全域/网络/浏览器 100x。首次索引仍约 1s。
- 回归：d-guest-domain-index / gd-committed-guest-row-cache / gd-weiyang-mounted-journal / f4-sky-dream-dialogue-ws 共 6/6，server tsc PASS。RC 和全域性能未放行。

### 2026-12-13 第二批：D2 复验、D3 漂移及日志加固

- D2 当前基线电梯、三层舱室连接、真实磁盘访客、乘坐中重启、占用冲突、回程等专项 9/9；不等于普通访客天空→未央→返回端到端签收。
- D18 保留历史 C/AB 源码 pin，新增仅诊断模式 `UW_D18_PROVIDER_AUDIT=1`。在现役 D 树执行 `set UW_D18_PROVIDER_AUDIT=1&& set TSX_TSCONFIG_PATH=tools/asset-pipeline/import-source/space-terrain-lab/tsconfig.json&& node --import tsx --test --test-concurrency=1 tests/world-v4/space/d18-selected-terrain-bridge.test.ts`，5/5。原 C17 sourceDigest/meshHash/route lock 均未替换；当前 provider tree `e1a9e69f5f17deb65114d7df65a717e91c3d18bc` 相比 c8531bf1 仅改 cosmos-core WASM 注入及 runtime-exports。公共 support/walk-sim 已变，collision-index 搬到 shared 路径但内容 SHA256 仍为 `436240f724ee51e81fec03c4661c665adc79b0d187e7db9d42f2c4ba748e55b3`。五站真实现役 LocalWalkSim 的外廊→环路→native→原路返回，正向采样无缺失；撤销租约、错误域、旧 epoch 拒绝，残留为零。诊断模式不授予生产 mount，不替换既有审核锁，不包含 X02 与实际舰体碰撞/任务/玩家自然抵达。C 接入时可复用此诊断命令，勿将 PASS 当作放行。
- 宇宙日志修复既有 departure identity 可改写、命令前缀可截断/替换、坏命令可能抛异常、临时文件碰撞与失败残留问题。现在校验同 owner 与原 identity，前缀只增不减、文件 fsync 后原子替换，异常返回 false 并清理本次临时文件。专项 3/3、server tsc PASS。仍只是单 writer 的持久化基础，尚未实现 typed arena read/commit、真实 departure owner 或 hullClear；不声明已接通 runtime，不打开 expedition 默认门。
- RC 未创建：尚无已确认审核完成的 C/D 全量成果，最终构建、全域实游、性能/包闭包仍未执行。下面旧 Solar 接线职责以本轮用户新令为准，D 自己接公共服务端，不等待 Solar 施工。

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

## 滚动施工与实测（逐项提交，SHA 见推送回执）

提交序列：`1859de023`（接口清单）→ `cce8172e2`（对话框 host adapter + wire 专测 3/3）→ `071b2db2b`（真实 ledger 梦境→轨道闭环集成测试 2/2 + dialogueLocalFoot）；HEAD 与远端同步。

### D1 天空城全域 / 居民梦境 / 轨道门
- **PASS**：正式隔离 host（v4-slice.html + 真 Presence）跑 `node tests/browser/d-a01-run-isolated.mjs --friend-sky-resources`，1/1；5 件天空/未央资产字节与 SHA 与 friend-d-handoff 完全一致，S1 双向门 `original-s1-to-docking`/`original-docking-to-s1` 两端落地几何正确，`transferAttempted:false`（按令只验资产）。去敏证据 `.evidence/close-d/sky-resources.json`，SHA-256 `21986c77dd91338d0bc2ab9b7c2656d75ce39f34ade7b94b282408edb2b50a13`。
- **PASS（机制）**：D 自有 `src/presence/sky-dream-dialogue-host.ts` 把孤立状态机接成 fail-closed 服务端 port；wire 解析严格拒多余字段；`finished` 只认服务端台词送达回执、客户端位无效。专测 3/3。
- **PASS（闭环）**：`f4-sky-dream-close-chain.test.ts` 用真实 guest ledger + 真实 `skyCitySite.toLocal` + 新 host + `createSkyDreamOrbitalRead`：关闭态拒绝 → 激活 + 三处访问 + 三位最终台词回执 → 站长交棒（需 skyWalk=7）→ mask=15 → 三件已挣装配 → S1 enter 放行；换人/缺台词/缺步行/过期均拒绝；关账重开 mask 持久。2/2。
- **BLOCKED（第一失败层，交 Solar/总控）**：`createSkyDreamDialogue` 的 begin/finish 在 `server.ts` **无消息分支**（全仓无 `sky-dream-dialogue` kind），`setDreamActive` **无 caller**——skyDream mask 在生产永远为 0，`skyDreamOrbitalRead` 永远拒绝，S1→未央实际不可达。接线规格见下「第一失败层」。**台词正典缺失**：`设计-天空之城梦境章` 定了三位灵魂（陈星垣/罗望舒/沈望云）与未竟之事，但 `设计-全图文字件总表` T 区仅 3 件环境字、U-03 标「缺·未定稿」——逐字台词从未定稿。按执行令不写假对话，台词注入点需总控给定；D 的 `lineDelivered` port 只传回执、不含剧情文本。

### D2 未央号各层 / 舱室 / 电梯 / 往返
- **PASS（复用基线，无新代码）**：专项 13/13——`f4-original-weiyang-ring`(三层逐层拒步)、`f4-original-orbital-door`、`f4-weiyang-elevator-roundtrip`(同客换层再返回)、`weiyang-elevator-journal`(CAS + 单轿厢 + 中断/重启/过期)、`gd-weiyang-mounted-journal`(真实磁盘 guest + 重启中途，第二人占位时拒乘)、`gd-mounted-weiyang-elevator`(三乘客权威时钟、中途 exit 拒、私有 passengerFoot、空轿厢 call)、`goal-b-weiyang-continuity`(五门连续)。占用冲突/断线恢复/反向回程均覆盖。
- 设计正典「禁止填平井」成立：越界跨层继续 `supportsStep` 拒步，电梯是真轿厢 + 门 + 乘降足点，未造平行权限。D 不重复建造。

### D3 星球大冒险 / X01–X06 / 起飞着陆 / 返航 / 存档 / 重连
- **PASS（模型接入与字节闭包）**：`cosmos-runtime-artifacts.generated.json` 的 `worker` 49609 B `71f44fc5…`、`wasm` 50954 B `1a80d26b…` 与磁盘逐字节一致；`cosmos-selection.generated.js` on-disk SHA-256 `1f447d70…` 恰等于 pin `mainSha256`（42039 B）；`threshold-ramps.gltf` 3478 B 原字节。`.gitattributes` 已含三件 LF 规则（旧 `friend-d-lf` 补丁已合入）。**换行差异已消除，无实质漂移**。
- **PASS（reducer 真值）**：X01–X06 六站模型目录齐备（135–186 文件）；D19 完整物理航行/stowed/单趟/threshold-v2 场景多数通过；`cosmos-pc-runtime`、`d19-original-station-envelope`、`d-friend-resource-audit` 等专项通过。
- **PASS（D 域可运行 journal port）**：`src/presence/mounted-space-mission-journal.ts` 实现 `createMountedSpaceMissionRuntime` 所需 read/commit/hullClear 侧的**原子 CAS 磁盘日志**（严格 prior 内容 digest、单调 revision/sequence、坏格式拒绝、无已绑定条目时全闭）。专测 2/2。不含出发授权、不改 `offline-candidate` scope 门槛。
- **BLOCKED（交 Solar，未伪造/未默认全开）**：
  1. `mountedSpaceMission` 在生产无提供方（`bindAcceptedSpaceMission` 无 caller），服务端 `space-mission-action` wire 已在（`server.ts:913/2455`）但空转；`expand` 常量为 `scope:'offline-candidate'`，真实 departure journal owner 不存在。
  2. `story.expedition` 在 `goal-b-mounted-policy.ts:13` 为 `()=>false`，manifest `wireEnabled:false`、`status:'candidate-unverified'`。按令保持星球逐域转域关闭，禁止全局 true。
  3. 自然装备回执（C 的雪翼/助推器/导航芯）未在本基线出现，`skyDreamOrbitalRead` 的三件装配判据无法由普通访客满足。
  4. `d19-threshold-v2-berth-voyage` 1 项 SHA 固定断言失败：磁盘 `d19-threshold-v2/variant.json` SHA-256 `c0ddf110…`（**三工作树逐字节一致**），receipt 固定值不符；审计 tip window-s 同样失败 → 上游 receipt/资源漂移，交 Solar 核定，不自行改 pin。

## 第一失败层与接线规格（交 Solar，不自行改公共文件）
1. **梦境 → 轨道（D1 真阻塞）**：
   - 最后正确层：D adapter + 真实 ledger 闭环已 PASS（见上）。
   - 第一失败层：`server.ts` 缺 `sky-dream-dialogue` 消息分支与 option port；`mounted-presence-sky.setDreamActive` 无 caller（一次性激活旗标需挂在 sky 到达，属公共到达逻辑 + 台账 schema）。
   - 最小接线：server 增 `skyDreamDialogue?` port（`{begin(owner),finish(owner,ticket),cancel(owner)}`）+ 在 `message.kind==='sky-dream-dialogue'` 分支按 `parseSkyDreamDialogueIntent` 委托；start.ts 用 `createSkyDreamDialogueHost` 组装，context 用 `goalBContext` 的 world foot 经 `cablePolicy.sky.dialogueLocalFoot` 转换；`lineDelivered` 接总控给定台词送达回执；激活旗标由一次性 sky 到达驱动。D 不写台词文本。
2. **宇宙出发（D3 真阻塞）**：start.ts 用 `createMountedSpaceMissionJournal` + `createMountedSpaceMissionRuntime` 组装 `mountedSpaceMission` 并交 `createPresenceServer`；departure identity 由真实起飞事件签发（尚不存在）；provider scope 由 Solar 核定后放宽，未核定前保持 `candidateOnly:true`/`authority:none`。逐域 `story.expedition` 由 Solar 按 manifest 逐域授权，禁止全局 true。

## 复跑命令（同一 SHA 可复现）
- 双 tsc：`node node_modules/typescript/bin/tsc --noEmit`；`node node_modules/typescript/bin/tsc --noEmit -p tsconfig.server.json`（均 0 错）。
- D 域专测：`node --import tsx --test --test-concurrency=1 tests/world-v4/space/f4-sky-dream-dialogue-host.test.ts tests/world-v4/space/f4-sky-dream-close-chain.test.ts tests/world-v4/space/f4-sky-dream-dialogue.test.ts tests/world-v4/space/f4-sky-dream-orbital-read.test.ts tests/world-v4/space/f4-sky-dream-visit-host.test.ts tests/server/space-mission-journal.test.ts`（全绿）。
- 未央闭环：`node --import tsx --test --test-concurrency=1 tests/server/f4-weiyang-elevator-roundtrip.test.ts tests/server/weiyang-elevator-journal.test.ts tests/server/gd-weiyang-mounted-journal.test.ts tests/gd-mounted-weiyang-elevator.test.ts tests/goal-b-weiyang-continuity.test.ts tests/goal-b-weiyang-runtime.test.ts`（13/13）。
- 正式入口资产：`DEVSPACE_MANAGED_TEMP=<fresh> TMPDIR=<fresh> node tests/browser/d-a01-run-isolated.mjs --friend-sky-resources`。

## 完成判定（诚实）
本线 D 域内可独立完成的施工、真值测试、真实 host 资产证据、日志 port 全部 PASS 并逐项推送。**面向用户的「全项完成」不成立**：梦境对话 wire/激活旗标与逐字台词、宇宙出发授权与 provider 核定、C 自然装备回执、Solar 合流 RC SHA 均未闭环——按执行令保持 BLOCKED/待联调，不宣称全部完成、不发收工候选。等 Solar 串行合入并发布唯一 RC SHA 后，用同一 SHA 复跑上述命令与真实普通访客往返，再做一次真联调确认。

本轮已读 Muse 新文件：无新增。
