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
