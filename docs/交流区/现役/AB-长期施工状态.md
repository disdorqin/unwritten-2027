# AB-长期施工状态

Pool: AB最终总装61项（2026-12-05）；本文件为唯一滚动状态表，任务定义/验收仍以项目根任务池为准。

- Worktree: `.worktrees/window-b`
- Branch: `v4-legacy-migration`
- Functional candidate HEAD: `10b44f451` (A31 ENH 3D residency and frame/room/layer scope metadata; A31 observe/merge/commit hysteresis fix; A22/32 prepare/workset and vertical prediction; pushed to `origin/v4-legacy-migration`).
- Remote check: A固定SHA `243d5a0c011f10b69fd9b01ca952819e54ccfeb7` 是HEAD祖先；本轮各功能提交均推送到自有分支。保留既有untracked证据与探针，不清理。
- C/D只读HEAD（2026-12-05）：C `413cb8452dea5a8c731ad5ed683966b8cdee30e2`，D `95279fe26b1c518900f2f24264343362238b0af1`；两边均有进行中的证据/交付，未修改。C `ramp-provider-handoff.json`当前仍`candidateOnly=true,mountAllowed=false`；source proof称坡/顶净空扫描完整，不能当AB已装载或授权。
- C/D执行令以固定receipt准入，当前A61/A62、A63/A64/A65、A71/A74保持WAIT；不以目录存在改变权限。A86保留USER_APPROVAL发布门。
- Current batch: A22 now has a speculative target-workset contract which streams only an explicit portal foot, cancels on rejection, and replaces that prediction with the accepted server landing while retaining source residency until target S is ready. It is not wired to production portals because the current manifest has no canonical cross-domain portal anchors; no guessed landing was introduced. A32 streaming prediction now uses accumulated actual elapsed time, skips overlapping update promises, and resets velocity on accepted domain change. A14/A17 public S-provider handoff is in `docs/技术文档-4.0-AB公共S接入接口.md`; C/D read-only API evaluation only, no mount receipt change. A35 still schedules PlayCanvas AssetRegistry dispatch and visual instantiation, not internal fetch/decode/upload/GPU work.
- Latest A35/J-A02 validation (2026-12-05): `node tools/run.mjs check`, `node tools/run.mjs build`, and engine/runtime tests passed; isolated headless formal browser test passed 1/1 in 45.5s after waiting for independently streamed, certified support for both WS and POLL visitors. It exercised real keyboard out-and-back, actual streamed visual/S, Bell interaction + server authority, client sync, reconnect/resume and poll fallback. Evidence: `.evidence/ab-a35-live-final-9af4de2285dd4371b68c803529852f0c/` (including `g1-adjacent-chunk-walk.json`, `g1-bell-authority.json`, captures and isolated service logs). Earlier runs exposed that a visitor can be connected before local streamed S is ready; the test now awaits actual mounted support rather than weakening movement thresholds. Test-owned service PID exited after the run.
- Latest A22/A32/J-A02 regression (2026-12-05): runtime suite 51/51, check/build passed; a new isolated service on `127.0.0.1:8098` and fresh Playwright contexts passed `ja02-v4-formal-dual-client.spec.ts` 1/1 in 47.7s. Evidence `.evidence/ab-a32-stream-predict/browser/` has real town-core keyboard out/back, Bell scene prompt + server accepted state, second visitor observation, reconnect/resume and POLL visitor; server logs show all test visitors left; isolated PID `45964` was verified and stopped. This revalidates G1 regression only, not cross-domain acceptance, portal preflight, hardware performance or full G1.
- Latest A31/A23 spatial-scope slice (2026-12-05): optional ENH bottom/top + frame/room/layer labels now pass through `ChunkManifest` → legacy compiler → `DomainLoader` planner; planner uses true vertical distance when foot H exists, hard-gates mismatched or missing labels for constrained chunks (and prevents coverage fallback bypass), while unscoped legacy chunks retain 2D behavior. S-sidecar scope inherits instance then chunk placement. Stream prediction and accepted source-foot keep height. Verification: residency 5/5, combined residency + world runtime + compiler 60/60, `node tools/run.mjs check`, `node tools/run.mjs build`, `git diff --check` passed. Commit `ad82f58a116776c71cf16753513c5bdd33b06e7f`; candidate-only API, no new canonical room/frame/portal data and no real vertical room transition evidence; A23/A31 remain PARTIAL.
- Latest A31 streaming planner follow-up (2026-12-05): `ChunkStreamPlanner.observe()` is non-mutating; current and predicted foot observations merge before one `commit()` so prediction order cannot mutate hysteresis/LOD history; obsolete-mount cancellation also reads observation only. Compatibility `plan()` remains observe+commit for one-foot callers. Verification: runtime/residency/compiler 61/61; check/build/diff-check passed. Commit `10b44f45177a84b24443149ed36890ebf23d9512`; still no 3D portal graph, current/predicted/transition budgets, or real multi-room data.
- A13 public-provider proofs: strict source-frame BSP collision/cell parsing; one 3-D support-cell provider resolves convex brush halfspaces for sampled support and body-volume clipping, including yaw/translation, model-0 static/world separation from dynamic models, S-index lifecycle and explicit missing-brush failure. Synthetic sloped/rotated positive and outside-volume negative regressions pass. Historical pinned D snapshot `ef3a9131` proof parsed 29,860 planes, 6,170 world brushes and 95 cells (`.evidence/ab-a13-bsp/read-only-provider-proof.json`). Rechecked current D HEAD `95279fe26b1c518900f2f24264343362238b0af1` read-only: 95/95 providers created, 1,520 grid probes, 272 provider-local support samples, zero provider errors; 95 S-only placement leases registered and domain-released, leaving 0 leases, 0 visual fetches, and no post-release query result. Shared `SupportIndex` returned support in 762/1,520 spatial probes while S was leased. Evidence `.evidence/ab-a13-bsp/current-d-95279fe-provider-check.json` and `.evidence/ab-a13-bsp/current-d-s-only-leases.json` (collision SHA `9973335e…`, support-cell SHA `96d6d31d…`). The 37 body-clip overlaps are diagnostic observations, not route pass/fail. Candidate-only: no D files copied or mounted, no D receipt, route acceptance, authority or 59/59 coverage implied.
- Latest A14 movable BSP provider slice (2026-12-05): `createSourceBspModelProvider` computes bounded convex brush vertices from authored halfspaces, uses path-knot vertex bounds for a piecewise-linear translation envelope, queries only explicitly allow-listed support brushes, and updates clip/support together only when an authoritative position lies on the authored translation path. `SupportResourceRegistry.acquireSourceBspModel()` gives placement-scoped S-only leases, shared source refs, failure-safe refcounts and domain release; no GLB load. Regression covers closed/mid/open and multi-segment collision/support, invalid-update atomicity, stale-lease rejection and failed sibling validation not consuming another placement ref. Current check/build/runtime passed; runtime suite 48/48. Read-only D candidate at `95279fe26b1c518900f2f24264343362238b0af1`: provider construction/state update succeeded for all 18 dynamic door records; separately the source cargo-lift model-5 9-brush path `lift6→lift7→lift8→lift9→lift6` created as a four-segment path and accepted all five waypoints. Evidence `.evidence/ab-a14-bsp/d-current-cargo-lift-path-check.json`. This is API/schema compatibility only (`candidateOnly=true,mountAllowed=false`), not D52/59 coverage, server-authoritative wire integration, yaw-pivot rotation, continuous swept collision, passenger motion/boarding, D domain mount, or live ship acceptance. No D files changed.

## 当前可核事实（不是整项收工）

- 旧候选注册表：12 chunks / 39 assets / 39 placements / 6 domain IDs；六态快照记5 chunks mounted、7 blocked，39个visual已导入。BLOCKED不是“允许无碰撞加载”。
- 六态快照仍将所有12 chunk的 traversal/authority记为not-verified；本轮已知额外G1证据是M12记录的town-core正典地面与广场79.7m实键盘双向通行、铃场双访客受理。该路径不替代酒馆入室/上层、域accepted、五项P0或G2。
- 旧六态快照backend标注softwareRendering=true、hardwarePerformance=not measured；不得作为PC/手机性能结果。
- 当前activity map有15 bindings，但文件内明确标为prepared-only；不等于15项玩法已接线。
- 六态源：`assets-source/world-v4/legacy/runtime/legacy-world-six-state.json`；玩法映射：`assets-source/world-v4/legacy/runtime/b-activity-port-map.json`；历史实走与实际修复：`docs/交流区/现役/4.0-B-R06-R07-活动映射与M12实游账.md`。
- A02实证生成器`tools/asset-pipeline/inventory/b-a02-reconcile.mjs`读取既有B清单，不重捕获资产。静态入口图结果：1023个legacy TS文件、761个reachable模块（1个`town-entry.ts`+任务书口径760个builder/source）；非production 262；全仓GLB/GLTF 102；当前4.0 registry 39资产/39 placement/12 chunk/6域；15 activity bindings仍prepared-only。逐条源清单和交叉台账在未跟踪证据`.evidence/world-v4/legacy/a02-inventory-2026-12-05.json`及`a02-reconciliation-2026-12-05.json`。
- A02 source crosswalk：39/39路径已解析；tavern `Scene_tavern.glb`原件 SHA `06da744c…`与registry `sourceRevision`完全一致，不重复捕获。35条TS source位于entry reachable graph；剩3条为front-ridge/test-only、starport/test-only、original-town-walk/candidate-branch-or-unwired。不能因registry里有placement抬升旧生产入口状态。12 chunks中5 mounted、7 blocked，所有chunk六态traversal/authority未验证；15活动绑定均prepared-only。仍须解释760个reachable builder与当前候选资产/活动归属，A02保持PARTIAL。
- 本工包验证：`node --check tools/asset-pipeline/inventory/b-a02-reconcile.mjs`通过；reconcile一致性断言通过；schema及编译器回归12/12通过（owner/dependency冲突负例包含在内）。
- A03本工包实现：`EngineHost.deferCleanup()`由共享`CleanupScope`持有，严格LIFO、幂等、逐项容错；candidate与vertical-slice在pagehide调用唯一host.destroy，启动异常也销毁部分构造host。输入桥、presence、远端avatar、渲染/材质、DomainLoader各域、地形S lease、容器和调试全局均注册回收；避免清理用户3.x入口。
- A03验证：`node tools/run.mjs check`通过；`node --import tsx --test tests/world-v4/runtime.test.ts` 36/36通过，新增CleanupScope逆序/幂等/异常容错测试。真实浏览器pagehide后资源计数归零与重入未测，因此保持PARTIAL。
- A33本工包实现：`ContainerRegistry.clear()`作为最终owner teardown先解除本registry的pin，再通过统一`unload()`销毁持有的实体、移除并unload PlayCanvas Asset；普通`unload()`的lease保护不变。
- A33验证：`node tools/run.mjs check`通过；runtime suite 39/39通过，覆盖active-lease clear、共享Asset一次加载、单consumer取消后另一个消费者成功、最后consumer取消删除Asset及迟到load不可复活。Asset事件由真实PlayCanvas Asset对象、fake App registry驱动；并非浏览器GPU/多域压力证据，整体仍PARTIAL。
- A34本工包：compiler在哈希同一资源时写入LOD `byteLength`；DomainLoader将估算带到ContainerRegistry，容器仍按逻辑asset/revision/LOD/URI去重；idle cache以最近使用优先，受容器数与encoded-resource-byte双预算限制，只回收无lease/无live instance项。39资产/39LOD累计51,909,372 encoded bytes；此值不是解码CPU内存或VRAM。未知大小仍受数量上限约束并通过`unknownResourceSizeCount`暴露。验证：编译器/runtime 46/46，`node tools/run.mjs check`、`node tools/run.mjs build`及`git diff --check`通过；A34仍PARTIAL，尚缺deviceGeneration/decoder/backend物理键、运行时加载进度计量及浏览器/GPU/设备资源证据。
- A35本工包：DomainLoader通过注入的`scheduleVisualInstance`将实际PlayCanvas `container.instantiate()`提交到共享`BudgetQueue`，候选host每帧drain；任务具priority、估算CPU ms及AbortSignal，域卸载/代际取消时待执行实例不落地；UI诊断显示队列pending/completed/failures及最近120帧队列drain P95/overshoot。队列任务仅实例化同步CPU阶段，bytes=0（GLB已由PlayCanvas loader载入）；PlayCanvas真实fetch/decode/上传和GPU释放尚未由此队列统筹，不能宣称全A35完成。相关验证：engine/runtime 49/49、`node tools/run.mjs check`、`node tools/run.mjs build`、`git diff --check`通过；隔离headless Chromium实际运行J-A02双访客套件1/1通过（45.2s，含双WS访客、键盘双向路、触屏、铃场授权受理、拒绝回退、resume与POLL）；候选截图记录`total=3,pending=0,p95Drain=0.10ms,p95Overshoot=0.00ms`，证据 `.evidence/ab-a35-queue-metrics/playwright/`。这只是该headless运行样本的队列阶段数据，不是设备GPU/真实浏览器硬件性能结论；A35仍PARTIAL，待多chunk压力与Asset fetch/decode/upload阶段证据。
- A21实现：`FormalPresenceOptions.knownDomains`接候选registry域清单；self-join必须处于登记域，活动域/revision随server join或accepted transfer更新；目标未知时发包前拒绝。accepted landing传给LocalWalkSim，目标域support未ready之前保持停步。无坐标伪造或权限本地授予。
- A21验证：`node tools/run.mjs check`通过；专项联合回归35/35，含`player-network`15、server world transfer10、accepted-domain source contract及transfer-client tests。转移回复必须与本次精确请求域一致，mismatch映射rejected而非本地消费accepted。没有真实双访客切图、frame转换及目标双工作集ready实证，保持PARTIAL。
- A22本工包实现：新增`DomainTransitionWorksets`，只由server accepted回调启动；记录原domain/原脚位，accepted目标landing仍由服务端提供。目标脚位由真实支持查询确认并落地前，stream pump同时激活源/目标域及各自脚位；目标S ready后才撤销源保护，后续由原loader逐块回收。测试入口拒绝并发转场，reject/timeout/disconnect不进入transition，因此不影响源域。未新增服务端权限或客户端landing字段。
- A22验证：`node tools/run.mjs check`通过；`node --import tsx --test tests/world-domain-transition-worksets.test.ts tests/world-domain-transfer-client.test.ts tests/town-presence-accepted-domain.test.ts` 13/13通过；`git diff --check`通过。保持PARTIAL：当前现有router没有转场preflight/prepare协议，target workset只能在服务端accepted并提供权威landing后准备，尚不能达到严格prepare→server commit顺序；无真实浏览器双访客目标加载/失败回退/资源释放记录。
- A15工包实现：DomainLoader不再用`SupportIndex.clearTraversalGates()`全局清空，而只替换/移除自己登记的`domain-loader:<chunkId>` gate；exitDomain也只注销本loader持有的gate，避免双域/其他owner门控被误清。
- A15验证：`node --import tsx --test tests/world-v4/runtime.test.ts` 40/40通过；加入独立`other-owner:closed-frontier`负对照，stream更新及域退出后仍保持阻挡；`node tools/run.mjs check` exit 0，`git diff --check` exit 0。A15仍PARTIAL，尚缺多owner真实host/域楼层联机验证和A11/A12 provider生产接线。
- A15新增事务修复：此前`atomicSwap`在注册新S provider失败时已经释放旧chunk S/V，失败回滚会留下旧`slot.mounted`引用但实际无支撑。现在先挂载staged V并尝试S切换；S注册失败时撤销新S并重建旧S lease、保留旧视觉；全部成功才释放旧V/container leases。回归用重复surface ID触发真实注册失败负例。
- A15新增验证：`node --import tsx --test tests/world-v4/runtime.test.ts` 41/41通过，明确验证失败替换后旧mounted对象、原场景root及旧地面支撑保持；`node tools/run.mjs check` exit 0，`git diff --check` exit 0。仍无真实浏览器GPU/双域资源计数证明，维持PARTIAL。
- A41本工包实现：`FrameSampler`订阅PlayCanvas官方`frameend`，分别采样tick interval、`cpuUpdateTime`、`cpuRenderTime`、GPU `gpuFrameTime`、draw call、可选primitive count与VRAM估算；删除以跨帧时间冒充CPU的调用；实现reset/teardown并恢复原GPU profiler enabled所有权。硬件识别改为显式renderer证据，已知SwiftShader/llvmpipe标software，已知GPU厂商标hardware，未暴露身份返回unknown，unknown不通过性能目标门。
- A41验证：`node --import tsx --test tests/world-v4/frame-sampler.test.ts tests/world-v4/runtime.test.ts` 43/43通过；`node tools/run.mjs check` exit 0；`git diff --check`通过。A41保持PARTIAL：GPU统计为PlayCanvas异步最新结果，不保证与CPU同帧；本机/RTX4060/手机帧率与硬件身份未实测，WebGPU身份不可见时为unknown。

## 61项状态

|ID|依赖|实际状态|任务定义（短摘）|证据/责任边界|下一步|
|---|---|---|---|---|
|A01|—|VERIFIED|核原工作树、当前Git、远端、合并祖先、证据与现有编译器；接收8a5bffd9e/ef7bdcba0，保原A/C/D|M12 §当前联合候选指针；git fetch origin v4-legacy-migration（远端=HEAD）；243d5a0c0为HEAD祖先；tracked clean；C/D当前SHA只读核对|按依赖选下一个可执行工包|
|A02|A01|PARTIAL|冻结旧世界清单：760生产reachable的历史盘点→真实当前builder/域/活动/资源账，复用39资产及消费捕获|`b-a02-reconcile.mjs`证实761 reachable modules=1 entry+760 source modules，并关联39 asset placements/12 chunk/6 domain/15 prepared activity; exceptions in current facts|逐项交叉捕获GLB source与3个registry source的实际入口、builder、domain及当前六态，不把candidate-only升级production|
|A03|A01|PARTIAL|将真实候选入口与测试入口统一；抽取唯一host生命周期，3.x正式入口保留|bootstrap已有单Application创建；本批补LIFO host-owned cleanup、两个候选pagehide和异常teardown；check及runtime36/36|真实浏览器pagehide卸载/重进、资源计数及3.x入口保留实测|
|A11|A01|PARTIAL|将D14精确支撑、C实际连续坡/邻层以已有surface/S-only接口消费；选择真实承重mesh|历史只作PARTIAL；M12/当前源码重新逐项核实后才能升状态|核现有实现和生产接线，列实测证据及缺口|
|A12|A11|PARTIAL|D50障碍真实yaw/凸形/斜壁适配；按源几何选择精确窄相位|历史只作PARTIAL；M12/当前源码重新逐项核实后才能升状态|核现有实现和生产接线，列实测证据及缺口|
|A13|A12|PARTIAL|D59 BSP实际clip/brush/contents适配至唯一S索引，分区/动态模型保持|新增`source-bsp.ts`严格halfspace/cell parser与同一SupportIndex support/body clip provider；`SupportResourceRegistry.acquireSourceBspCell()`独立S-only注册/域释放；runtime positive/negative/yaw/slope/unload回归；check/build及engine/runtime通过。当前D HEAD只读兼容95/95 provider、1520点采样；shared SupportIndex 762命中；95个S-only租约注册、域释放95，余0 lease/0 visual fetch且注销后无查询；证据`.evidence/ab-a13-bsp/current-d-s-only-leases.json`|实际59 sidecar→95 cell和brush/material/contents逐项编译覆盖；真实舱门墙/机库坡及楼板正负、moving model隔离和域卸载联机验收；等待固定稳定D receipt后再准入挂载|
|A14|A12|PARTIAL|D52动态及C交通/门状态S接口；真实yawPivot、连续扫掠、closed/open原子更新|新增movable convex BSP provider + placement-scoped S-only lease；权威闭/开及多段线性平移路径约束、碰撞与显式支撑同步更新、引用与域释放回归；runtime 48/48、check/build通过；D当前18 door records只读兼容18/18，model-5货梯9 brush四段path API兼容|补真实yawPivot/旋转扫掠与运行时状态源；覆盖D全部动态sidecar、货梯客运与C交通；经授权域接线、双访客/登乘验收及卸载实证；D候选仍`candidateOnly=true,mountAllowed=false`|
|A15|A01|PARTIAL|修DomainLoader事务、scope和gate：先准备后swap；保旧tier、S/V独立、域/层/owner|本轮修复全局clear gates及失败S注册回滚；runtime41/41含其它owner闭门和旧tier保留负例，typecheck通过|补多owner生产host/真实域及楼层验证；继续A11/A12精确支撑|
|A16|A15|PARTIAL|共享registry生产根URI和版本/digest隔离、候选审批envelope、相同chunk ID冲突/跨版本策略|现有compiler拒绝同assetId跨chunk的owner/revision/resource-hash/dependency定义冲突，规范化dependency closure并拒绝missing/cycle；安全root URI与资源哈希回归。`node --import tsx --test tests/world-v4/compile-legacy-world.test.mjs` 4/4通过（直接`node --test`缺TS loader，不作为源缺陷）|仍需多版本registry/hot-swap approval envelope、chunk ID及跨版本部署策略和真实DomainLoader/分区注册验收|
|A17|A11,A12,A13,A14,A15,A16|PARTIAL|形成稳定公共接口与自动适配校验、按源选择输出S/V/动态覆盖矩阵|新增`docs/技术文档-4.0-AB公共S接入接口.md`，记录ENH/schema v1/v2、placement scope、S-only/BSP provider与lease、动态平移路径、回收及精确校验命令|补manifest自动适配验证和逐源V/S/P/N动态覆盖矩阵；由C/D固定receipt样件在各自分支复验并以只读结果更新，未经授权不正式挂载|
|A21|A03,A15|PARTIAL|去除formal-presence固定wireDomain=town；复用旧router/codec/endpoint/session，host消费accepted|动态域/revision + registry allowlist；候选host consumed server landing；check、client15/15、server10/10|双真实访客跨域accepted/拒绝和恢复；按真实frame回到目标S域，未达ready保持gate|
|A22|A21|PARTIAL|按源/目标双工作集实现prepare→ready→commit→retire；失败、取消和断线恢复|`d663d5a15`accepted后双工作集仍在；新增`DomainTransitionWorksets.prepareTarget/cancelPreparedTarget`显式portal-foot预热和accepted landing原子替换，runtime覆盖reject/accept/target-ready；JA02回归1/1与check通过|portal-foot API尚无正典portal锚点/正式发起事件接线；须完成真实commit前S准备、拒绝/取消/断线生命周期、跨域双访客与资源计数；不可用猜测chunk center代替portal|
|A23|A21|PARTIAL|统一domain/frame/room/layer/placement实际选择和域内3D门户，解决sky网络跨度/地下范围方案|`ad82f58a1`：manifest/compiler/DomainLoader接收frame/room/layer与ENH高度，scope约束可拦截流送/S绑定；只提供基础作用域接口|缺canonical frame转换、真实3D portal/anchor与Sky跨域跨度语义；不能猜位置，继续查正典锚点和数据模型|
|A24|A22,A23|PARTIAL|活动绑定器推广原bell：M12 15端口、C25类、D189项以权威状态映射|历史只作PARTIAL；M12/当前源码重新逐项核实后才能升状态|核现有实现和生产接线，列实测证据及缺口|
|A25|A21|PARTIAL|整合输入/相机/音频/时间/天气/旧普通移动与运输/驾驶模式|历史只作PARTIAL；M12/当前源码重新逐项核实后才能升状态|核现有实现和生产接线，列实测证据及缺口|
|A26|A22,A24|TODO|原井/缆车/电梯/列车/雪翼/飞行载具权威与移动平台S接线|待启动|按依赖选下一个可执行工包|
|A27|A21,A22,A23|TODO|原域/版本/用户存档回滚兼容与候选ledger备份验证|待启动|按依赖选下一个可执行工包|
|A31|A15,A16|PARTIAL|将现有二维planner扩展domain/frame/region/3D room/layer/portal图索引；观测与滞回commit分离|`10b44f451`：ENH高度参与距离tier；受限scope硬门控；metadata编译/流送/S传播；observe→merge→commit分离并有反序/滞回测试|尚无区域/3D portal图索引、V/S/P/N与transition工作集budget、真实分层数据与运行时证据|
|A32|A31,A22|PARTIAL|V/S/P/N分离及真正current/predicted/transition双scope|新增`predictStreamFoot()`依据真实累计dt预测；stream pump busy时不重叠提交；accepted域切换重置前域速度；runtime回归+隔离JA02 1/1|planner已支持predictive foot观察后单次merge commit；仍缺明确V/S/P/N分离与不同工作集budget、正式portal预热、跨域预测、取消/释放端到端及多chunk证据|
|A33|A15|PARTIAL|ContainerRegistry共享inflight consumer独立取消、迟到结果与代际隔离|本批修clear() active-lease泄漏并实现独立consumer subscriptions/generation abort；真实PlayCanvas Asset事件+fake registry测试，runtime39/39，typecheck通过|浏览器真实双consumer域切换、实际设备资源计数与迟到结果隔离|
|A34|A33,A16|PARTIAL|物理hash/decoder/backend/deviceGeneration资源键与逻辑placement分离；按字节预算LRU及pin|compiler记录实际LOD encoded bytes；ContainerRegistry enforce idle-only byte+count LRU；46/46+check通过；39 LOD共51,909,372 bytes|物理键、decoder/backend代际隔离；GPU/CPU实存计量与真实浏览器域切换证据|
|A35|A31,A33|PARTIAL|接现有BudgetQueue/ResourceCache至真实fetch/decode/instantiate/upload/销毁|新增AssetRegistry load dispatch与visual instantiate均由BudgetQueue/host update帧调度；AbortSignal取消待派发load；`engine/runtime` 52/52 + `node tools/run.mjs check/build`；隔离J-A02 headless 1/1 (45.5s)，含真实双访客键鼠双向路径、Bell互动/authority、WS恢复与POLL访客；证据`.evidence/ab-a35-live-final-9af4de2285dd4371b68c803529852f0c/`。队列只调度load dispatch，不管理PlayCanvas内部网络/解码/上传工作|fetch/decode/upload内部阶段、GPU提交/销毁的分帧预算仍未接；多chunk压力、稳定P95和真实RTX4060/手机证据|
|A36|A35|TODO|HTTP immutable/session revision；IndexedDB可再生terrain/derived缓存，CPU/GPU两层实计|待启动|按依赖选下一个可执行工包|
|A37|A31,A32,A35|TODO|HLOD父覆盖/孩子整组ready及实际SSE/滞回、独立S；可见≠卸载|待启动|按依赖选下一个可执行工包|
|A38|A32,A35|TODO|公共policy适配地表网格、地下房室、天空岛图、未央PVS/门/梯、空间3D、球面patch|待启动|按依赖选下一个可执行工包|
|A39|A34,A35,A36,A37|TODO|设备自适应预算/帧率/加载滞回，失焦暂停及恢复|待启动|按依赖选下一个可执行工包|
|A41|A03|PARTIAL|修真实FrameSampler，rAF/CPU/GPU/加载phase/网络区分；backend真实证据与reset|`863747008`采PlayCanvas frameend tick/update/render/GPU/draw/primitive/VRAM，reset和profiler teardown；43/43+check|增加加载phase/网络RTT维度及真实浏览器数据；GPU异步、无硬件/手机证据不签FPS|
|A42|A41,A35|TODO|真实shader变体盘点、材质族、必要实际warmShaders及有预算GPU提交|待启动|按依赖选下一个可执行工包|
|A43|A16,A41|TODO|复用离线glTF去重/meshopt/GLB分片、局部静态batch/空间簇instancing，运行时真实消费|待启动|按依赖选下一个可执行工包|
|A44|A43|TODO|实际lightMap/UV2/AO/材质签名绑定，C/D烘焙结果接入；原像素风、天气、灯光、雪水|待启动|按依赖选下一个可执行工包|
|A45|A43|TODO|Meshopt真实decoder、纹理共享/外部引用、KTX2可得则比较、mips/色空间|待启动|按依赖选下一个可执行工包|
|A46|A41,A35|PARTIAL|UW-RUM本地诊断：stage/lease/queue/LOD/S/长帧、RTT/tick，固定窗口直方图|历史只作PARTIAL；M12/当前源码重新逐项核实后才能升状态|核现有实现和生产接线，列实测证据及缺口|
|A47|A46|TODO|独立同源遥测接收/白名单/限流/异步滚动NDJSON，Faro/轻量fetch对照及prom-client候选|待启动|按依赖选下一个可执行工包|
|A48|A42,A44,A45,A46|TODO|全局光照、天气、天空/星景/舷窗共享、透明/动态及原画风收敛|待启动|按依赖选下一个可执行工包|
|A51|A02,A15|PARTIAL|酒馆实际门→室内→上层/退出，镇区原地标、市场、博物馆、钟楼等按旧源补齐|历史只作PARTIAL；M12/当前源码重新逐项核实后才能升状态|核现有实现和生产接线，列实测证据及缺口|
|A52|A02,A11,A12|TODO|陨石坑与原西区、N159窄门、E-70.53栅栏双向，原terrain与障碍恢复|待启动|按依赖选下一个可执行工包|
|A53|A02,A11,A12,A22|TODO|前后山3blocked、主峰、后山接缝与星港真实支持/域受理|待启动|按依赖选下一个可执行工包|
|A54|A26,A53|TODO|原缆车上下行、车站与盘山路/铁路/雪橇|待启动|按依赖选下一个可执行工包|
|A55|A02,A11,A22,A26|TODO|旧地下mine/crystal/mine-2/warrior-city/palace实际域、原坡、井及返程|待启动|按依赖选下一个可执行工包|
|A56|A02,A24|TODO|镜湖冰雕岛、冰宫、虎石、原礼仪及返回|待启动|按依赖选下一个可执行工包|
|A57|A02,A22,A23,A26|TODO|旧天空城及唯一星台入口、原飞行与返回|待启动|按依赖选下一个可执行工包|
|A58|A13,A22,A24,A57|TODO|旧未央号原三层五舱、广播电话、原升降/远征；不替换旧核心|待启动|按依赖选下一个可执行工包|
|A59|A22,A23,A58|TODO|六个旧外星域真实登记、原落点/地貌/活动及返回|待启动|按依赖选下一个可执行工包|
|A61|A15,A16,A21,A22,A31,C-P01|WAIT_C_RECEIPT|C矿井营地最小首件：9块63资产318实例（按新修订实际），旧入口及两frontier|待启动|按依赖选下一个可执行工包|
|A62|A61,A11,A14,A23,C-P02|WAIT_C_RECEIPT|逐层矿/晶洞/暗河/勇士城/地宫：按C唯一修订selection,坡/门/轨/返程|待启动|按依赖选下一个可执行工包|
|A63|A15,A16,A21,A22,A31,D-P01|WAIT_D_RECEIPT|天空住宅/主岛首件实际接入，候选112放置；sky独立域及真实frame|待启动|按依赖选下一个可执行工包|
|A64|A63,A13,A14,A22,D-P02|WAIT_D_RECEIPT|未央远征翼首件及完整合法主环连接；BSP、三层舱室、四舰外壳与内舱|待启动|按依赖选下一个可执行工包|
|A65|A63,A64,A23,A37,D-P03|WAIT_D_RECEIPT|D全部通过的天空/未央/六新增落区分批接入；frame/wire与原六域保护|待启动|按依赖选下一个可执行工包|
|A66|A62,A65,A48|TODO|全域唯一选件/版本、材质、资源根、旧状态、编译器与回滚审合|待启动|按依赖选下一个可执行工包|
|A71|A23,A36,C-P03,D-P04|WAIT_CD_RECEIPT|接C实际选择的terrain算法与D合法纯IR坐标/flight模块，保单canonical height|待启动|按依赖选下一个可执行工包|
|A72|A64,A71|TODO|单一宿主步行↔登舰↔驾驶↔出港↔归港，真实输入owner切换|待启动|按依赖选下一个可执行工包|
|A73|A71,A72|TODO|一完整星系，星图/轨道/航线/一星实际降落→步行→起飞→返航，再三颗及六新落区|待启动|按依赖选下一个可执行工包|
|A74|A72,D-P05|WAIT_D_RECEIPT|D原创战斗纯核心接唯一Node权威，固定tick/输入校验/AI/盾/伤害/冷却/奖励幂等|待启动|按依赖选下一个可执行工包|
|A75|A74,A73|TODO|未央保卫战→开放宇宙解锁、任务恢复与失败；保持PC-only|待启动|按依赖选下一个可执行工包|
|A76|A74,A39,A46|TODO|新宇宙3D AOI/20Hz候选/预测插值、可靠事件/快照合并、背压及分级压测|待启动|按依赖选下一个可执行工包|
|A81|A51,A52,A53,A54,A55,A56,A57,A58,A59|TODO|原G2完整旧世界六态复审，五P0闭合或用户逐项批准后置|待启动|按依赖选下一个可执行工包|
|A82|A66,A75,A76|TODO|全部CD新内容及宇宙线最终玩法回归，三条线路统一候选|待启动|按依赖选下一个可执行工包|
|A83|A39,A42,A46,A48,A81|TODO|PC RTX4060及手机真机性能：冷/热首转、稳态、5轮往返，软硬件标识|待启动|按依赖选下一个可执行工包|
|A84|A82,A83|TODO|64总在线、真实/模拟分层压测及稳定性、device lost/断网/回滚、遥测开销|待启动|按依赖选下一个可执行工包|
|A85|A81,A82,A83,A84|TODO|冻结唯一release candidate、全量check/build/回归/资源hash、原入口及回滚包|待启动|按依赖选下一个可执行工包|
|A86|A85,USER_APPROVAL|HOLD_RELEASE|总控批准后按正式部署文档串行审合integration→release→线上，验证旧存档/实际入口/回退|待启动|按依赖选下一个可执行工包|

更新规则：只在提交/push后回填HEAD与证据；PARTIAL不得升VERIFIED，候选权限、跨域accepted、硬件FPS需各自对应实证。
