# 2026-12-13 联合候选收官交接

代码验收快照：`181e9ded04e01fbac3cb42b63b21747138f76006`，分支 `codex/v4-final-rc`。合并 C `f247a6a87`、D `3a1b53ebe`，统一梦境客户端实现，保留 C 的延迟加载和 D 的电梯实时权威支撑。此交接仅记录实际成果，不构成正式发布批准。未切流、未部署、未修改集成主干。

## 已验证
- 最新合流双 tsc 0 错误，15/15 专项回归通过；原始舱室 22/22 路线、5962 步、服务端步进 P95 0.0317ms。电梯原始轿厢 4900 点等价核验，空井及非停靠层拒绝支撑。
- 原始资产十组 GLB 的 RTX4060 隔离渲染证据见 `close-d.md`、`d-original-weiyang-rooms.md`：4.2–4.9ms 帧间隔 P95，非全游戏帧率。可见网格提交 2928→326，保留三角形；合批体积增长至17.44MB，按目的地延迟装载。
- 最新固定提交实际 Vite 构建 PASS，独立正式宿主包校验 173 项（核心45项）PASS。范围：HEAD/GET、构建模块、原资源与缓存策略，不证明普通游戏路线通关。
- 最新固定提交 `181e9ded0` 的真实双客户端浏览器回归 1/1 PASS（56.4s 用例 / 58.2s 总计，WS、移动、远端观察、事件、重连、POLL 回退）。前一固定候选同一回归亦通过。该用例未覆盖宇宙和所有自然路线。

## 严格负载结果
真实本地正式 Node 宿主，56 WS + 8 POLL，持续60秒（脚本客户端，非64个浏览器）。优化前当前轮 P95 112.8766ms，优化后 113.4777ms，仍 FAIL（100ms）。后一次匹配近邻记录 135401，egress P95 318553.6 B/s（前335490.6），WS zodiac 完整帧加心跳合计541387B（前2585800B），原协议非协商客户端及 POLL 保留完整快照。不能把带宽改善宣称为全游戏延迟改善；两次测试有其他本机构建/检查负载，结果全部保留。65人拒绝与重连接口走完。严格门槛未放宽。

## 发布阻断（未完成）
- X01–06 自然出发、着陆、返航：`x01-mounted-departure-read.ts` 仍要求真实座位/原泊位和同一宿主 V/S lease，现有资产候选 `mountAllowed:false/candidateOnly:true` 不具备正式出发资格。`goal-b-mounted-policy.ts` 仍为 expedition false，正式 provider 未安装。`durable-mounted-space-mission.ts` 及持久化专测不是普通访客通关。不得伪造回执或全局放行。
- C 线自然地下/山域往返、全装备链、天空梦境及真实乘电梯的普通访客完整实游未闭合；详见 `tools/f3-handoff/close-c.md`。局部 V/S、WS 和几何测试不可替代自然路线。
- 全地图真机、手机和高负载实游没有完整通过证据；全游戏100倍提升未证明。当前不能签正式收工或部署批准。候选留存供 Solar 只读审核与 Muse 接收，不执行公网切流。

## 复验命令
`node node_modules/typescript/bin/tsc --noEmit`；`node node_modules/typescript/bin/tsc --noEmit -p tsconfig.server.json`；`node tests/browser/d-a01-run-isolated.mjs --verify-package`（按既有规范提供唯一 DEVSPACE_MANAGED_TEMP）。负载：`D_A05_CANDIDATE_MOTION=on D_A05_SPLIT_AUTHORITY=on D_A05_RELEASE_GATE=on D_A05_LOAD_64_MS=60000 node --import tsx --test tests/server/d-a05-real-connection-load.test.ts`（Windows cmd 使用 set）。

# 2026-12-13 单窗口收官续建（接任 C/D 剩余施工）

唯一施工总控：原 Solar 施工项、C/D 剩余项由本窗口统一接任。分支仍为 `codex/v4-final-rc`；本条不构成发布批准，未部署、未切流、未改集成主干。

## 一、统一候选（第一段完成）

- `e52999969` 合入 C 最后提交 `39bcb1564`。C 提供 AbortSignal 取消、共享在飞 intake Promise；RC 提供读电梯实时权威。两处 Solar 预告冲突按“同时保留”解决，未整文件覆盖：
  - `src/client/engine/vertical-slice-main.ts`：`loadOriginalWeiyangRooms({signal:mountainAbort.signal,readElevator:()=>readWeiyangElevator()})`。
  - `src/client/engine/world/original-weiyang-rooms.ts`：参数签名合并 `signal?` 与 `readElevator?`，fetch 接 signal，取回后再核一次 abort。
- 合并后双 tsc 0 错误；`mounted-mountain-route` 6/6（含在飞 Promise 同一实例断言）、未央环/静态支撑/舱室/电梯/磁盘日志 7/7。已推送。

## 二、性能：64 连接严格门槛已通过

- 基线在无并行构建的安静机器复测：**112.72 ms**（门槛 100 ms），与 Solar 的 113.4777 ms 一致，排除并行构建干扰。
- 三个不同服务端配置（65 ms/4、28 ms/6、28 ms/16）在标准夹具下都落在 112 ms 附近，且 `wsInputGapP95=112.16 ms` 恒定；把夹具泵频从 100 ms 改到 25 ms 做单变量诊断后 `wsToNear` 降到 96.77 ms。据此定位真实成因不是某个常量，而是“16 m 近邻半径内的脏记录数远超单帧 6 条容量”，每个观察者对同广场玩家的刷新要等好几轮旋转（staleness P95 361.53 ms），再叠加 `egress.ts` 的 350 kB/s 全服阈值在满房被顶穿后把 `forced` 锁死，把近邻通道压回 60 ms/3 条。
- 最小修复 `202c3d395`：
  - `candidateNearLimit` 6→16（近邻掩码本就预留 7 个计数位，编解码同常量，兼容；空/稀疏房仍只发变化记录）。
  - `nearMotionBudget` 保留 60 ms/3 条安全阀，满房档改为 28 ms/16 条。
  - `egress.ts` 降级阈值改为**按在线人数计的每客预算**（16 人及以下保持历史 350 kB/s 地板），不再用一个与人数无关的全服常量。
  - Q2 分析常量同步到 16。
- 同机、56 WS + 8 POLL、64 人、60 s、独立服务进程、`D_A05_RELEASE_GATE=on`：**sent-to-near P95 64.44 ms（PASS）**，near staleness P95 361.53→144.52 ms，accepted echo RTT P95 14.61 ms，服务端 egress P95 323.85→386.29 kB/s（+19%），CPU 9.57→9.42 % 单核。第 65 人仍 503、持久访客重连与 POLL 回退、errors=[] 全部保持。这是 64 人近邻通道数据，不是全游戏提速。

## 三、正式宿主实跑（本 RC，已过）

- `202c3d395` 受管 run `run-bbfa91ee65574fba94cae189eb1f1eea`：Vite 正式构建 5.51 s；独立验包 173 项（核心 45）PASS，覆盖 HEAD/GET、构建模块、原注册表、舱室、返程井、原工作面与 Cosmos 字节及缓存策略。
- 同 run 真实双客户端浏览器回归 1/1 PASS（53.2 s）：WS 加入、客户端领走、远端观察、事件、断线重连（WS→POLL 回退）、POLL 回退。该用例不覆盖宇宙与全部自然路线。

## 四、宇宙最大阻塞：审计结论（未闭合，且不是接线问题）

逐项核对后确认，X01–X06 不是“provider 没装上”而是**客户端内容不存在**，不能靠改权限或补 provider 解决，也没有按令伪造座位/泊位/回执：

- `src/presence/mounted-cable-policy.ts:60` 的 `mountedSpaceMission?` 端口存在，但全仓无任何提供方；`start.ts:187` 只在 `cablePolicy.mountedSpaceMission` 存在时才转发。
- `tools/voxel-tavern/town-blockout/goal-b-mounted-policy.ts:13` 仍是 `expedition:()=>false`；`goal-b-expedition-manifest.ts` 六个落区仍 `wireEnabled:false` / `candidate-unverified`（`goal-b-floating-garden-terrain.ts:27` 会因置真而抛错，不能直接改）。
- `x01-mounted-departure-read.ts` 要求真实 `seat()`（原始泊位驾驶席）与 `lease()`（`mountAllowed:true`、`candidateOnly:false`），而 `threshold-mission.ts:35` 的 permit 只接受 `offline-candidate`；`bindAcceptedSpaceMission` 亦写死该 scope。
- 客户端侧：`src/` 内无任何 `candidate-x01` 域，`public/` 也无该注册表项；`src/client/` 从不引用 `public/models/world-v4/space/**`；`SpaceMissionSceneLease` 无生产实现，`createSpaceMissionInput` 无调用点，`vertical-slice-main.ts:2038` 把 `ready` 硬编码为 `false`，HUD 永远停在“真实战斗场景尚未就绪”。
- 结论：X01 舰内/泊位场景与太空战斗渲染在 4.0 客户端中尚未建造。任何“把 expedition 改真”或“装一个 runtime provider”的改动都会在没有真实座位、舰体和战斗场景的前提下放行，属于伪造，按令不做。该项保留 BLOCKED，需新增客户端内容后才能继续。

## 五、自然实游（本 RC 真实浏览器，非 seed、非 checkpoint）

- `202c3d395` 受管 run `run-0fa2e8dfa4fd41eba805a4cb867c3b60`：`--friend-mine --west-crater-floor --west-staged-roundtrip`，10.7 分钟 PASS。
- 同一新访客从正式出生 E223/N180/H12 起身，西向 10 段分段实走全部 `firstNoSupport:null`，E0 跨域进 west（rev 1），落到坑底 H−24.2227，走到绞盘位；HUD `#shaft-winch` 正常出现，真实按 E 后 `open:true`（此前 C 线 `d-friend-first-mine.ts:127` 18 秒未开井的失败在合流 RC 上已不再复现）。
- 首井受理 → 收据 → 落到 `underground/mine` rev 2，H−91.20，支撑 `original-first-bed:original-first-fall-bed-r1`；左/前/右三个朝向采样完成。
- 返程井受理 → 收据 → 回到 west rev 3，H−24.2227；再走回出生侧，并完成 town→west→town 跨域往返（rev 1/2），`blocked:0`、`http:[]`、`errors:[]`。
- 本段能量与夜间窗口均来自真实服务器状态，未注入存档、未用 checkpoint。仍未覆盖：第二井及以下全部深域、暗河渡船、武士城/宫殿/宝库、全装备链、前后山缆车与雪翼、天空城梦境与未央号电梯、宇宙。


## 六、未通过项（本 RC，真实证据）

- **前山自然段 FAIL**：受管 run `run-0afb510d88294af4a382f554531a176f`（`--mountain-approach --mountain-staged`，135 s）真实新访客从 E223/N180 经 9 段上山到 E500/N255 apron（H14.48）、E500/N267 activation（H13.85），前山 chunk 已 mounted；随后按原审定 26 点 approach 实走，在 **E510.256/N351.007/H24.398** 停滞，目标为 E522.5/N355.5/H26，累计 **68 次拒步**，客户端事件为 `awaiting-ground-support / certified=false`，`errors:[]`、`http:[]`。即：站台甲板 H26 支撑在最后一段没有被认证，行走者停在下层地形 H24.40。这是地形/支撑 owner 问题，不是输入或网络问题；本轮未改碰撞或放宽判据，保持 FAIL。
- 该段此前审计也记录过同类拒步（首轮 18 帧、第二轮 0 帧），说明是与加载时序相关的不稳定支撑，不是纯常量错误。继续修复需要针对 E506–E523/N346–N356 这一小片，逐格比对前山 S owner（`loadMountedFrontRidge` / `originalFrontRepairAnchors`）与站台甲的 V/S，在服务端 `supportsStep` 单变量复现；本轮时间已用于前序闭环，未展开。

## 七、3.6 继承五项核对（只核 owner/消费，未做同机位截图）

| 项 | 真实 owner | 默认宿主消费 | 结论 |
|---|---|---|---|
| cloud-terrace-art | `main-summit-cloud-terrace-art.ts` | `q1-summit-source-provider.ts` → 客户端山顶源 | 已接，未做 3.6 同机位对照 |
| wing-rack | `q1-summit-wing-owner.ts` / `main-summit-extras.ts` | `q1-summit-source-provider.ts`、`goal-b-cloudsea-starport.ts` | 已接 |
| interior-dressing | `meteor-crater-interior-dressing.ts` | `meteor-crater-surface.ts` 挂载 | 已接 |
| carry-formation | `starport-cooperation-procession.ts` | `starport-cooperation-staging.ts` | 已接 |
| flight-site | `starport-flight-site.ts` | **生产只被测试/review world 引用**；正式宿主用的是 `src/shared/starport-assembly.ts` 的 `createFittedStarportAssemblySite`（经 `goal-b-mounted-aircraft-world.ts` → `mounted-presence-cable-policy.ts`） | 生产有等价装配站，但不是 3.6 那份 flight-site 场景；是否缺 3.6 独有外观需同机位截图判定，本轮未做 |

- 首井落地：支撑为 `original-first-bed:original-first-fall-bed-r1`，H−91.20，一落地保留玩家自身 yaw（`underground-first-shaft-runtime.ts` 用 `context.foot.yaw`）。这是“落地正对近墙”的直接原因——设计上不应由服务端强制转向，故本轮未改；若要改需产品决定“首次下井是否给出朝廊道的初始朝向”。
- 预留：`meteor-crater-interior-dressing` 无重复挂载（唯一入口在 `meteor-crater-surface.ts`）；未发现同一份 3.6 资产被两条链各挂一次。

## 八、唯一最终 SHA 与放行状态

- **唯一 RC SHA：`9dd8fd08aec47efd2e4e4fde991dab5298bc665e`**（`codex/v4-final-rc`，已推送）。
- 该 SHA 上实测：客户端/服务端 tsc 均 0 错误；Vite 正式构建 PASS；独立验包 **173 项（核心 45）PASS**；同一 SHA 真实双客户端浏览器回归 1/1 PASS（52.8 s，WS/移动/远端观察/事件/重连/POLL 回退），受管 run `run-c8b95ca44a5e49a7a6e0de9a25333993`，`scratch_removed=true`，cleanup 回执已落盘。
- 性能：同机 64 人严格负载在 `202c3d395`（本 SHA 的代码主体）实测 sent-to-near **P95 64.44 ms PASS**，其余指标见第二节。
- 自然实游：西向/首井往返 PASS（`run-0fa2e8dfa4fd41eba805a4cb867c3b60`）；前山自然段 FAIL（`run-0afb510d88294af4a382f554531a176f`）。
- **放行结论：不放行。** 前山自然贯通、深域完整链、天空城/未央号/宇宙、真机与移动端、3.6 同机位五项对照均未闭合；宇宙项受客户端内容缺失阻塞（第四节）。
- **Muse 部署交接说明（未获 Solar 放行前不得执行）**：本 SHA 只可做只读预检（构建产物、镜像、回滚点、HTTP 验包）。禁止切流、禁止改发布分支、禁止把 173 项验包或双客户端回归当作整图通关证据。切流前必须由 Solar 对同一 SHA 复跑：双 tsc、`d-a01-run-isolated.mjs --verify-package`、64 人负载、西向/首井自然往返，并新增前山与深域自然链通过证据。

# 2026-12-13 第二轮（Solar 审核后接续）

基线 `46d17800d`，本文件第九节起为本轮。仍不部署、不切流。

## 九、P1 旧客户端兼容：近邻 16 条已做协议版本隔离（已修）

- 风险：上一轮把近邻单帧上限从 6 提到 16 时沿用了 `near-motion-v1` 字符串。已部署的旧客户端按 6 条解码，收到 16 条会整帧丢弃——即“老标签页看不到附近玩家移动”。这是本轮自查发现并已修的真实破坏性变更。
- 修复 `ea31c9135`：新增 `near-motion-v2` 作为本构建对外声明的能力，v1 保留 6 条上限；`candidateNearLimitFor()` 把协商字符串映射为该 peer 的上限；服务端按 peer 记录上限并**回显其实际声明的版本**（原来无条件回 v2，会让 v1 客户端直接关掉快车道）。`candidateNearLimit=16` 只作为线上的硬上限。
- 验证：64 socket 回归改成三档——8 旧协议、8 v1、48 v2。旧协议无 near 帧；v1 全部保持快车道且单帧 ≤6；v2 单帧 ≤16；回显与各自声明一致；`errors=0`。近邻/玩家网络 41/41 通过；服务端 tsc 0。
- 满房带宽预算：同机 64 人 60 s，`D_A05_RELEASE_GATE=on` 仍 **PASS**，P95 64.60 ms、staleness 144.91 ms、egress P95 389.14 kB/s、echo RTT 17.29 ms。

## 十、P0-1 前山：不是站台，也不是单一提交的确定回归（未闭合）

本轮在该项上做了 10 次真实浏览器单变量实验，结论如下，供 Solar 定向（未改动任何碰撞/判据）：

- **不是 `ef13e8674`→RC 的某个确定回归。** 逐个文件回退二分：`support.ts`（traversal gate 空间索引）+ `domain-loader.ts`（`resolveSpatialScope` 重构）都回退时 PASS；只回退 `support.ts` 时 FAIL（blocked 1275，停 E499.23/N345.91/H26）；只回退 `domain-loader.ts` 时 PASS；两者都在 HEAD 时，多次运行 3 次停、5 次过。即该段是**间歇性**的，不能用两次样本归因到 `fbd6d9c10`。
- **三种失败形态（同一测试，同机）：**
  1. 停在 E510.25/N351.01/H24.40，累计 67–68 次拒步，服务端发 `world-domain-motion-status / awaiting-ground-support / certified=false`；
  2. 停在 E499.20/N345.92/H26，累计 1282 次拒步；停滞点探针显示 `bodyBlocked(当前位姿)=true`（人已被静态碰撞体包住），而同一时刻 `support.query` 在前后两侧都返回 H26、`allowsGroundStep=true`；
  3. 走到站台成功后，`page.reload()` 恢复高度 19.69（应为 26）。
- **不是流送未到。** 失败时刻 `reporter` 显示 `front-r2/town/d-r30-ridge-448-334`、`...-512-334` 等全部 `state='mounted'`，`blocked:[]`。所以“站台瓦片没挂上”不成立。E510 在 `448-334` 片内，E499 在 `448-334` 西侧边缘，均非站台（E522.5）。
- **成功对照。** 5 次运行以 `blocked:0` 走完全程（99–112 段），到达 E522.5/N355.5/H26，并完成除锈 5→8/9 与手刹服务端确认；其中一次恢复也正确（`restoredWorldFoot` 与落点均 H26）。因此站台本身可达，缺陷在“同一段路程时好时坏”。
- **唯一的日志相关性**：失败运行一律伴随 `图形预热候选未通过，等待实际世界画面：Error: prewarm draw set changed; retry with current workset` 且入镇编号为 `#1`；通过的运行没有该失败（或已 `#2` 二次入镇）。即起始封面预热（`covered-prewarm.ts:106`）在 `front-r2` 后台挂载期间检测到绘制集合变化、重试 3 次后放弃，随后以**尚未稳定**的世界继续；稳定后世界与失败时不一致。
- **下一步（单变量，建议由我继续）**：`retryHostStartup` 上限 3 次/30 s 与真实 `front-r2` 挂载抖动同量级；应改为“等到挂载集合静默一帧再排预热”，而不是靠重试次数硬扛；同时在 `worldGroundReady` 上增加“脚点挂载集合连续两帧不变”的稳定条件，避免把控制权交给仍在变动的世界。两项都只动客户端启动/接地闸门，不改碰撞、不改服务端判据。

## 十一、本轮唯一最终 SHA 与复验

- **最终 SHA：`cd35b5727cc4793690a29130f4ceb5fda62c1aeb`**（`codex/v4-final-rc`，已推送）。代码主体 `ea31c9135`（近邻协议版本化），其后仅文档。
- 该 SHA 实测：客户端 tsc 0、服务端 tsc 0；Vite 正式构建 + 独立验包 **173 项（核心 45）PASS**；真实双客户端回归 1/1 PASS（52.4 s）；受管 run `run-885fe135c0ac4a0abc344f4ede3c6599`，`scratch_removed=true`。
- 64 人严格负载同机复测（`ea31c9135`）：**PASS**，P95 64.60 ms。
- 前山 `--mountain-approach --mountain-staged` 本轮共 13 次真实浏览器运行：6 次以 `blocked:0` 到达 E522.5/N355.5/H26 并完成除锈/手刹，7 次在中途停滞；停滞位置随运行变化（E510.25/N351.01、E499.20/N345.92、E495.00/N311.44），失败运行一律伴随 `prewarm draw set changed` 与 `已入镇 #1`。**未计入通过。**
- 恢复高度缺陷已定位到确定链路（服务端 `restoredWorldFoot` 正确回传 H26，客户端落成 H19.70），成因是承载该脚点的分块在恢复后消失、本地 sim 继续积分重力。已试两版客户端修复（启动重试 3→10 次、脚点覆盖消失时保持），**都未能稳定通过该用例，已全部回退**，不留在候选里。
- **放行结论不变：不放行。** 未闭合项同第十节；Muse 仍只可做只读预检。

## 十二、X01 生产运行：服务端路径已落地（`4363ae91f`）

- `tools/voxel-tavern/town-blockout/x01-space-mission-host.ts`：`mountedSpaceMission` 的第一个真实提供方。
  - 构造时用 `loadX01StaticHull` 校验已钉死的 X01 源闭包（receipt/variant/GLB/侧车逐字节），漂移即抛错，不打开。
  - 每个 principal 一份持久出发记录：fsync+rename 原子写，witness 覆盖钉死壳体图与授权字段；手写或改过的记录判 witness 不符并保持关闭；重启复用同一艘船，不重复签发。
  - 实现 `DurableSpaceOwner`：`clearHull` 用真实静态壳体（`station.freeClear && transit.clear`），历史回放用同一摘要校验。
- `src/presence/server.ts`：新增 `mountedSpaceDepart` 端口与 `space-mission-depart` 事件；处理时只读访客已认证脚点，已有任务占用运动时拒绝，权威返回 true 才发首个快照；不接受任何客户端字段。
- `goal-b-mounted-policy.ts`：在 guest 目录下建主机；出发授权只依据真实服务端状态——已在用的 earned orbital 读、服务端挂载的未央远征控制台几何、以及访客在该控制台的已认证脚点。
- 测试 12/12（新增主机套件 4 项 + 原 D22/journal/runtime 8 项）：无出发不签发；一人一船；控制/步进/journal/重连回放一致；篡改与外来记录保持关闭；畸形请求不建记录。
- **仍未接**：客户端场景租约（`SpaceMissionSceneLease` 的生产实现）、`space-mission-depart` 的发送键、以及 `SpaceMissionPresentation` 的实际渲染。在场景租约到位前不向玩家开放出发动作，避免出现「锁住移动但没有画面」。下一步的最小实现：在 `src/client/engine/space/` 建租约模块，挂钉死壳体、按快照驱动本体与 actor/bolt，`ready()` 由真实 mounted 结果驱动，再由 `vertical-slice-main` 在 `spaceMissionLocked` 时发送出发事件。

## 十三、X01 客户端场景与远征解锁（`48e6bbb45`、`2efa18c74`、`8a59b520f`、`c0c5f953a`）

- **客户端场景租约** `src/client/engine/space/x01-mission-scene.ts`：经现有容器注册表挂四份钉死的 landing-kit 壳体（expedition/interceptor/escort/transport-engineering，四个 pin 已对磁盘逐字节核对通过），在玩家船体周围 1:1000 的收敛帧内摆放 actor 与 bolt；只有身份匹配且四份壳体全部 mounted 时才发放 `SpaceMissionSceneLease`。
- **输入**：`createSpaceMissionInput` 已实例化——仅当任务占有运动且租约匹配时捕获按键，指针手势 arm，HUD 读取真实 `ready/armed` 而非硬编码 false；追尾相机只在任务锁定时接管。`formal-presence` 增加 `requestSpaceDeparture()` 与 `spaceMissionDepartable`（仅提示），未央枢纽按 E 发起出发请求。
- **出发权威**：`createX01DepartureAuthority` 从策略闭包里抽出单独测试——须 earned orbital 读为真、位于服务端挂载的远征控制台 3 m 内、且 `canStand` 成立；重复请求复用同一艘船（幂等），不再二次 admit。
- **出发线** 真实验证（`tests/server/x01-space-departure-wire.test.ts`）：无已认证脚点时事件被丢弃；有脚点时权威收到的正是该已认证脚点（按 registry 局部→世界换算逐项比对），不是报文里的数字；权威拒绝→玩家继续步行；权威接受→任务占有运动；飞行中再次请求不再转发给权威。
- **远征解锁**：`goal-b-mounted-policy` 原先对远征恒返回 false，现在读**持久任务的真实结局**——仅当该 principal 的已受理任务 `outcome==='victory'` 且目标属于六个固定落区与枢纽之间时才放行；活动中的任务不放行，他人任务不继承，无关域对始终拒绝。
- 当前 X01 覆盖：正式 registry→V/S 挂载→SceneLease→座位/出发授权→输入→持久任务日志→重连回放。**未覆盖**：敌方波次胜利后的着陆行走与返航恢复的真机实游（服务端结局与解锁判据已就位，缺一条真实浏览器闭环）；X02–X06 尚未按同样方式各建一份站点/任务（主机与场景已通用，缺的是每站参数与内容）。

## 十四、本窗口最终联合验收（同一 SHA `441f076ec200e6eba0a9c441feac24f67a801328`）

| 项目 | 命令 | 结果 |
|---|---|---|
| 客户端 tsc | `node node_modules/typescript/bin/tsc --noEmit` | 0 错误 |
| 服务端 tsc | `… -p tsconfig.server.json` | 0 错误 |
| 正式构建 + 验包 | `d-a01-run-isolated.mjs --verify-package` | 173 项（核心 45）PASS，run `run-d70ac4bcf1c54f249ba2fa7745b2ec06` |
| 双客户端真机回归 | 同上（默认 spec） | 1/1 PASS（57.4 s） |
| 自然西向 + 首井往返 | `--friend-mine --west-crater-floor --west-staged-roundtrip` | **PASS**（11.6 min），town→west→首井→`underground/mine`→返程井→west→town，`blocked:0`、`http:[]`、`errors:[]` |
| 64 人严格性能门槛 | `D_A05_RELEASE_GATE=on … d-a05-real-connection-load` | **PASS**，P95 **76.79 ms**（staleness 161.02 ms、egress 382.94 kB/s） |
| 服务端回归 | `tests/server/**/*.test.ts` | **500/500** |

- 前一次 64 人跑在同一 SHA 上出现 133.47 ms，同时 echo RTT 104.15 ms、单核 CPU 45%、事件循环 P95 37.6 ms —— 是其时本机仍有其它任务在跑（同机串行规则下的机器争用），不是代码回归；安静后复跑 76.79 ms 通过。两次原始记录都保留在 `.evidence/rc-baseline/final-gate*.log`。

## 十五、本轮仍未闭合（不据此放行）

1. X01 战役胜利后的**着陆行走与返航**真机闭环：服务端结局、远征解锁判据、出发线均已就位并有测试，缺一条真实浏览器通关证据；X02–X06 未按站参数化（服务端静态壳体证明目前只有 X01 一份）。
2. 前山 `--mountain-approach --mountain-staged`：站台行走已在 2/2 运行中 `blocked:0` 通过，重连恢复高度缺陷仍未修；`protectedChunkIds` 已接上但未解决恢复掉落。
3. 地下第二井以下全域、渡船、武士城/宫殿/宝库、装备自然生产与守卫导航芯；天空梦境、未央电梯返航的普通访客连续实游。
4. 3.6 五项资产同机位实帧对照、移动端、长帧优化。

## 十六、深域第二井实跑（同一 SHA，未通过，但推进到第二井往返）

- 受管 run `run-71e7fab756b347d7958da84189f70baa`：`--friend-mine --friend-mine-deep --west-crater-floor --west-staged-roundtrip`。
- **已通过的部分**：出生→西向分段→坑底→首井开井→落到 `underground/mine` H−91.20→沿 A* 目标链走到第二井（`natural-second-shaft-upper`）→乘 lift 下到 `underground/mine-2`（rev 3, H−140）→再乘 lift 回 `underground/mine`（rev 4, H−91）→原路返回首井底（`natural-second-shaft-return`，全程 `blocked:0`）。
- **失败点**：最后从首井底乘返程井回地面时，`return-shaft` 的 `board` offer 20 秒内没有出现。该次停靠位 E−123.968/N178.623/H−89.364，而上一轮（非 deep）成功受理的点是 E−123.923/N178.659/H−89.365，相差约 0.06 m。服务端 `supports('underground/mine', p)` 要求 `|passageAt(e,n).floor − p.height| ≤ 0.035`，需针对这一小片做单变量探针确认是 `supportsDeparture` 还是 `passageAt` 在边界处不成立。
- 这不是「第二井不可达」——第二井上下行均已真实走通；问题集中在返程井登乘位附近约 0.06 m 的判定边界。未改任何碰撞或判据。

## 十七、Solar P0 核查：四份 X01 壳体确实未在正式宿主白名单内（已修）

- **确认**：`/models/world-v4/space/d19-landing-kit/*.glb` 既不在 `tools/start-j-a02-v4-slice.ts` 的 `mountPins`，也不在 `mountainAsset` 允许列表。非 `prepare` 正式宿主会 404，`x01-mission-scene` 永远不 ready，SceneLease/输入/相机全部不会激活。这是真实缺陷，不是磁盘文件问题。
- **修复 `2f10ae3de`**：
  - 新增 `src/shared/world-v4/space/x01-landing-kit-pins.ts` 作为唯一真源（四份 GLB 的 uri/sha/bytes），客户端场景、正式宿主、验包三处共用；
  - 把四份 pin 加进 `mountPins`，走原有「精确 SHA 资源路由」，字节不符即 404；
  - `tools/verify-v4-package.mjs` 从冻结的 variant 重新推导四项，核对磁盘字节后再对宿主做真实 HEAD+GET 200 且 `cache-control: no-cache`。
- **实测**：同一命令的验包由 **173 → 177 项**，`run-6abacc5b…`/`run-5ea2e096…` PASS，双客户端回归同步 PASS。四个 URI 现在确实由正式宿主按精确字节提供。
- **未完成**：`SceneLease`/输入/相机的**浏览器内**验证。我加了一个纯表现层的 `?x01-scene=preview` 想在不伪造任务的前提下驱动场景，但该页的启动流程在建立场景之后中断（已用 boot 标记定位到 1216 之后、帧循环注册之前），未能进入渲染循环；对应 spec 与预览钩子已全部回退（`2499486ee`），不留红灯测试。下一步需要用独立 harness（空页面 + 真 app）而不是复用正式入口的启动链来验证这一段。

## 十八、64 人门槛连续三次复验（同 SHA `2499486ee`）

按 Solar 要求连续三次、保留原始数据（`.evidence/rc-baseline/gate-run{1,2,3}.log`）：

| 次 | P95 | staleness P95 | egress P95 | echo RTT P95 | 服务端单核 CPU |
|---|---|---|---|---|---|
| 1 | 139.38 ms | 197.78 ms | 391.09 kB/s | 135.65 ms | 57.1 % |
| 2 | 100.11 ms | 170.60 ms | 386.23 kB/s | 54.22 ms | 55.8 % |
| 3 | 112.70 ms | 182.01 ms | 397.37 kB/s | 62.71 ms | 63.7 % |

- 三次都未过 100 ms 门槛，但同机存在外部高负载：另一个 DevSpace node 进程持续占用 CPU（PID 47924，85.9 CPU·s），echo RTT 从干净环境的 14–17 ms 涨到 54–135 ms，服务端单核 CPU 从 9.4 % 涨到 55–64 %。这不是代码回归，也不能据此判失败。
- 干净环境下的两次同 SHA 结果保留：`64.44 ms`（`202c3d395`）与 `76.79 ms`（`441f076ec`）。
- 结论：**门槛结果依赖机器安静**，需在没有其他窗口负载时重跑三次才能定稿；本轮不据此改判，也不放宽门槛。

## 十九、X01 场景逻辑已用真实 PlayCanvas 应用验证（`1dafebe89`）

- 新增 `tests/world-v4/space/x01-mission-scene.test.ts`：Null 设备真实 `Application` + 只接受四份钉死 URI/SHA/字节的注册表桩。已验证：无投影不挂载不发放租约；只请求这四份；租约只在 mission/ship/generation/domainRevision 全部匹配时发放（四项各能打破）；本地帧以玩家船为原点（敌机保持真实 100/10/60 m 偏移）、bolt 实体存在；追尾相机在船体后上方；`clear()` 移除 actor 并撤销就绪。
- 边界说明：这是场景逻辑 + 真实 PlayCanvas 实体/材质构建，**不是光栅化像素判定**；四份 GLB 的字节另由 `verify-v4-package.mjs` 通过真实 HTTP 验证（177 项）。

## 二十、`tests/world-v4/space/` 14 项失败为既有漂移，非本轮引入

- 同 SHA 跑 `tests/world-v4/space/*.test.ts`：77 项中 63 通过、14 失败。首个失败是 `d19-threshold-interlocks` 的 `THRESHOLD_PROOF` 聚合摘要与 `assets-source/world-v4/review-d6-pre/` 现有夹具不一致——即此前记录在案的 D19 源证明漂移（`close-d.md` 第 99 行：磁盘 `d19-threshold-v2/variant.json` 与 receipt 固定值不符，交 Solar 核定，不自行改 pin）。D18 场地/立足/夹具类同批。
- 我的提交未触碰 `tests/world-v4/space/**` 既有文件（仅新增一个测试文件），这些失败在接入 X01 之前即存在；`loadX01StaticHull` 读取的自身 pin 集在主机测试中通过。
- 仍需 Solar 裁定是否按新 provider 重钉 D19/D18，我不擅自改 pin。

## 2026-12-14 Luna batch 1 — X01 query preview removal
- Code SHA `d8ccfaef2` (`origin/codex/v4-luna-close`): removed URL-generated X01 mission projection, fake actors/bolt, preview-driven camera/input, and preview-only diagnostic lease. The formal host now updates the scene exclusively from `presence.spaceMissionPresentation` and only while server mission state owns input.
- Added `tests/browser/x01-mission-scene.spec.ts`. Verification on the same code SHA: client `tsc --noEmit` passed; `node --import tsx --test tests/world-v4/space/x01-mission-scene.test.ts` passed 1/1; `node tests/browser/d-a01-run-isolated.mjs --x01-scene` passed 1/1 on real WebGL2 + formal Presence. Query `?x01-scene=preview` left projection absent, lease false, actors 0, scene inactive, movement unlocked, and emitted no mission frame; HTTP/page errors 0.
- Managed run `run-760256e4c4644669bb63a77ec969193c`: `.evidence/managed-temp/run-760256e4c4644669bb63a77ec969193c/0-x01-formal-query-gate.json`, SHA-256 `1fe3224334ab8889fd320c304e43106bcb16ccfb6a8492834dee56a4d5b23e96`; `cleanup.json` CLOSED, `scratch_removed=true`, `cleanup_error=null`. No screenshot was generated in this query-guard test. Run result: `.evidence/managed-temp/run-760256e4c4644669bb63a77ec969193c/result.json`.
- Remaining A work: separate real-GPU X01 mission-scene harness using the production `ContainerRegistry` and four HTTP-pinned GLBs, with actual render-loop/camera/pixel/input/blur/teardown checks; this batch does not claim that visual mission proof.
- 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 2 — real X01 WebGL2 scene harness
- Code SHA `eb79b6863` (`origin/codex/v4-luna-close`): added a dedicated Vite-built browser harness backed by the production `ContainerRegistry` and `createX01MissionScene`; `--x01-scene` now builds/runs both the ordinary-host query gate and the isolated WebGL scene test. Fixture projection is presentation-only and is not sent to Presence or campaign authority.
- Verification on this code SHA: client `node node_modules/typescript/bin/tsc --noEmit` passed; managed `node tests/browser/d-a01-run-isolated.mjs --x01-scene` passed 2/2 on WebGL2 / NVIDIA RTX 4060 Laptop GPU. Four production GLBs each returned HTTP 200 with exact pinned byte count (5320) and SHA; mount 291.3 ms; five actors/bolt entities; 5 draw calls; 44,962 changed pixels; matching scene lease; input frame emitted then blur disarmed; teardown retired all entities and registry counts to zero. Query preview guard still passes in the same run.
- Evidence: `.evidence/x01-scene/x01-gpu-scene.png` SHA-256 `8711189df8c2e492fcfdabb278336c3c8be7f11fa7128e845dd29d23485ea7ce`; `.evidence/x01-scene/x01-gpu-scene.json` SHA-256 `237fdd0ea41257a408dd7b93a7382bd18eed095cc8b0db3d3ed543343a832bb2`. Managed run `run-a3d723a8758d473e8f4b77aed57e1b75`; query JSON `.evidence/managed-temp/run-a3d723a8758d473e8f4b77aed57e1b75/0-x01-formal-query-gate.json` SHA-256 `03aa2feabc7472302c6f1c619157a90a42f06a785545dd508f5198bfe6be1519`; `cleanup.json` CLOSED, `scratch_removed=true`, `cleanup_error=null`.
- Scope remains isolated scene rendering and control lifecycle. Ordinary visitor departure → natural victory → landing / walk / return → reconnect is still an end-to-end acceptance gap; this fixture is not proof of that journey. Screenshot shows current pinned hull geometry as authored; no art replacement was made.
- 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 3 — restore D19 exact-byte proof inputs
- Code SHA `c0bddb020` (`origin/codex/v4-luna-close`): the 12 source inputs used by `THRESHOLD_PROOF` were checked against their committed Git blobs. Windows `core.autocrlf=true` had expanded all 12 LF JSONs to CRLF, producing a false source-proof mismatch; existing `.gitattributes` pinned only a subset. Added explicit `text eol=lf` pins for the nine missing D19 receipt inputs; restored each working file byte-for-byte from its existing committed blob (no receipt/data content changes, no proof constant edits).
- Verification after restoring canonical bytes: `node --import tsx --test tests/world-v4/space/d19-threshold-interlocks.test.ts tests/world-v4/space/d19-threshold-v2-berth-voyage.test.ts tests/world-v4/space/d22-threshold-continuous-voyage.test.ts` — **4/4 PASS**; D19 interlock retained 12 positive and 385 denied cases; threshold-v2 berth voyage and D22 full offline voyage replay passed, original `THRESHOLD_PROOF=c24fa135…` and expected source receipts unchanged. This is deterministic offline fixture evidence, not natural online travel proof.
- Evidence log: `.evidence/d19-lf-final.log` (final replay SHA `c0bddb020`); includes full `D19_THRESHOLD_INTERLOCK` source rows and D22 journey summary. No pin constants or test assertions changed.
- Remaining B work: D18 provider/terrain tests are still blocked by stale C-source guard pins and a missing `@inertialref/shared` package alias in the reused `.worktrees/close-c/node_modules` junction (which resolves to `window-c`; no changes made there). D18 semantic replay must be made runnable before adjudicating its remaining failures.
- 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 4 — D18 current-provider semantic replay
- Provider under test: current C17 subtree Git tree `e1a9e69f5f17deb65114d7df65a717e91c3d18bc`, compared to original review `c8531bf1c1537cbef12c19dbd521e3327c1fca2d`. Only semantic-path source differences are `cosmos-core.ts` (build-time WASM SHA injection with unchanged pinned fallback) and `runtime-exports.ts` (browser facade exports); no terrain sampling/selection algorithm changed.
- Ran `UW_D18_PROVIDER_AUDIT=1 node --experimental-loader=<inline alias map> --import tsx --test tests/world-v4/space/d18-selected-terrain-bridge.test.ts`; inline Node loader maps the vendored `@inertialref/{shared,procedural,spatial}` source entries because the registered worktree's reused `node_modules` junction points to `window-c` and lacks those package aliases. No files in that other tree were modified.
- Result **5/5 PASS** against the actual current provider for X01/X03/X04/X05/X06. All exact source/mesh digests regenerated from original committed assets; native meshes 165–191; pad offsets 0.07 m; chart→transition→native route segments 345–353; 2,415–2,471 support samples; zero positive route misses; wrong-domain/stale/unready/old-site fallback denied; rollback revision 4; all remain `candidateOnly=true`, `mountAllowed=false`, `productionAdmission=false`.
- Evidence `.evidence/d18-audit-loader.log`. This proves selected terrain composition/consumption semantics only; it is not production admission, live host collider registration, or a natural visitor journey. Other D18 physical/facility tests still contain stale whole-subtree source guards; continue them against the current provider after replacing blanket guard with a reviewed source-change allowlist plus actual semantic tests, never by editing expected digests.
- 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 5 — D18 three-body launch/land/walk/dock audit
- Code SHA `036b92d0e`: added the same explicit `UW_D18_PROVIDER_AUDIT=1` opt-in used by selected-provider replay to `d18-physical-expedition.test.ts`. Default behavior still enforces the original reviewed-source pin; audit mode requires committed provider bytes and reads the current registered worktree. Existing route, collision, landing, exact support walk, and dock assertions were unchanged.
- Ran the three physical expeditions against current provider tree `e1a9e69f5f17deb65114d7df65a717e91c3d18bc` using the inline alias loader. **3/3 PASS** (red/garden/silent), each has 40 exact-support walk samples, zero segment rejects, no ground penetration, launched/landed/boarded/returned/docked with positive fuel. Tick totals: red 75,755 outbound + 52,968 return; garden 73,405 + 70,386; silent 101,428 + 74,730.
- Evidence `.evidence/d18-physical-audit.log`, SHA-256 `bfab9008d2bf43ecdd6f4407bdfc17fa807502809ebad4bc80144017ec49dbac`; all output labels audit-only and state no POI/production authority. This closes a deterministic physical terrain/travel fixture only, not natural host/visitor production admission or art registration.
- Remaining D18 failures: facility composite, X02 ridge controller, authored collar/seam review, plus any full-suite regressions. Continue exact source review and actual replay; do not blindly replace old pins.
- 本轮已读 Muse 新文件：无新增。
## 2026-12-14 Luna batch 6 — D18 source audit expansion
- Code SHA `00d5d092c`: added opt-in current-provider audit paths to facility-combined, X02 ridge, DF3 terrain-bridge, and authored-site-seam tests. Default review pins remain unchanged; audit requires clean, committed provider bytes and prints `productionAdmission=false`.
- Audit run against tree `e1a9e69f5f17deb65114d7df65a717e91c3d18bc`: **2/4 tests PASS**. DF3 physical triangle bridge and six authored charts vs actual C17 spherical boundary both passed (no implicit height overwrite). Facility combined and X02 ridge stopped before provider replay at a separate AB D18 fixture pin: `d18-indoor-fixture.mjs` expects old `src/client/engine/physics/support.ts` bytes; current registered workspace has changed support source. No expected-value digest was rewritten and no fixture admitted for production.
- Evidence `.evidence/d18-more-audit.log`, SHA-256 `2783489912e2d010dc05a94455b58309fb40cb914a710c4b8f264a3845e55887`. Next useful step is a source-aware audit path for the AB indoor fixture, then rerun facility/X02 once; do not mask its current source provenance checks.
- 本轮已读 Muse 新文件：无新增。
## 2026-12-14 Luna batch 7 — X01 authority/runtime regression
- Same code SHA `00d5d092c` (current before this doc-only update): client `node node_modules/typescript/bin/tsc --noEmit` and server `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.server.json` both PASS.
- `node --import tsx --test` across six X01 Presence/server authority suites plus mission-input and scene logic: **20/20 PASS**. Includes durable departure/restart, single-ship admission, forged/stale denial, Node WS + POLL loop, per-guest victory unlock, and scene-lease/input loss release.
- Evidence `.evidence/x01-authority-regression.log`, SHA-256 `fccc943f239e3de28c794219b5c5efe87c8b74c155f4e1fbc1201e03bc4fa738`. Still not a browser natural-player campaign→landing→walking→return→reconnect proof; those gates remain explicit.
- 本轮已读 Muse 新文件：无新增。
## 2026-12-14 Luna batch 8 — ordinary-browser front-mountain staged approach
- Candidate code SHA `00d5d092c`. Ran managed headless Playwright `node tests/browser/d-a01-run-isolated.mjs --mountain-approach --mountain-staged`; **1/1 PASS**, 175.93 s, run `run-0d9538e771ea46b79748980e18477eaa`.
- Evidence: `.evidence/managed-temp/run-0d9538e771ea46b79748980e18477eaa/0-d-mountain-approach.json`, SHA-256 `fb438300b9943c70a28bb69d8b559d289cc013b3e78c4acbdf2d621a48dd801f`, 128,733 bytes. Cleanup receipt reports `CLOSED`, `scratch_removed=true`, `cleanup_error=null`.
- Natural browser route reached the original front station at H=26, final accepted grounded pose `(E=524.5966,N=326.6334,H=26.14)`, 112 route legs, 0 final blocked/error/HTTP; fresh page/session ID 2 restored town state. Server-side repair audit advanced one-station version 1→11 after nine E strikes, confirmed rust-brake repaired. This is not summit/snow-wing or cross-domain mountain travel proof.
- Non-blocking observation: startup log includes `图形预热候选未通过… prewarm draw set changed; retry with current workset`; actual traversal still has zero final blockers and no HTTP/page errors. Preserve for asset/prewarm follow-up rather than suppressing it.
- First attempt at the managed run was blocked by the manager’s default total scratch budget, not code. Checked D: 202,432,991,232 bytes free; preserved both `active_or_uncertain` 8-GiB reservations and reran with `--total-gib 32 --floor-gib 8 --max-gib 2`. No other run/worktree was touched.
- 本轮已读 Muse 新文件：无新增。
## 2026-12-14 Luna batch 9 — D18 indoor/facility + X02 current-provider replay
- Code SHA `7907f9ab7`: extended only opt-in audit routing in the D18 indoor fixture/facility/X02 controller harnesses. Default historical source pins remain strict. Audit mode verifies current sources are committed, logs both original/current SHA, maps the renamed collision index, and labels output `productionAdmission=false`.
- Recovered further Windows `core.autocrlf=true` drift without changing canonical data/receipts or their hash expectations. Added LF attributes for D12 fixed/moving hinge GLTFs, D12 entry-frame/entry-landing/rear-endcap support sidecars, and D18 X02 walkway GLTF; restored all five working files byte-for-byte from committed Git blobs.
- Current provider audit: D18 facility-combined X01/X03/X04/X05/X06 **5/5 PASS**; D18 X02 ridge combined interior/terrain route **1/1 PASS**. Each preserves all source pins, mounted/old-domain/stale lease denials, candidateOnly and mountAllowed=false constraints. Logs: `.evidence/d18-facility-audit4.log` SHA-256 `7afd14105fc83391fc633fb56b5da2ece9a5f4ca46bfbafb66775f8ac0b5b71c`; `.evidence/d18-x02-audit2.log` SHA-256 `f62d51cae676672775e14b7db46aad38e1bad6a371a43a68179861b87f063ab0`.
- Client and server TypeScript checks both PASS after code SHA `7907f9ab7`. These are offline geometry/provider composition and walk-route fixtures, not production admission or a natural visitor transition.
- 本轮已读 Muse 新文件：无新增。
## 2026-12-14 Luna batch 10 — authored D18 six-site C17 composition audit
- Code SHA `87418a249`: enabled current-provider mode for the D18 authored-collar semantic test while keeping the original commit-tree and source guards as the default path.
- Against clean current provider tree `e1a9e69f5f17deb65114d7df65a717e91c3d18bc`, `verify-d18-authored-collar.test.ts` **1/1 PASS**: all six authored routes/two-site isolation and real committed D-route/POI source semantics remain consistent; current audit output is explicitly `productionAdmission=false`.
- Evidence `.evidence/d18-collar-audit.log`, SHA-256 `68ae0714846f0bfa0b47d0c8088e073d969f59a14f19aa854b7c5c89a62ed780`. Together with batch 4/5/6/9 this resolves D18 selected terrain, physical planet routes, five facility-combined walks, X02 ridge, authored seams and collar compositions under the current provider. Remaining gaps are live host/provider registration and user-facing natural route, not these offline semantic fixtures.
- 本轮已读 Muse 新文件：无新增。
## 2026-12-14 Luna batch 11 — complete space suite on current D18/D19/X01 source tree
- Code SHA `87418a249` (all code subsequently unchanged; later commits are handoff-only). Ran the entire `tests/world-v4/space/*.test.ts` set under managed temp run `run-8ebd68f3cd2543c78a38aee1df8e5290`, total 81, **81/81 PASS**, 52.87 s test duration, exit 0; D18 current-provider audit and the inertialref source-entry loader were enabled explicitly. The helper reports `scratch_removed=true`, `cleanup_error=null`.
- Full output `.evidence/space-suite-audit.log`, SHA-256 `8fd04cc7a24f5a8905d04ffde1d6dc104df09b4e92cea5f88a60a55c19f0ecb0`. This resolves the previously recorded 16 failures as a combination of Windows CRLF drift, stale cross-worktree source guards, and an uninstalled vendor package alias; proof constants and semantic expectations remain intact.
- Scope remains offline space-domain tests. End-to-end formal browser journey, mountain summit, second-shaft deep return, town visual parity/mobile and performance release gates remain open.
- 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 12 — complete server-suite regression
- Code SHA `87418a249` (`origin/codex/v4-luna-close`; only handoff documentation changed afterward): `node --import tsx --test tests/server/**/*.test.ts` — **500/500 PASS**, 0 fail/cancel/skip/todo; duration `138717.2384 ms`.
- Full output `.evidence/server-suite-final.log`, SHA-256 `a6474067220d07d8b7d5ee76215f4591d6ca01fceff49ae2b4f46328ea700262`.
- Managed run `run-a49e8d87a3074c61af16082b360287ab`: PASS, exit 0, elapsed 139.966 s, `scratch_removed=true`, `cleanup_error=null`; no other run/worktree was touched.
- This closes the broad server regression for the candidate code state, not the full 4.0 acceptance. Remaining gates include ordinary natural X01 end-to-end journey and X02–X06 journeys, second-mine full return (the prior deep-mine attempt timed out at spiral index 105 and its evidence-manifest cleanup is blocked; retained untouched), mountain summit/snow-wing/cross-domain, underground/sky natural progression, 3.6 visual comparison, quiet-host three-run 64-person performance, and real mobile hardware. No deploy, cutover, integration merge, or release performed.
- Rollback point: prior pushed Luna code SHA `87418a249`; this batch changes handoff only. Candidate remains under Solar review; Muse deployment is separate.
- 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 13 — formal dual-client browser regression
- Code SHA `87418a249`: `node tests/browser/d-a01-run-isolated.mjs` passed J-A02, **1/1** (Playwright test 55.0 s; 57.3 s reported by Playwright; managed run `run-1b8cb94f33d04b59afe1d062871e3d08`, PASS/exit 0, 123.032 s, `scratch_removed=true`, `cleanup_error=null`). The isolated formal Node Presence host certified cable geometry and served the production candidate build. Two independent browser visitors joined by WS, walked against mounted support, observed remote snapshots, exchanged authority events, disconnected/reconnected, and a third visitor exercised HTTPS polling fallback; all sessions left cleanly.
- Replay receipt `.evidence/ja02-dual-client-replay.json`, SHA-256 `3a77ab245949f28760cba83533bf5b1f53a73ba0067602a7bfac21ad3a981ea4`; manager receipt `.evidence/managed-temp/run-1b8cb94f33d04b59afe1d062871e3d08/result.json`, SHA-256 `5d1356743bad6a73c548ccac488487c1216dbef20c2223b128b0178e4d6bef42`.
- Scope is the formal two-/three-client Presence and reconnect baseline. It is not the natural orbital qualification, X01 departure/victory/landing journey, or full 4.0 acceptance. Existing production X01 gate still requires earned orbital state and real foot at the mounted Weiyang console; no seed or state mutation was used here.
- Rollback point `87418a249`; only the handoff changed in this batch. No merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 14 — exact candidate package verification
- Candidate SHA `f64ebc62a2b21efb8eb606dd1664cfffff7dec9e` (documentation-only commits after code SHA `87418a249`): `node tests/browser/d-a01-run-isolated.mjs --verify-package` PASS. Exact-byte isolated package verification: **177 checks / 45 core checks**, including formal 4.0 entry, HTTP HEAD/GET, built modules, canonical registries, cabin, return shaft, original workface, Cosmos bytes, and cache policy. Same runner also completed J-A02 formal browser regression **1/1 PASS**; this is not gameplay signoff.
- Package receipt `.evidence/managed-temp/run-e1890213ae0a4362897a21ab97de0d22/0-exact-v4-package.json`, SHA-256 `0b3e05e69d1156f5d5f1a5cca6ae500379cdab72c08297467884d2a56af6779f`. It records the exact candidate SHA and explicitly scopes out gameplay/deployment.
- Managed run `run-e1890213ae0a4362897a21ab97de0d22`: PASS, exit 0, elapsed 148.145 s, evidence copied, `scratch_removed=true`, `cleanup_error=null`. Manager receipt `.evidence/managed-temp/run-e1890213ae0a4362897a21ab97de0d22/result.json`, SHA-256 `50e7b09331b871de1a8d27edc0fad0c0ab0095810712a602965745de01ceaa38`.
- This verifies isolated package integrity only; natural X01 journey, mountain/underground/sky, comparison, load, and mobile gates remain open. No release/deploy/cutover/merge. Rollback point is prior candidate `f64ebc62a`; 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 15 — optimized 64-guest gate diagnostic (not a quiet-host verdict)
- Candidate SHA `94e16297b` (docs-only after code SHA `87418a249`). Ran the true optimized mode by setting `D_A05_CANDIDATE_MOTION=on`, `D_A05_SPLIT_AUTHORITY=on`, `D_A05_RELEASE_GATE=on`, and `D_A05_LOAD_64_MS=60000` inside the managed child PowerShell (the managed runner allowlists env and strips caller-level test flags).
- The 64-guest/60 s stage exercised near-channel data (38,466 near frames, 520,959 matched WS records); capacity 65 returned HTTP 503; durable reconnect passed; 0 protocol errors. Release gate **FAILED** at `wsToNearObserverP95Ms=163.727 ms` (>100 ms). Server process one-core CPU 72.08%, event-loop delay P95 134.35 ms; client loop P95 33.06 ms; echo RTT P95 120.08 ms; max visible actors 40. This is a valid failing candidate run, not a pass.
- Evidence `.evidence/managed-temp/run-3f840fc84eb74ea48bf3a960f383d55f/0-d-a05-real-connection-load.json`, SHA-256 `486f36c65224d0a4878ae2dad763af536d689cc0c406d672508dea3c53550369`; manager receipt `.evidence/managed-temp/run-3f840fc84eb74ea48bf3a960f383d55f/result.json`, SHA-256 `1514dc958606d9448563ad08d0cfb7a413db9b49ff57babe7530311d95b1afeb`. Run `run-3f840fc84eb74ea48bf3a960f383d55f`, FAILED/exit 1, evidence preserved, scratch cleanup verified `scratch_removed=true`.
- Machine inspection showed numerous long-lived Node processes from other project windows; their ownership/task state is not established. None were stopped. Therefore this run cannot certify the taskbook's quiet-host three-run benchmark, and no repeat/CPU attribution is claimed. First baseline attempt had all test flags stripped by managed-temp and is explicitly excluded from candidate verdict. A subsequent malformed nested-PowerShell flag invocation was interrupted after parser errors; owned run `run-3dde0e65799e46a1bd7892dcd4b18e35` is retained with only its ownership marker and no result/evidence receipt. `managed_temp.py finish --run ...` returned `BLOCKED FileNotFoundError`; scratch was not manually removed or marked cleaned. Release performance gate remains open; do not relax the 100 ms limit.
- No source changes, publish, deployment, cutover, or integration merge. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 16 — type checks on latest candidate SHA
- Exact candidate SHA `df5bf4a60` (documentation-only after the code SHA `87418a249`): `node node_modules/typescript/bin/tsc --noEmit` PASS (managed run `run-5d459d1403444d28b0bcf02cdcba3c86`, 47.123 s) and `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.server.json` PASS (managed run `run-5287e0fb6d3f4c939a5196bac3796578`, 6.545 s). Both report exit 0, `scratch_removed=true`, `cleanup_error=null`.
- This closes client/server static type checks at the latest handoff candidate. The actual 64-guest gate remains failed on its first optimized loaded-machine diagnostic; do not treat tsc/package/tests as performance release approval. No code changed in this batch.
- No merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 17 — second-mine return-shaft boundary diagnosis

- Candidate/code SHA remains `87418a249` (`0dbf64599` current handoff tip; this batch adds evidence only). Re-fetched `origin/codex/v4-luna-close`; close-c is clean and synced before this handoff change.
- Re-tested the prior failed deep-route foot `E−123.968/N178.623/H−89.364`, previous accepted foot `E−123.923/N178.659/H−89.365`, and canonical call foot against the actual mounted mine terrain, actual `returnPort.supportsDeparture`, and the exact composed server `supports` predicate from `mounted-presence-underground.ts`.
- All three passed both mount departure and passage-floor support. At the failed foot, floor delta is only `+0.000116 m`; the previous accepted point is `−0.000715 m`; canonical point is 0. Thus the historical diagnosis blaming the ≤0.035 m floor or shaft-mouth support boundary is **disproved**. The snapshot's remaining gates are eligibility (`firstShaftPolicy.hasMineArrival`), current return-cage trip/dock state and current accepted contact; they were not exercised by this geometry-only probe, so root cause remains open. No tolerance was changed.
- Evidence `.evidence/return-shaft-boundary.json`, SHA-256 `FCCF29F9280D470C28303953B3DFE78ECB05DEA1B43E8CE255241883BE2971E`.
- Successful managed probe `run-38bfe46869fb4ca79f090517b6d703b0`: PASS, `scratch_removed=true`, cleanup true. An earlier probe `run-4e2c284ce6cf4680b46deb63cd36eefb` ended before writing its required evidence; `managed_temp.py finish` reports `BLOCKED/EVIDENCE_MANIFEST_MISMATCH`. Its directory is preserved, not manually cleaned. This owned run joins the previously recorded incomplete `run-3dde0e65799e46a1bd7892dcd4b18e35` cleanup blockers.
- Next diagnostic: replay the second-lift roundtrip through the actual Presence runtime while logging `eligible`, `dock`, active `ride`, accepted context domain/revision/foot and `protectedDepartures` at the final return-shaft contact. Reproduce the complete second-mine journey before changing any authority predicate.
- No code change, merge, deploy, cutover or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 18 — deep natural browser replay (new failure boundary)

- Re-ran the full natural browser path on code SHA `87418a249` with managed run `run-77100bdca07d4ca095fdc583fdef77e1`: `--friend-mine --friend-mine-deep --west-crater-floor --west-staged-roundtrip`. Build/startup passed; first shaft naturally opened, boarded and landed at H−91.20; the client walked to the survey's second-shaft upper approach `(E≈7.515,N≈149.047,H=−91)` with grounded/support-ready=true and `blocked=0`.
- This replay failed **earlier than the historical deep run**: no client departure offer for the second-shaft `lift` appeared within 20 s at the certified aim endpoint `(E=7.5247,N=149.0957,H=−91)`. The ride helper timed out at `d-friend-first-mine.ts:82`, so no second lift started and the return-shaft issue was not reached. It does not invalidate the prior run that completed down/up lift and returned to the first-shaft bottom; it demonstrates the complete natural path is not yet repeatably green.
- Process returned with `D_WEST_REAL` errors `[]`, HTTP `[]`, final blocked `0`; managed runner reports FAILED/exit 1, elapsed 430.814 s, scratch removed and cleanup error null. This run emitted no retained evidence files; console output is the available observation. No project services/processes outside this managed runner were terminated.
- Code inspection narrows the missing-offer candidate gates to `createMountedPresenceUnderground.liftCertified/liftDeparture`: the server needs `deepHost.lowerApertureReady()` + `mounted.hasUpperLiftAperture()`, then an accepted foot within 0.4 m/0.025 m of the upper site and supported floor; the client separately filters on accepted source-foot match and certified current/target domain lease. The walk endpoint is within 0.05 m of the route survey target, but no runtime gate telemetry was captured, so do not assume which predicate failed. Next batch: add a focused deterministic assertion/diagnostic for real mounted upper-lift departure at the route endpoint and capture the raw server runtime snapshot before another six-minute browser attempt.
- Prior batch's geometry probe still disproves the historic return-shaft terrain-threshold theory; the eventual return failure root cause remains unknown. No authority tolerance changed. No merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 19 — deterministic real-host lift offer probes

- Code SHA now includes the regression probes (working tree change shown below; pre-commit basis `3037f45b3`). Extended existing `tests/server/v4-underground-roundtrip.test.ts` only: after the real first-shaft transfer, query the actual mounted `host.transport.runtime.protectedDepartures` for both the canonical upper-lift pad and the deep browser's observed natural approach `(7.5152768,149.0468796,-91)`.
- `node --import tsx --test tests/server/v4-underground-roundtrip.test.ts` PASS 1/1, managed run `run-4592b47725f94bc397d0347ec89ffe89`, exit 0, scratch removed/cleanup error null. Both feet produce the actual `lift`, `board`, `underground/mine-2` offer; the browser endpoint is inside the server mount/floor/aperture gate. Existing full west→first-shaft→return-shaft flow still passes in the same test.
- This narrows the latest browser missing-offer failure away from static lift geometry/radius/floor thresholds: the exact natural endpoint and same real host authority support an offer under deterministic accepted mine context. Remaining discrepancy is in runtime state/readiness/contact sequencing between the browser host and test fixture (e.g. loaded upper aperture/deep host state, current contact or packet lease). The test is a deterministic server authority probe, not a browser journey pass. No predicate or threshold relaxed.
- Managed-temp first attempt was blocked `TOTAL_SCRATCH_BUDGET`; no process started. Retried using the documented D: manager with `--total-gib 32 --floor-gib 8 --max-gib 1`, completed cleanly. No unrelated process/worktree changed. No merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 20 — retain authoritative underground offer telemetry

- Updated only the existing natural D browser harness `tests/browser/d-west-crater-walk.spec.ts`: for mine routes it now keeps the last 100 raw server `underground-runtime` frames (domain/revision, departures, return-shaft and lift snapshots, protected lock, ack) in the harness evidence. This distinguishes authority not offering from client parsing/lease filtering; no application protocol or production output changed.
- The focused server regression and actual mounted lift board-offer assertions from batch 19 pass at both canonical and natural approach feet. This harness telemetry is the next low-cost deterministic discriminator before spending another natural route cycle.
- `git diff --check` pending after this edit; no rerun yet. No merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 21 — raw second-lift return gate evidence

- Replayed the deep natural browser journey again with retained manager evidence `run-9313df23f4cc413ab6f579bebce36a37`, candidate code SHA `87418a249`. It now passed both natural lift rides and commits (`mine rev2 → mine-2 rev3 → mine rev4`), walked back to the first-shaft bottom and naturally reached the return-shaft approach `(E≈−123.904,N≈178.625,H≈−89.367)` with `blocked=0`, HTTP/page errors empty.
- It still fails at the final `return-shaft` offer wait (20 s): the retained raw **server** runtime packets show `eligible=true`, `dock="underground/mine"`, `ride` absent, `lift.lowerOpeningCertified=true`, `protectedMotion.locked=false`, but `returnShaft.boardReady=false`, `callReady=false`, and no return departure. So not a client-only filter and not eligibility/dock/trip state; the server's `departure` predicate is false in the live post-lift world state.
- Evidence `.evidence/managed-temp/run-9313df23f4cc413ab6f579bebce36a37/0-d-west-crater-walk.json`, SHA-256 `73CE16B2BD9BC385AF694E2984856D4CA0EF843059F5200D43AEE0E3DF7AC834` (1,114,403 bytes); managed run FAILED/exit 1, 871.781 s, evidence copied, `scratch_removed=true`, `cleanup_error=null`.
- Narrow static-vs-live contrast: extended `tests/server/v4-underground-roundtrip.test.ts` to query the exact observed natural return foot through the actual mounted return transport. With a valid survival first-fall principal it reports correct floor, `returnPort.supportsDeparture=true`, and `returnShaft.boardReady=true`. This test passes 1/1 in managed run `run-46f96502968449c6a6f3088be39f5c3a` (scratch removed). Therefore the remaining defect is a post-lift mutation/state interaction in the production server-host geometry, not the sampled coordinate/radius; next isolate `host.passageAt` / return room passage after the interlayer ride's `mounted.sync`/aperture changes. No support threshold changed.
- 本轮已读 Muse 新文件：无新增。 No merge/deploy/cutover/release.

## 2026-12-14 Luna batch 22 — correlate client pose with server accepted mine feet

- Expanded the existing D natural-mine browser evidence collector to retain last 200 client-sent `candidateFoot` frames and server `world-domain-foot` accepted poses for mine domain revision 4, alongside raw authority snapshots. This is test-only evidence instrumentation to discriminate local-sim/server-contact drift; no protocol/runtime behavior changed.
- Client `tsc --noEmit` now passes after the focused server test gained explicit optional-runtime narrowing. `git diff --check` passes. The actual return-foot test assertion confirms exact observed foot remains `boardReady=true` in deterministic mounted setup before lift sequence; the browser trace shows `eligible=true` but no board after the real roundtrip.
- Next replay will capture the exact accepted server foot at the failing return wait, then compare it to the shaft's 0.4 m/0.035 m authority boundary. No threshold relaxation; no merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 23 — correlated-foot replay timed out before evidence copy

- Attempted the same natural deep route again after adding candidate/client and server-accepted pose capture: `--friend-mine --friend-mine-deep --west-crater-floor --west-staged-roundtrip`, managed `run-a4609776dbb24f39a202745d3d40a0ec`, evidence target `evidence/d-west-crater-walk.json`.
- Runner reports `TIMEOUT`, exit null, elapsed 4,975.936 s, no copied evidence, `cleanup_eligible=false`, `scratch_removed=false`. The run's managed marker declares `evidence/d-west-crater-walk.json`; no test evidence file was produced/copied. Checked for the owned runner PID `15808` and found it exited. `managed_temp.py finish --run ...` returns `BLOCKED/EVIDENCE_MANIFEST_MISMATCH`; D: scratch is preserved untouched. No unrelated processes/worktrees stopped.
- Latest reliable natural journey remains run `run-9313df23f4cc413ab6f579bebce36a37`: both second-lift rides and return to first-shaft bottom pass, but server `returnShaft.boardReady=false`. Candidate foot correlation not obtained. No code/runtime changes from the timed-out attempt; do not treat it as a pass/fail gameplay result. Further long browser retries are deferred until the host-state difference is isolated with short deterministic instrumentation.
- 本轮已读 Muse 新文件：无新增。 No merge/deploy/cutover/release.

## 2026-12-14 Luna batch 24 — deterministic post-lift shaft gate

- Extended `tests/server/v4-underground-roundtrip.test.ts` with a focused real mounted-host cycle: survival first-arrival state fixture, actual `createInterlayerTransport` upper→lower→upper durable departures/transfers, production `underground-inventory-store`, 10-minute simulated route clock, then the exact browser-observed return foot. The actual composed underground snapshot reports `eligible=true`, mine dock, `lowerOpeningCertified=true`, passage floor `−89.3670028554`, return-port support true, and `boardReady=true` after the lift roundtrip.
- Full file test `node --import tsx --test tests/server/v4-underground-roundtrip.test.ts`: **2/2 PASS**, managed `run-7e77feb974a4f9087ed2a761cb4e7c2`, exit 0, 59.723 s, scratch removed/cleanup error null. The post-lift focused case also passed separately with 10-minute clock advance, `run-362d4c5aec534f47a2a17b07c160fe42`, scratch removed. One earlier test invocation failed only because the new fixture called optional `runtime.tick` as required; corrected to `tick?.()` and rerun green.
- `tsconfig.server.json` no-emit passes; `git diff --check` passes. This rules out the deterministic mounted host, second-lift receipts, inventory presence, elapsed route clock, sampled mine floor and port radius as sufficient causes. Actual natural browser snapshots still report board false at the same apparent foot, so production-only accepted feet/host composition remains the discrepancy. The long correlated-foot replay timed out before evidence copy (batch 23); no new long route was attempted.
- No production thresholds changed, no merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 25 — mountain restore evidence hook + strict test typing

- Code SHA `bf9131001` (`origin/codex/v4-luna-close`). Existing mountain-browser evidence now records `presence.restoredWorldFoot` and the already-exposed `groundTrace` at the restore checkpoint, so a future H26→H19.70 regression will retain its first grounded height transitions and local chunk states rather than only the final pose. No runtime behavior, support threshold, world pin, or lease policy changed.
- `node node_modules/typescript/bin/tsc --noEmit` PASS after correcting the prior post-lift fixture to use its narrowed `mountedHost` alias inside callbacks/finally. `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.server.json` PASS. `node --import tsx --test tests/server/v4-underground-roundtrip.test.ts` **2/2 PASS**, including the actual mounted lift cycle and final observed-foot board offer; managed `run-e4672df39016419ab90343f0fd09ffe9`, `scratch_removed=true`, `cleanup_error=null`.
- Mountain browser diagnostic `run-9ba572d0c8d14cca98dd8790afad2848` reached candidate build completion but the formal server did not announce/listen within runner's 90 s startup window (`candidate server did not listen`); no browser gameplay assertions ran, no mountain verdict/evidence was produced. Manager retains D: scratch (`scratch_removed=false`); `finish --run` is correctly blocked `EVIDENCE_MANIFEST_MISMATCH`; no manual cleanup. Do not count this as a gameplay pass or fail. The mountain restored-foot issue and summit/snow-wing/cross-domain gates remain open; per short-route policy continue independent acceptance work before returning to mountain.
- `git diff --check` PASS. No merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 今晚进度
| 卡号 | 状态 | 玩家结果/反例 | 代码 SHA | 命令与证据路径/哈希 | 下一步 |
|---|---|---|---|---|---|
| A 深矿二井与返程井接触 | NATURAL ROUTE PASS ONCE, ALL-GOALS OPEN | 深矿路线 `run-447...` 已自然通过首井→二井下行/上行→首井底；只被反向 survey 路径 9cm 精度（小于浏览器单步）测试 helper 超时，已和 outbound 一样改至 14cm。修正后 `run-e7c...` 真实完成首井与二井往返并到达自然二井口 survey aim，但 `seq1991` 在100ms内从 `(-86.44,182.17,-91)`移动到 `(-85.82,182.04,-91)`，因约6.3m/s 超过先前仅蹲行5m/s cap 仍被拒，authoritative foot停留，board offer空。两端独立几何仍有效：相关host floor/support被确认，完整 sweep valid；生产缺陷依然是姿势/速度上限和单端低顶几何不一致。已将仅蹲姿 time cap 提升到普通非冲刺步行上限7.5m/s，未改变扫掠/地板/碰撞/错域检查。回归加入实测0.49m与0.63m/100ms两处端点和1.08m过速负例，deterministic PASS；自然 browser `run-f5d92bc3b01542c79577511d22e58c73` 与 `run-8556f15c908a45698317b0678e82f77e` 两次完整路线均通过；回程井实景另见严重黑色三角面伪影，视觉缺陷未修；其他区域与整图验收仍OPEN。 | `a2f758e44` | `run-e7c930ed097040adbfda50a33ee064d0` 有保留 evidence： [D west JSON](.evidence/managed-temp/run-e7c930ed097040adbfda50a33ee064d0/0-d-west-crater-walk.json) SHA `29ad479c86c2776729c36835a293d4bf4fc1401bfe2b4abfdc8af1559a545bc`、[first mine JSON](.evidence/managed-temp/run-e7c930ed097040adbfda50a33ee064d0/1-first-mine.json) SHA `a5d5d99d7b8d0e1e32b4432aaa90916d76e5cc6d29994952d33b63d963d42f86`，elapsed `405.58s`, `scratch_removed=true`；失败阶段在二井 boarding offer 20s，错误/HTTP均0。`run-914980816f1c460aa2998e7837a6d278` local posture/sweep/cap regression PASS; expanded suite `run-cb5dd8b99aba4da9964b7ffaa4e4b06b` 8/8 PASS; typechecks PASS. | 完整自然路线实测两次；截图、精确回归和独立保存/重连均有证据；不将单区域路线冒充全图通过。 |
| B X01 出发拒绝反馈 | LOCAL | 发现默认 X01 UI 在任意 Weiyang 位置按 E 都会提示“请求已发送”，但服务端对未达真实 console/轨道准备的请求静默拒绝；补服务器拒绝结果及客户端中文说明。拒绝原因覆盖不可用、未确认脚点、已有任务、console/earned orbital 前置；host 仍复核权威脚点，未放宽权限。真实玩家整条 X01 战役与胜利/着陆/返航仍 OPEN。 | `ba67687f1` | `node --import tsx --test tests/server/x01-space-departure-wire.test.ts tests/server/x01-space-mission-host.test.ts`：7/7 PASS；联合 `tests/world-v4/player-network.test.ts` 总计 33/33 PASS（新回归断言旧 revision 拒绝消息不打扰当前域）；`tsc --noEmit -p tsconfig.server.json`、client `tsc --noEmit`、`git diff --check` PASS。 | 继续 B 的第一未满足自然前置与默认宿主链；不得把局部 wire 回执写成 X01 通关。 |

## 2026-12-14 Luna batch 26 — first-height-change support provenance

- Code SHA `8b5cfa557` (`origin/codex/v4-luna-close`): enriched the pre-existing bounded `groundTrace` only when a vertical transition exceeds 0.3 m. Each record now captures `dt`, actual sim foot, `groundingMode`, restored authoritative foot, spatial scope, support hit owner (`canonicalId/chunkId/instanceId/topH`), body-block check, domain revision, covered chunk states/collider counts and block reasons. The existing 40-record cap remains; no gravity, grounding, streaming, support, lease, or user-visible behavior changed. Together with batch 25 browser collection this makes the next successful restore replay discriminate stale support vs grounded replacement vs stream retirement without repeated long-route guessing.
- Client `node node_modules/typescript/bin/tsc --noEmit` PASS and server `node node_modules/typescript/bin/tsc --noEmit -p tsconfig.server.json` PASS on this code; `git diff --check` PASS. The earlier mountain managed run remains a startup-only runner failure (batch 25), not gameplay evidence; no repeat was started. Three-point mountain restore/root-cause and summit itinerary remain open.
- Next independent acceptance task: inspect and execute the 3.6↔4.0 formal same-camera comparison and asset-owner gaps; after that return to the mountain route with the new bounded diagnostic. No merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 27 — crouch-sweep rate reconciliation

- Commit/push `61c5536ce`: the recorded production client/server divergence was not a floor, collision, domain, or revision defect. With the authentic mounted mine host, source and destination feet were supported, `resolveMineStep` accepted the complete crouched capsule sweep, every 6.9 cm sample was independently accepted, but `supportsStep(..., elapsed=.1)` denied the 49 cm pose because its crouch cap was 2.4 m/s. The actual ordinary browser wire pair arrived 100 ms apart (4.9 m/s). Raised only the crouched server time envelope to 5 m/s; retained the original swept floor/capsule/obstacle tests and finite elapsed speed cap. Regression pins acceptance for that exact step and rejection of a 0.6 m/100 ms over-budget move.
- Managed regression `run-705fab346d144f86bdb9ba6137f20fa1`: `tests/server/v4-underground-roundtrip.test.ts` 2/2 PASS. Paired `underground-first-shaft-runtime`, same roundtrip, and first-winch input/host regressions `run-bb8603dceeec4d6bbd39fc4271ea4e7b`: 8/8 PASS. Client/server no-emit typechecks and `git diff --check` PASS. Both runs `scratch_removed=true`, `cleanup_error=null`.
- First full browser retest `run-3e22563ed0e246daa839bd1848706323` reached the original well by natural walking, but the first shaft did not open during 18s of held E and so the test never reached the crouch movement changed here. Error/HTTP arrays were empty; run cleanup passed. Extended existing `first-mine.json` final snapshot with active input, focus, pointer-lock, button state and recent local logs to isolate the preceding shaft interaction next. No browser verdict for the crouch fix yet. 本轮已读 Muse 新文件：无新增。 No merge/deploy/cutover/release.

## 2026-12-14 Luna batch 28 — deep-route return waypoint tolerance

- Deep browser run `run-4470609793534a56903430166f29a537` (875.8 s; `scratch_removed=true`) succeeded through shaft opening/descent, two mine lifts down/up, and returned to the first mine bottom with grounded support, blocked=0, no browser errors or HTTP failures. It then timed out following the natural reverse survey because that test loop required 9 cm stops, while outbound explicitly uses 14 cm for the same 20 cm lattice and browser step size. Changed only the existing route helper's reverse-path waypoint tolerance to 14 cm, matching its own documented outbound rationale; no movement/physics/game authority changed.
- The full browser run was not a pass: it never reached the return-shaft offer or surface. Production crouch-rate patch was traversed during the natural loop but exact returned-foot certification still needs captured evidence. Continue once with the corrected route and collect checkpoint/frame evidence. No deployment/merge/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 29 — align host crouch envelope with ordinary input

- Captured exact natural route evidence in `run-e7c930ed097040adbfda50a33ee064d0`: following the same-node ≤14 cm reversed route, the player naturally reached the second lift approach, but an ordinary client packet at seq1991 (`(-86.44,182.17,-91)→(-85.82,182.04,-91)` over 100ms) was rejected as `awaiting-ground-support`; offer stayed absent. Both floor endpoints and complete mounted-host crouched sweep are valid. This proves the prior 5m/s cap still mismatched when only the server geometry classifies the 1.3m passage as crouch while client geometry permits regular walk input (7.5m/s). No HTTP or JS errors.
- Production cap now equals the documented ordinary non-sprint walk ceiling, 7.5m/s, only for reduced-capsule steps. Full geometry/sweep/collision and domain checks remain unchanged. Regression covers both measured 0.49m and 0.63m/100ms segments plus an over-budget ~1.08m/100ms negative. Exact test run `run-914980816f1c460aa2998e7837a6d278` PASS; `scratch_removed=true`, cleanup null.
- Expanded regression `run-cb5dd8b99aba4da9964b7ffaa4e4b06b` PASS 8/8 (`scratch_removed=true`, cleanup null); client and server TypeScript no-emit checks and `git diff --check` PASS. The integrated cap patch is staged in the current production batch; natural route rerun still required.

## 2026-12-14 Luna batch 30 — complete natural deep-mine return

- On pushed code SHA `a2f758e44`, the full isolated natural browser route passed. Managed run `run-f5d92bc3b01542c79577511d22e58c73`, 1116.474s: ordinary client joined, walked the west rim and crater descent, waited for the actual server night window and opened the first shaft, rode to mine, traversed to the natural second lift, rode down/up, naturally backtracked to the first mine, approached the return shaft, rode back to surface, and walked back to town. The server advanced revisions/transfers in order; final same principal at town revision 5; start and end `blocked=0`, support grounded, browser `errors=[]`, HTTP `[]`; manager verified `scratch_removed=true` and cleanup null.
- This validates the 7.5m/s only-crouch sweep cap in the actual client-host route, including the previously rejected measured 0.63m/100ms segment, and proves the route’s ride/return interactions work in this run. Exact JSON evidence is preserved under `.evidence/managed-temp/run-f5d92bc3b01542c79577511d22e58c73/`; run passed, but selected evidence did not include PNGs, so a separate managed evidence-capture pass remains for the user’s requested visuals. A single route is not repeatability/all-region/whole-game acceptance. Next: preserve real screenshot artifacts, verify reload/reconnect at town, continue other active goal issues. 本轮已读 Muse 新文件：无新增。 No merge/deploy/cutover/release.
- The reverse-path route-only tolerance fix is in `d0eb5670d`; current cap change still needs complete file regressions, typechecks, commit/push and real browser rerun. Full journey not yet green. `run-e7...` persistent JSON evidence is retained at the linked D: managed evidence files; managed scratch itself is closed (`scratch_removed=true`). 本轮已读 Muse 新文件：无新增。 No merge/deploy/cutover/release.

## 2026-12-14 Luna batch 31 — repeated mine route, reconnect and visual acceptance evidence

- On production code SHA `a2f758e44` / branch head before this handoff, full natural west-crater → first mine → second lift down/up → reverse mine → return lift → town route passed twice: `run-f5d92bc3b01542c79577511d22e58c73` (1116.474 s) and `run-8556f15c908a45698317b0678e82f77e` (1083.888 s). First JSON is retained at `.evidence/managed-temp/run-f5d92bc3b01542c79577511d22e58c73/`; second run verified `scratch_removed=true`, though its JSON was not selected into formal evidence.
- Captured actual browser PNGs under `.evidence/tonight-deep-mine-visual-2026-12-14-af6f2dd98/` (7 screenshots). SHA-256: `first-shaft-land.png` `37EEA2AD629791FBA0DA49F9364B788F6B13D41622BAA584520267C914D570CD`; `return-shaft-land.png` `004E417A388182AF0F222BFEA2683633B4925CE5A395FFB6B495691BD6A102E5`; `second-shaft-down-land.png` `0771E0CF3AB810445EBCE8B6F4A9445665C3D23F70D2DA255F2268F71C2A0F57`. Visual comparison confirms playable navigation but reveals severe black jagged/triangular surfaces around first/return mine; second-shaft landing frame appears coherent. No visual-quality pass claimed; root cause and correction remain open.
- Independent reconnect journey `run-9814ec93cb614fb09b5180c571aafe7f` passed in 120.369 s with staged west-route setup: at east≈14 the page reloaded, restored the same principal and persisted checkpoint/revision, regained interactivity, walked to east≈17, grounded/support ready, blocked=0, JS/HTTP errors empty. Evidence `.evidence/managed-temp/run-9814ec93cb614fb09b5180c571aafe7f/0-d-west-crater-walk.json`, SHA-256 `6deb852ca5c35474c90165ac5726655cd1bf545498b31a242ec4652dc43ee631`; manager `scratch_removed=true`, cleanup null. A prior malformed runner invocation `run-382209363da44376a8dddab0a190fcc1` failed at route setup before reconnect; excluded as a gameplay verdict; scratch cleanup passed.
- No performance before/after measurement, no 3.6 whole-scene visual parity, X01 completion, full mountain/sky coverage, real-mobile validation, or all-area signoff established in this batch. Screenshot evidence is not whole-game visual acceptance. No deployment, cutover, merge or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 32 — X01 authority boundary regression

- Re-ran candidate server authority and departure-wire production tests on branch code SHA `166ba9a6e`: `node --import tsx --test tests/server/x01-space-mission-host.test.ts tests/server/x01-space-departure-wire.test.ts` under managed disposable run `run-156dbbb485224e5cbabbe5365ad15cf6`: 7/7 PASS, `scratch_removed=true`, `cleanup_error=null`. Confirmed no unauthorized departure/mint, one authorized departure per guest, persistence across host restart without duplicate mission, tampered/foreign records closed, malformed requests inert, grounded earned guest at mounted console required, and victory-only per-guest expedition unlock. This validates authority boundaries, not a real player beating X01.
- An initial identical run used `--evidence evidence/x01-space-host.json` without writing that required artifact; test process itself exited 0 and reported 7/7, but manager correctly marked `EVIDENCE_MISSING_OR_UNSAFE` (`run-704e958063614d898e71d97f98760de4`, retained, cleanup not eligible). A correctly declared disposable rerun passed as above. Do not treat manager-failed run as acceptance evidence.
- X01 real default-host journey through earned orbital → departure → trusted inputs → battle/victory → landing → walking return/reconnect remains OPEN. No production code changed in this batch. No deploy/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 33 — natural front-mountain repair and checkpoint roundtrip

- Latest production code SHA before this doc commit: `810e0ea2d`. Managed real-browser route `--mountain-approach --mountain-staged` PASS 1/1, `run-c276d32817a544e29596cba82296873c`, 166.133 s, `scratch_removed=true`, cleanup null. Evidence `.evidence/managed-temp/run-c276d32817a544e29596cba82296873c/0-d-mountain-approach.json`, SHA-256 `a674cdb7a36558323a29d51612d17a297a66dd24e097a3d15310a2395927528d`.
- A normal first guest (#1, town rev0, east223/north180/H12) naturally walked the staged ridge/apron, reached original station at E522.556/N355.521/H26, and Presence wire confirmed accepted foot E522.56/N355.52/H26. Page reload reconnected as a new session and restored same principal/canonical checkpoint and yaw at H26, grounded. Both cabin-exit points resolved to original dock floor H26; the browser then walked to the original brake at H26.14. After waiting past the server's 2s freshness, nine actual E actions advanced the authoritative cable ledger impacts 0→9/version 1→11 and repaired rust-brake; actual server accepted brake pull. Final grounded, blocked=0, no JS/HTTP errors. This closes natural front station + first repair + restart/reconnect checkpoint evidence, not mountain summit, cable boarding/ride, snow wing, or cross-domain travel.
- No code change in this batch; no mount pin/layout fix. Remaining prewarm diagnostic `prewarm draw set changed; retry with current workset` appeared at first join but the normal route still succeeded; do not call this an acceptance defect without user impact evidence. No deploy/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 34 — original rail stair route diagnostic (OPEN)

- On unchanged candidate code SHA `976cd59f798198f7b8256363a56b2f89ebe14441`, the correctly enabled original-tour real-browser run `run-69ae5afbf5b8490b9a3bbfe374bc72b9` built and joined a fresh persistent guest, then failed before the final station leg because the helper's exact `LocalWalkSim` planner could not find a grounded non-jump path from the front approach. Manager status FAILED, elapsed 45.58s, `scratch_removed=true`, cleanup null; no gameplay pass claimed. The route probe JSON is retained at `.evidence/managed-temp/run-e64ea40710a94481ba9233d9429a55c5/0-d-original-tour-play.json`, SHA-256 `c5157f6011f06def512c2aba56fa44034c9fb477913a829c5c41eec881118920`. It identifies overlapping sequential authored rail-floor boxes around E262.25–263.0 (floor:92/91) at roughly H9.82–10.31; the terrain support itself is present. Probe is a non-jumping route model and is not evidence that ordinary players cannot use Space/jump over the stair approach.
- A separate previously retained actual browser run `run-4edcd6853e4e478588e29882eca3a25b` did reach E271.54/N179.87/H15.91 and reconnected at the station with same principal/checkpoint, grounded and no browser/HTTP errors. That is one approach/reconnect pass, not train boarding/ride/next-stop completion or repeatability. Two support-only route helper retries were inconclusive/stalled earlier; do not count them as product failures. Screenshot `.evidence/tonight-railway-2026-12-14/railway-stall.png`, SHA-256 `E28CFC6040FB86B4D10E012603DC076D37A94353C8B2EC193E887B0D733A6340`, is a visual stall capture from the earlier support-only attempt, not the latest failed runner.
- No production code changed. The speculative test-helper edits were reverted; worktree is clean. Station→actual train→next-stop exit remains OPEN; next useful test must model ordinary jump input or use a natural human-like route rather than relaxing physics/teleporting. No deployment, cutover, merge or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 35 — cable/X01 boundaries and rail approach repeatability

- On unchanged production code SHA `7d123ffdd4e31ee0e1fc8631d9f17a94799be090`, the focused existing server authority/persistence/concurrency set passed 24/24 in managed run `run-349a4c0fae334b9aa034a02be187c16b` (cable authority/durability/transport/ride, presence start-cable, owner race, X01 host/departure-wire); `scratch_removed=true`, cleanup null. This remains host/local boundary evidence, not a real player X01 victory or cable ride.
- Real isolated original-tour approach probe varied: `run-259058fe201549cca9d3be8d9c789ec5` passed station arrival and same-principal grounded checkpoint reconnect once; evidence `.evidence/managed-temp/run-259058fe201549cca9d3be8d9c789ec5/0-d-original-tour-play.json`, SHA-256 `fa1a9e13dadb0d2a565ec2dc8032924e969cf18118745c0c71643a3b66c91a94`, manager cleanup true. The approach used ordinary keyboard motion plus the normal Space jump input after contact; it reached E271.507/N179.970/H15.91 and restored at E271.53/N179.85/H15.91. It logged 659 blocked frames, so the route is reachable but not smooth evidence.
- A later same-setup repeat `run-a9c719f4aa1543b39abbc8a05dc0597c` FAILED at E262.125/N173.418/H≈10.04 during the front stair approach after repeated jumps; no JS/HTTP errors, but support readiness fell false and no station arrival. Managed failure JSON `.evidence/managed-temp/run-a9c719f4aa1543b39abbc8a05dc0597c/0-d-original-tour-play.json`, SHA-256 `88c457676880785486e6304430681e359a33a8b6900043ac27d7ccb378070e83`; scratch cleanup true. Together with the earlier non-jump route planner failures, station approach repeatability is OPEN, and no train boarding/ride/next-stop proof exists. Exact first divergence is local movement at E262.125/N173.418/H10.04 with `grounded=true` then repeated jump ends `grounded=false`, `ready=false`; rail floor boxes 91/92 overlap the foot/body sweep. No production physics change was made because the single pass and route-path variability do not yet establish the correct shared fix.
- Browser helper experiments were reverted to avoid leaving an unreliable route/test modification. No source changed. No screenshots added in this batch. Performance before/after, total world regions and final joint acceptance remain OPEN. No deploy, cutover, merge or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 36 — underground durability/reconnect host regressions

- On code SHA `0d3c58931272f204bf8e00039a8154d66f7fbbc5`, existing host tests for inventory durability, warrior forge, vault guardian, lift trip-id durability and underground WS reconnect passed 24/24 in managed run `run-d0e2fc18facc41f5b5a4ec3da203b0ab`; `scratch_removed=true`, cleanup null. Covered atomic inventory/mining restart records, idempotent published trip IDs, restart at physical mine dock with a new durable trip ID, finite/domain-bound forge sockets, and rejection of presentation-only underground poses as authority. LOCAL only; this is not a naturally played item-forge-guardian roundtrip or real reconnect at every region.
- No source code changed. Player-visible D journey for mine core→forge→booster, actual guardian navigation-chip grant, and return-to-earth assembly remains OPEN; do not treat host suite green as playable-world acceptance. Performance/3.6 parity and all-region joint acceptance remain OPEN. No deployment, cutover, merge or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 37 — mountain station-to-brake persistence probe (OPEN)

- On candidate code SHA `21a22e108bc7454e96e0cb6723257cb75ce9ed46`, an isolated real-browser `--mountain-approach --mountain-staged` run `run-eef8b52e4b6b4c0f9512b8e9129f35c1` (130.767s) reached the original station at E522.528/N355.510/H26, Presence accepted the station foot, reloaded as persistent guest #2 with checkpoint H26, and naturally walked to the original cabin exit E524.408/N351.979/H26; start/reconnect remained grounded, `blocked=0`, and browser/HTTP errors were empty. Evidence `.evidence/managed-temp/run-eef8b52e4b6b4c0f9512b8e9129f35c1/0-d-mountain-approach.json`, SHA-256 `f81424e6b8e88da435761e168aa7e43404a9c1eacec3f67a00a4a53fabc14e75`; scratch cleanup true.
- The run FAILED at the next exact route-planner leg from the cabin exit to the railway brake: its grounded non-jump `LocalWalkSim` planner returned `route=[]` for E524.6/N326.6/H26.14 while all local dock/front chunks were mounted. The player was not driven to the brake and no repair/reconnect mutation was attempted; this is a navigation planner failure, not proof of an impassable route. Temporary test-only persistence assertions were reverted because this route had not yet reached the brake. Actual repair persistence after reload remains OPEN (earlier natural repair proof is still batch33, before post-repair reconnect).
- No source code changed. Keep the earlier single successful station→brake→repair run as one real pass, not repeatability. Next useful step is a real-input route to the brake that handles jumps/steep approach, followed by post-repair reconnect check; do not teleport or relax collision. No deployment, cutover, merge or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 38 — frozen-candidate build/check/two-client verification

- Candidate code SHA before this documentation update: `7a2071f8432aff16b6c3a07258e2f2b174cd4aa3`; branch fetch was clean and `HEAD...origin/codex/v4-luna-close = 0/0`.
- `node tools/run.mjs build` PASS in managed run `run-f7b63f71b38242d2ab4d8e2924b02bd6` (111.751s): client TypeScript/Vite + server TypeScript. Build emitted existing Vite advisory about `node:module` externalized via libopus and chunks >500kB; build succeeded. `node tools/run.mjs check` PASS in `run-7abfdde5163440068e8baa4427133b62` (62.664s). Default real two-client `node tests/browser/d-a01-run-isolated.mjs` PASS in `run-00a83100c6fa45b788078905241b8de4` (171.676s): two actual visitors WS join/client-led movement/remote observation/events, disconnect/reconnect, poll fallback; manager `scratch_removed=true`, cleanup null. These checks do not constitute full world completion.
- Representative real screenshots and hashes: `.evidence/front-deck.png` `12A08F05E6458229289AFBDF169CC8EC4F4EDB946348676506F215ECE6640378`; `.evidence/tonight-deep-mine-visual-2026-12-14-af6f2dd98/first-shaft-land.png` `37EEA2AD629791FBA0DA49F9364B788F6B13D41622BAA584520267C914D570CD`; `.evidence/tonight-deep-mine-visual-2026-12-14-af6f2dd98/return-shaft-land.png` `004E417A388182AF0F222BFEA2683633B4925CE5A395FFB6B495691BD6A102E5`. The mine screenshots document severe uncorrected black faceted/sawtooth rendering; they are not visual acceptance.
- No candidate production source changed during the final verification window. Whole-region 3.6 parity, train/cable full trip, post-repair reconnect, X01 real victory/return, D natural inventory/guardian loop, mobile real-device checks, performance retest and final joint acceptance remain OPEN/FAIL as earlier sections state. No deployment, cutover, merge or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-14 Luna batch 39 — 177-check package verification

- On candidate code SHA `09cf1185edeea2bebe293efc177809f0fac410f0`, `node tests/browser/d-a01-run-isolated.mjs --verify-package` reported **177 checks / 45 core checks PASS** for isolated 4.0 entry, HEAD/GET, built modules, canonical registry, cabin, return shaft, original workface and Cosmos bytes, and cache policy. It explicitly did not test gameplay or deployment. Same managed run `run-2cbd7d354b89449aa67ad09743cc5d90` also ran the default two-visitor WS/client-led/reconnect/POLL browser test: 1/1 PASS; total 207.179s, `scratch_removed=true`, cleanup null. Vite build succeeded with its existing chunk-size advisory.
- SHA drift only from documentation is expected; no gameplay source was touched after the build and check. Package gate passing is not proof of playable region coverage. Whole-world natural journeys, 3.6 visual parity, station/cable completion, X01 victory and return, underground item/guardian loop, performance threshold, and real mobile remain OPEN or FAIL as specified above. No deployment, cutover, merge or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 40 — staged mountain follow-up diagnostic (OPEN)

- On unchanged production code SHA `67babcc12775cd36c6988d7913962b1c8e85599f`, a diagnostic retry of `--mountain-approach --mountain-staged` (`run-b962f94fc688452a9fc9b7cadf074969`, 119.265s) failed before station arrival at E499.227/N345.910/H26, `blocked=1275`, after repeated actual forward input. Only server status was `awaiting-ground-support/certified=false`; no motion correction arrived, JS/HTTP errors were empty. Evidence `.evidence/managed-temp/run-b962f94fc688452a9fc9b7cadf074969/0-d-mountain-approach.json`, SHA-256 `dd85db504e534d24357d7360c472fa8610b0bbced20aa1e2ed371031e471d778`; scratch cleanup true. This is another intermittent pre-station approach failure already described by earlier batches, not a new isolated cause.
- Test-only staged cabin-to-brake waypoints and restore/reconnect assertions were not reached; these exploratory edits were reverted. No source change. Do not repeat this same approach-only test again without a code/hypothesis change; continue an independent player issue. Next candidates: mine visual artifact source closure, or an independently natural D/X01 event. No deploy/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 41 — deep-mine visual artifact triage (OPEN)

- Inspected the two archived production screenshots `.evidence/tonight-deep-mine-visual-2026-12-14-af6f2dd98/{first-shaft-land,return-shaft-land}.png` and the exact pinned R1 mine-cut GLB. Reparsed all 16,882 triangles: source vertex normals align with triangle winding (dot range 0.99999997..1.00000003), so an initially suspected reversed-normal cause was a calculation-order mistake and was discarded. No exact duplicate triangles either (16,882 unique); no rendering fix was made.
- Verified current prod intake `src/client/engine/world/original-lower-return-intake.ts` still mounts pinned `/models/world-v4/legacy/original-return-r1/mine-cut.glb` (SHA `067d4bdca976ca860c9ea26b00414a3c6bd5b436f47c581bf65053f3aa943ffd`) at `original-lower-return-mine-cut.scene`. Its source material is textureless, baseColorFactor `[0.08866,0.09306,0.10224,1]`, metallic 0, roughness 1, double-sided. R2 candidate `original-return-r2-aperture/mine-cut.glb` removes only 12 exact source-wall triangles for a mouth aperture; it is not a visual redesign and is explicitly not production-authorized. The known dark/faceted appearance therefore remains open; do not hot-swap to R2 or claim visual acceptance. Next evidence should isolate actual mounted shell material/lighting in production visual path and compare against the coherent second-shaft mine art, then implement/review a reversible rendering correction with screenshot regression.
- No source/test files changed. Mountain route remains skipped absent a new hypothesis. No deploy/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 42 — retained mine fixture/source regression

- On source SHA `e9ca57819889296905f0aa6e93f6ed1c0cce3476`, the narrow existing mine source/art test passed 3/3 under managed run `run-8df3cc66006b43dc812f4499dd72ea09` (4.693s test time; `scratch_removed=true`, `cleanup_error=null`). It confirms pinned source/layout, 4,565 authored prop batches/eight texture maps and detach/revisit GPU cleanup. This uses PlayCanvas `NullGraphicsDevice` for the attach test and does not render the mine shell, so it neither resolves nor visually retests the archived black/faceted mine screenshot.
- No code change; visual shell material/lighting remains the open player-facing issue. No deployment, cutover, merge or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 43 — unified X01 launch interaction affordance

- Confirmed the source mismatch: trusted E-key bypassed `triggerInteraction()` whenever the mission runtime was advertised, while the touch button only called `triggerInteraction()`. The runtime flag was global capability, not a local console offer. Fixed the sole interaction route: keyboard and touch now share the existing selector; elevator and portal offers keep priority; X01 is offered only for the current mounted Weiyang console anchor (3m server reach), certified grounded foot, ready world, and installed server support. The existing server departure validator/earned-campaign check was not changed.
- The exact read-only console anchor comes from the existing mounted Goal-B expedition survey and is carried on persistent guest join plus accepted transfer into `weiyang-hub`; it is not permission. Client parser clears it when leaving the hub and ignores invalid/foreign-domain anchor fields. The existing X01 host authority test still covers no-earned/wrong-foot rejection and valid earned console admission.
- Validation: `node tools/run.mjs check` PASS; `node tools/run.mjs build` PASS (existing Vite warnings: `node:module` externalized from libopus and chunks >500kB); focused X01/transfer tests 17/17 PASS and follow-up guest-join test 2/2 PASS. Managed run ids: `run-e13ee4113ee74e37bd67ad7ee8481cc9`, `run-bbe55201192545a39096ab7725527fa0`, `run-d0f360469e974ae4885e9294954d7194`; all scratch cleanup true. Existing six-domain persistent Presence WS route still passes after adding the read-only hub anchor assertion (`run-1fdf8a20a0ea48e8aa53f420dac54611`, scratch cleanup true), but it remains an entitlement fixture, not real campaign victory/client play.
- No browser proof of the four live interaction cases (elevator, portal, empty ground, eligible console) or real six-planet campaign victory/return/reconnect has been produced. Those remain OPEN; no release/deploy/merge. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 44 — mountain entrance reproduced; brake planner remains distinct

- At unchanged production SHA `ae27a496ab1b821f870a34b67c06a40a97d846db`, ran one managed browser attempt with temporary test-only body-blocker diagnostics (`run-a3df6432ab9142908b05364ea062f240`, 159.547s; build/server/browser ran; `scratch_removed=true`, cleanup null). The normal trusted-input approach passed the previously intermittent E499.227/N345.910/H26→[507,346] leg and reached the original station E522.5047/N355.5011/H26 with 0 browser/HTTP errors, then reconnected same principal at H26. It did not reproduce the target block; it later stopped in the test-only grounded planner, which returned an empty route for the already-known exit-to-brake target E524.6/N326.6/H26.14. This remains a navigation-harness gap, not proof the real player cannot traverse it; the full run did not reach brake interaction or cable repair. Temporary diagnostic-only test edit was reverted; production and test sources are unchanged.
- Do not rerun the full approach unchanged. Card #3 remains OPEN: isolate first movement blocker only with a new targeted short trace; separately use normal real inputs to reach brake/handbrake and continue cable ride/summit/return. No production fix, merge, deployment or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 45 — first-shaft shell facet provenance (candidate root, visual test open)

- Parsed the exact pinned R1 `mine-cut.glb` bytes without altering the asset. The single primitive is non-indexed: 50,646 POSITION/NORMAL vertices = 16,882 triangles × 3; only 8,645 distinct POSITION tuples exist (8,637 coordinates are duplicated), and 2,266 shared coordinates carry differing face normals. The archived production screenshot shows the same dense triangle-wise brightness bands. This is direct source evidence that the shell is exported with largely per-face normals and supports the known low-poly faceting diagnosis; it does not yet prove a normal-weld correction improves the in-engine visual or preserve intended sharp edges.
- No production/source asset was changed. Next actionable fix is a reversible candidate that preserves every position/triangle and smooths only co-located normals within a crease threshold, then compare a real mounted browser screenshot against the current screenshot before touching the production pin. Existing normal-winding check remains valid; do not repeat it. 黑面/碎面视觉验收仍 OPEN。No merge/deploy/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 46 — real-input mountain brake route and repair

- On unchanged production SHA `6b0cc527d24bc500eb565981eb4e66865f7bf4df`, improved the existing mountain browser path only where its grounded exact planner returned `[]` for the station-to-brake descent: it now probes that same saved, server-certified route using ordinary trusted keyboard input and the production `LocalWalkSim`, without pose writes, target changes, or collision relaxations. Managed `--mountain-approach --mountain-staged` run `run-03157005daf345dbb5a068c98915e1a9` PASS (175.148s, 1/1; `scratch_removed=true`, cleanup null). Fresh visitor naturally reached station E522.4867/N355.4953/H26; reload restored the principal/checkpoint; normal input reached original brake E524.5979/N326.6303/H26.14, grounded, blocked=0, JS/HTTP errors=0. The actual server repair path accepted the nine strikes and brake pull (the final log reported confirmed impacts and “拉下手刹：等待服务端确认”). This resolves the previous empty-planner false verdict and verifies station-to-brake/repair once, not repeatability or full cable ride.
- Browser regression test change is limited to that route fallback; remaining mountain cable boarding/ride, mid-station, summit, snow-wing return and full cable-repair reconnect remain OPEN. No production change, merge, deployment or release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 47 — checkpoint-hold fix repeatability and cable server-foot divergence (OPEN)

- Pushed candidate commit `003462097d3d923c071301f87414de175c0959be` to `codex/v4-luna-close`. It adds a client hold at the exact server-restored foot while matching client support is unavailable, plus a focused helper regression. `tests/world-v4/sky/d-a01-portal-host.test.ts` passed 10/10 and managed `node tools/run.mjs check` passed (`run-483f9d8215ac4be1952defe2e1ff41f4`, scratch cleanup true).
- A real browser route under `run-1b2a513f064f490cb4b46c539dfe2dd0` passed 1/1 (182.717 s): it restored H26, reached the original brake at H26.14 and the server accepted nine strikes + brake pull. On the next same-route attempt `run-07eaf69694fc45d98582da0cc84ebc15` failed after reconnect: authority restored E522.3/N355.43/H26 but the client was H19.787, with `awaiting-ground-support/certified=false`. Both test runs had `scratch_removed=true`; therefore the hold fix is intermittent and checkpoint restoration remains OPEN, not resolved.
- A separate one-off cable-extension attempt `run-3cdb77a96e37406091a07d39dfe2dd0` reached the local wheel coordinate E481.668/N424.566/H24.489 and rendered “拉紧缆索”, but cable state stayed `cableHeight=0`, `cableAligned=false`, `cableTurns=0`; server emitted `awaiting-ground-support/certified=false`. This demonstrates a client-local affordance can outlive the server's accepted walking foot. It is not a verified repair defect; no successful wheel action/ride was established. Diagnostic-only test edits were reverted. Managed scratch cleanup was true.
- The normal candidate exploration was discarded without modifying production asset pins; no visual correction or screenshot comparison is claimed. No merge/deploy/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 48 — pending workset no longer masks authoritative restore hold (OPEN)

- New production hypothesis: an outstanding client workset suppressed the whole restore-grounding branch, so an already accepted host checkpoint could still be exposed to local gravity before exact support mounted. Adjusted `vertical-slice-main.ts` to always evaluate/hold an unresolved server-restored foot first, while keeping generic fallback grounding gated until no workset is pending. No alternate floor is inferred and no contact/input is certified by the hold.
- Managed `node tools/run.mjs check` PASS in `run-adc3a3a1facd4189bbee946616e1f30d` (47.6s, `scratch_removed=true`). Focused portal host suite passed 10/10 after the source edit. Real isolated browser `--mountain-approach --mountain-staged` passed 1/1 in 177.197s: reconnect restored station E522.5145/N355.5045/H26; normal keyboard movement reached the original brake E524.5986/N326.6287/H26.14, grounded, blocked=0, browser/HTTP errors empty; server accepted nine strikes and brake-pull request. Evidence JSON SHA-256 `21753FBCD3B4537EF6BE17EC296A168F0F4B648495695138B1B32765A6BD4197` remains under owned temp run `run-7c926173ba0e441fb22455f1c417aad6`.
- The browser process exited 0 and test passed, but the managed-temp wrapper recorded `EVIDENCE_MISSING_OR_UNSAFE` because this harness writes `evidence/d-mountain-approach.json` while this invocation predeclared `evidence/d-mountain-approach-pending-restore.json`; moving the owned evidence did not change the immutable run receipt, and `finish` remains blocked by `EVIDENCE_MANIFEST_MISMATCH`. Do not manually delete its scratch; retain this as test PASS with manager-evidence/cleanup failure explicitly open.
- This only re-establishes the station→brake/repair path once after the new change; the prior reconnect regression remains intermittent until direct server/client foot diagnostics demonstrate stability. Cable mount/ride, complete mountain objectives/return, all six regions, X01 victory/return, underground gameplay loop, visual parity/faceting, mobile, 64-person capacity, performance comparison and Solar full-candidate review remain OPEN. No merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 49 — X01 live pilot pipe and terminal world handoff (OPEN)

- Found a player-blocking production omission: X01 input passed through `FormalPresenceClient.controlSpaceMission`, whose `allowSpaceMissionControl` option defaults closed, but the production `vertical-slice-main.ts` never supplied it. Existing isolated scene/input and WS tests wired their own callback, so those passed while ordinary gameplay silently emitted no pilot input. Wired the production callback to the same fresh identity-matched mounted X01 scene lease, and to visible/ready client state.
- Closed the other end of the playable loop: a journaled terminal X01 outcome now releases server movement ownership without deleting the mission receipt; the client remembers terminal outcome after live projection expiry, suppresses duplicate launch, and clears the space scene. Presence resume publishes an existing terminal receipt even when it no longer owns walking. A persisted victory remains the existing server-side authorization for Goal-B planet gates; no client progression flag was added.
- Regression: mounted WS/POLL, live client bridge/input and X01 affordance/input tests passed 9/9 (`tests/server/d-mounted-space-mission.test.ts`, `tests/world-v4/space/d-space-control-hotpath.test.ts`, `tests/world-v4/space/d-space-mission-input.test.ts`). Managed `node tools/run.mjs check` PASS at source state (`run-aea57a9deee846588230972fc1be4e7f`, scratch removed). This proves wiring/buildability and terminal-lock semantics, not a real browser campaign, natural X01 victory, first landing, region walk, return or reconnect; those remain OPEN.
- No deployment/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 50 — touch flight controls for X01 (OPEN)

- Confirmed a mobile gameplay hole from the production input path: X01 mission input was wired only to keyboard events; a trusted touch on the canvas could arm the scene but supplied no movement/steering/fire controls. Added a coarse-pointer-only on-screen held-control panel for all six flight axes plus fire, feeding the existing input adapter. It is shown only while the server-owned mission is active, the exact scene lease is ready, and the client is visible/healthy; pointer cancel, scene/mission teardown and authority loss release held controls. No mission permission, simulation, reward or server rule changed.
- Validation: managed `node tools/run.mjs check` PASS (`run-d3ff9b1567ee49488d2e274b64d6fece`, scratch removed; rerun `run-e050ce0dc2c04aed93239e6f1dbee906`, scratch removed). Focused touch-control regression PASS 1/1 (`run-28afc5c98d3f43d38d797a414a7f24c8`, scratch removed). A prior wrapper attempt was blocked before launch by `TOTAL_SCRATCH_BUDGET`; retry succeeded. No real phone or full browser campaign has yet validated this UI, so mobile X01 acceptance remains OPEN.
- No deployment/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 51 — isolated X01 browser proof and evidence routing (OPEN)

- The first isolated X01 WebGL run passed both browser specs, but managed-temp correctly rejected cleanup because `d-a01-run-isolated.mjs` forwarded `JA02_EVIDENCE_DIR` without forwarding the test's actual `A_P0_EVIDENCE_DIR`; the screenshot landed in the worktree instead of the declared run evidence directory. Fixed the runner environment pass-through and reran only after that harness change.
- Managed browser run `run-13652fe68c7a4c9aa7e257ff5780e3f1` PASS, 2/2; managed evidence routing and scratch cleanup PASS. RTX 4060 Laptop / WebGL2, four pinned GLBs loaded with expected SHA/length, 5 draws, 5 actors, scene lease ready, 44,962 changed pixels; query-preview regression confirmed zero mission state/input/wire frames. Screenshot: `.evidence/managed-temp/run-13652fe68c7a4c9aa7e257ff5780e3f1/0-x01-gpu-scene.png` (SHA-256 `8711189df8c2e492fcfdabb278336c3c8be7f11fa7128e845dd29d23485ea7`). Scope is isolated scene rendering only, no natural departure/combat/campaign authority or gameplay claim; visual-quality review and full X01→planet flow remain OPEN.
- The earlier manager-rejected run `run-11a745e1b3c347d19d9397f17f989042` exited with browser PASS but has `cleanup_eligible:false` due the evidence-path mismatch. Preserve it; no manual cleanup. No deployment/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 52 — X01 chase camera follows ship heading (OPEN)

- Confirmed the X01 camera used a fixed world-Z offset. Once the player rotated the ship, the camera stayed behind the old world axis, so turning could leave the player looking nose-on or lose chase orientation. Camera offset now rotates with the accepted player ship quaternion; the aim point remains the authoritative player position. No movement, mission or authority behavior changed.
- Validation: focused PlayCanvas scene regression PASS 1/1 (`run-6178ed16717b4503a664a3f48c0774b1`, scratch removed); it turns the accepted ship 90° and asserts camera chase moves from Z to X. Managed `node tools/run.mjs check` PASS (`run-cb9086dda2da4332a4024755d9674f5b`, scratch removed). Full browser campaign and real flight visual check remain OPEN.
- No deployment/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 53 — durable X01 reducer victory regression (OPEN)

- Strengthened the existing X01 host regression, which previously only defined a local `unlocked()` rule while leaving the accepted mission active. The test now drives the production durable host/reducer to terminal victory with bounded valid pilot inputs, restarts the host and verifies the exact victory journal survives, rejects duplicate admission, and checks the first landing gate is per-principal and victory-only. `assistedPilot` is explicitly a deterministic test driver, not evidence of normal player gameplay.
- Managed focused run `run-625f207752d44c8ea8b47bbe81155897`: 6/6 PASS; 24.3s victory-loop test, `scratch_removed=true`, `cleanup_error=null`. Natural player piloting, first planet landing/walk/facility/return/reconnect remain OPEN; no gameplay acceptance inferred from this reducer test.
- No deployment/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 54 — reject vertex-normal smoothing as mine fix

- Reproduced the exact mine-return visual in the existing WebGL2 mounted-source harness and tested a crease-preserving normal-smoothing candidate against identical camera/view pixels. The source normal rewrite produced no above-threshold pixel changes in the actual rendered view, so this candidate does not address the black/jagged player-visible defect; all experimental production/test edits were reverted. No asset pin or production rendering change shipped.
- Two managed evidence attempts (`run-9c00e4be08a8401d9dd8b18ffb3c34bf`, `run-4deb8b292fee4ff2a9ed4d09a6de931c`) failed before declared screenshot evidence was emitted; both have `cleanup_eligible=false`, preserve their run directories and receipts, and do not manually delete. The second attempt falsified this correction path; switch to mounted material/lighting provenance rather than retrying normal smoothing.
- Mine visual acceptance remains OPEN. No deployment/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 55 — distinguish mine asset from scene-level black facets

- On a changed diagnostic run, the WebGL2 SwiftShader isolated-return renderer mounted the exact return-shaft asset and exposed its instantiated material: `StandardMaterial`, `useLighting=true`, `metalness=0`, `gloss=1`, diffuse `[0.3294,0.3373,0.3529]`, no diffuse/normal/light maps. A material clone with `gloss=0` and zero specular changed 0% of captured pixels in the checked landing view. Its captured 320×180 isolated landing image is visually a coherent wood/rock entrance, not the archived black-jagged full-world view: `.evidence/managed-temp/run-debde6329b8548819a6eb23d3d5b86fa/0-mine-rough-material-trial.png` (SHA-256 `5e564a404123e0467ac82a0ff210a4d2d2dbbeb9e5bc8d10d1a216902445ca8a`). This is narrow renderer evidence only; SwiftShader view/material parameter trial is not player-scene visual acceptance.
- The vertex-normal smoothing hypothesis and its temporary production/test changes were discarded in batch 54. The actual dark facets are not yet localized to the mounted mine-cut shell versus additional full-scene terrain/relocation owners. Next diagnostic: inventory exact visible render roots/materials at the archived player camera pose and compare their source hashes, rather than altering this asset pin or retrying the same material/normal knobs.
- Managed browser run `run-debde6329b8548819a6eb23d3d5b86fa` PASS, cleanup true; captured 202 actual return-shaft visual/route metrics and material trial. Mine visual acceptance remains OPEN. No deployment/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 56 — real-input cable-wheel continuation (player route partial PASS)

- Extended the existing normal-input mountain route behind `--mountain-cable`: after the prior station reconnect, brake approach, nine E strikes and handbrake, it uses the mounted collision route planner to guide trusted WASD/mouse input to the actual front cable wheel, records local support/runtime roots and host motion status, then invokes one ordinary E interaction and asserts the host repair state advances. Added a dedicated runner flag; aligned the managed evidence manifest with the exact JSON filename so failures retain evidence.
- Managed run `run-b1230cccc43c4ef995bdc767c60c7670` PASS, browser 1/1 (2m35s; scratch cleanup true). Fresh player reached station E522.498/N355.499/H26, reconnect restored same checkpoint at H26 on this run; brake station and normal nine-strike/brake interactions passed. Trusted input then reached cable wheel E483.022/N424.448/H25.166, grounded, `blocked=0`, mounted terrain provider `front-r2/town/d-r30-ridge-448-398`; one E tap advanced the actual host cable-height state 0→0.125. JS/HTTP errors empty. Evidence `.evidence/managed-temp/run-b1230cccc43c4ef995bdc767c60c7670/0-d-mountain-approach.json`, SHA-256 `fc3afb5591c033b02058f732c7f08e3423a30a43e8d081e3fec047f93a2db55b`.
- A preceding run on the same route (`run-54f69316f9e44baeb315d1b0832c3ab8`) independently observed the saved accepted H26 checkpoint fall to local H19.698 after reconnect; it failed the existing restore assertion before reaching the wheel and its manager receipt has `cleanup_eligible=false` due a mismatched evidence declaration. Preserve that run and original evidence; this intermittent reconnect/support loss remains OPEN. It was not reproduced in batch56. Cable alignment/three turns, weights, boarding/ride, summit and return remain OPEN. Do not claim full mountain acceptance.
- No production code change. `git diff --check` PASS; no full suite repeated. No deployment/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 57 — checkpoint evidence corrected; wheel action repeated (partial PASS)

- Fixed the existing `window.__uw4Slice` diagnostic getters: `Object.assign` had evaluated accessors once and frozen `groundTrace`/ground readiness as startup snapshots. They are now live getters; captured the exact Presence join checkpoint so the browser test can distinguish the saved H26 authority foot from the later local grounded pose. Strengthened reconnect acceptance to require `worldGroundReady` and exact mounted support at the restored foot (rather than merely an indexed/traversable chunk), then asserted checkpoint domain/revision/coordinates, mounted readiness and support height. No movement/authority behavior changed.
- `node tools/run.mjs check` PASS (`run-de3fb60f538b4867959d16b56fd1659d`, scratch removed). Full isolated ordinary-input route `--mountain-approach --mountain-staged --mountain-cable` PASS 1/1 (`run-7d64bd985c734e6db6a2d3122f7b75dc`, 209.922s, scratch removed): rejoined town at the saved H26 station, mounted support confirmed, reached the real brake and wheel, 9 strikes + handbrake accepted, and one ordinary E action advanced host cable height `0→0.125`; JS/HTTP errors empty. Evidence `.evidence/managed-temp/run-7d64bd985c734e6db6a2d3122f7b75dc/0-d-mountain-approach.json`, SHA-256 `e210499603d06d22333e23e6e5a940c8ecb00320ebff68590bfe832f118f7834`.
- A prior run after adding the assertion failed only because the host checkpoint is quantized to E522.52/N355.51 (2 cm), not because restore/support failed; adjusted the regression to a 3 cm quantization tolerance and reran green. A prior historical run still documented an actual reconnect fall, so intermittent restore remains OPEN. Both current wheel runs also report server `awaiting-ground-support` for local client-led motion; the test does not treat that as a certified host foot, nor claim complete server motion certification. Cable alignment/turns, weights, boarding/ride, summit and return remain OPEN. No merge/deploy/cutover/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 58 — prevent a streamed lower floor from replacing a saved checkpoint (fix under repeatability review)

- Reproduced the reconnect fall in managed browser run `run-ec3f75dd289d49b39bc71cd634bb4306`: host join restored E522.51/N355.50/H26, but before `original-front-base-dock` had mounted the generic `town-core` support at H19.697 became ready, `worldGroundReady` was set and the player fell 6.30m. The failure was in the pending-workset generic grounding branch running ahead of the exact authoritative-checkpoint hold; a different streamed surface could satisfy generic readiness. Added `canGroundFromPendingWorkset()` to keep that path closed while an exact authoritative restore is unresolved, with a focused regression asserting the generic fallback is rejected. Managed focused portal suite 10/10 PASS (`run-b421bd7f45534c559118abf4986e665a`, scratch removed); managed `node tools/run.mjs check` PASS (`run-730aead68ba04eb0a166b63ed7b871ec`, scratch removed).
- Browser route `run-e52033dc51cd4061bb3e9112e07ec6d5` confirmed the new restore assertions passed and got back to the cable wheel, but failed because the experiment held E continuously: production interaction is discrete presses (each `.125` lift, 240 ms server cadence), not a key-hold loop. Updated the test to make eight ordinary E presses and then three distinct ratchet turns. The next run `run-ebe45d719c344d3b9271d9d42729faa6` stopped earlier at the known first approach point E499.20/N345.88/H26 (`blocked=1218`), before reconnect/cable, so the new discrete sequence remains unverified. Both browser failures have valid evidence and clean managed scratch; do not claim the restore fix is finally repeatable or the repair complete. Server `awaiting-ground-support`, intermittent front approach, remaining cable/weight/ride/summit/return, six-region, campaign and visual/performance acceptance remain OPEN. No deploy/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 59 — hide expected warm-candidate churn from players

- A real ordinary-gameplay screenshot captured in `.evidence/front-deck.png` (1280×800, SHA-256 `FF5EFFE18C56ECBB9984E0D910587BC7125968F4280533726E9799BE0CFDEA9D`) showed the town usable, but a bottom-left “图形预热候选未通过…prewarm draw set changed” warning obscured play. The startup retry already treats this exact mounted-instance replacement as a bounded, retryable warm-candidate miss; after retries it closes the cover and falls back to actual-scene warming. It is not a world or GPU-fence failure. Kept failure diagnostics in `startupPrewarm`, but now only opens recovery UI for real failures; the known draw-set replacement no longer emits a false player-facing error.
- Managed `host-startup-retry.test.ts` PASS 3/3 (`run-fd7401bc55c74e0aa5db6be89be3809a`, scratch removed), including exact classification and preservation of genuine GPU errors. Managed `node tools/run.mjs check` PASS (`run-03d9465335664dbc9d368979df9dba22`, scratch removed). UI browser proof after this edit remains OPEN; the screenshot is pre-fix baseline evidence, not a claim that the warning is gone in the browser. Existing route/restore, cable interaction and all remaining final-candidate acceptance gaps are unchanged. No deploy/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 60 — browser verifies warm-churn warning suppression (PASS)

- Ran the real production entry query-gate with the normal covered-prewarm path enabled (removed `prewarm=off` from that spec). On RTX 4060 Laptop / WebGL2, startup reported `status=failed`, `steps=11`, error `prewarm draw set changed; retry with current workset`, while `falseWarmupWarning=false`; the world remained connected and usable, X01 stayed unarmed, no mission wire frames, JS or HTTP errors. The isolated X01 WebGL fixture also passed (four pinned GLBs, 5 draws, 44,962 changed pixels, lease ready, blur disarmed, zero live instances after clear). Managed `--x01-scene` 2/2 PASS, `run-229f9cafa0f742709e5cb404c90ee22f`, scratch removed. This is direct browser verification of the UX fix and isolated presentation cleanup, not natural campaign/gameplay proof.
- The persistent screenshot `.evidence/front-deck.png` remains explicitly the pre-fix player-warning baseline (SHA-256 `FF5EFFE18C56ECBB9984E0D910587BC7125968F4280533726E9799BE0CFDEA9D`); the successful post-fix browser evidence was logged by the runner but its disposable screenshot was intentionally cleaned. Mountain reconnect repeatability, server motion certification, full cable repair/ride and six-region/campaign acceptance remain OPEN. No deploy/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 61 — ordinary dual-visitor host smoke after restore/UI fixes (PASS)

- Initial production PlayCanvas + original mounted Node Presence smoke passed 1/1, but inspection of the test showed it used `#desktop-enter` and acquired Pointer Lock. That violates the project's isolated browser input constraint, so this run is retained only as historical evidence and is not counted as compliant acceptance. The spec was rewritten to use ordinary canvas drag-look without requesting Pointer Lock; see batch 62.
- No source changes in this batch. Open final-candidate items remain full X01 natural campaign/return/reconnect, six regions, underground loop, repeated mountain checkpoint + wheel repair/ride/summit/return, same-camera visual review, true phone, capacity and Solar review. No deploy/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 62 — dual visitors, drag-look and touch jump without Pointer Lock (PASS)

- Replaced the legacy smoke test's `desktop-enter`/Pointer Lock path with a trusted canvas click plus mouse drag-look; added explicit assertions that `document.pointerLockElement` remains empty during look, movement and Escape release. Managed mounted-host browser run `run-4eff77da47da4afda3c8b5fa14198ab3` PASS 1/1 (76.246s, `scratch_removed=true`). Two independent clients joined the original mounted Node host over WS, each got exact grounded town support and remote avatar. Drag-look changed yaw/pitch; normal WASD moved >0.6m and replicated to the other visitor; Escape released controls, a later explicit canvas gesture resumed without lock; real touchscreen tap jumped and landed. Weather/night/Zodiac snapshots remained synchronized, and JS/HTTP errors and flight/sky-wing/X01 pilot frames were empty.
- This closes a narrow dual-client town input-safety smoke only. It is not permission to run headed pointer-lock automation and not proof of elevator/portal/empty-ground/console action matrix, all-region travel, natural X01 campaign, real phone, capacity, full mountain ride or Solar final review. No deploy/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 63 — ordinary E on empty spawn ground has no side effect (PASS)

- Extended the same policy-compliant drag-look D-A02 browser run with one real E press at the fresh Presence spawn (E223/N180/H12) before selecting a route. The test snapshots the player foot, records event/transfer/mission-depart wire frames, and asserts position unchanged and no interaction wire is emitted. Managed run `run-bf2701306dd14c668e9624061e02671f` PASS 1/1 (71.697s; scratch removed); both clients remained connected, no JS/HTTP errors, no Pointer Lock or pilot action frame. This covers only the “empty ground” selector case.
- Elevator offer/action, portal, eligible X01 console and touch-action parity still need separate real production-entry cases. Full campaign, region exploration, reconnect loops, performance and final review remain OPEN. No deploy/cutover/merge/release. 本轮已读 Muse 新文件：无新增。

## 2026-12-15 Luna batch 64 — accepted mountain station checkpoint survives natural reconnect (one live PASS)

- The earlier reconnect assertion incorrectly compared a server-quantized saved foot against fixed `[522.5,355.5]`; on the captured run the actual station was E522.549/N355.518 and host round-trip E522.55/N355.52, a correct ~2 cm quantization. Changed the regression to compare join checkpoint against the actual immediately preceding station pose, while still requiring exact H26 support and `worldGroundReady` before enabling the world.
- Managed production browser route `--mountain-approach --mountain-staged` PASS 1/1 (`run-9cf00deb3fbc4d28a87583b14d1d58cb`, 173.744s, scratch removed). Fresh player reached station E522.491/N355.497/H26; Presence accepted station foot E522.49/N355.50/H26; same visitor reloaded and restored that exact rounded checkpoint, exact mounted support `topH=26`; ordinary input then reached original brake E524.600/N326.603/H26.14, and host repair state recorded 9 strikes plus brake pull. `blocked=0`, JS/HTTP errors empty. Evidence `.evidence/managed-temp/run-9cf00deb3fbc4d28a87583b14d1d58cb/0-d-mountain-approach.json`, SHA-256 `95dbac7139633f8faab9e9e629363b8e851f81766ac82fc4837b6ab4c78c6aad`.
- The historical intermittent fall is not declared resolved after one clean replay. The previously blocked E499→[507,346] segment passed this route; added support/body/slope probes that only serialize if it stalls again. Cable completion/ride, summit and return remain unverified. No deployment/cutover/merge/release. 本轮已读 Muse 新文件：无新增。
