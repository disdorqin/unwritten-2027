# C-A 接任滚动施工状态 — 2026-12-08

## 12-09 C 陨石坑最终接线、真实硬件及公共回归
- Q1 最新固定源 `edbf42252` 五增量已收件，C `01bcee477` 编译纠正原50区块150 GLB的ENH轴、缺失共享摘要及原不完整S：233258原地表三角、1882层面+1821阻挡（1708原朝向多边形），200项精确V/S资源，S 2524982B；52文件确定性重放通过。2490采样零缺失、最大0.0322mm。D `b8a7bf656` 已合入，`144a567c8` 另有预热和短按空格修复；尚不替D签正式陨石坑入口。
- 公共精确三角查询自适应网格与长面粗索引，直接点桶保留原高度、法向、边缘/重叠/等高顺序，真实20357三角2000次查询57.28×（同轮并行回归），不把微基准当全游戏FPS。公共156/156通过，含实际94块16选件、山体双域和原政策、物理、移动节奏、缓存和流送；新增完整坑底原步道同一LocalWalkSim往返1651.65m/13312步/零阻，专项复跑与锁版tsc PASS。Q1世界scope 5/5，森林坡度证据因CRLF失败后恢复同一Git blob LF，1/1 PASS；不改变坡度门。
- RTX4060 Laptop 1080p隔离实际PC WebGL2，50块（12近LOD0）60s 14376帧、239.5984FPS、P95 4.4ms/P99 4.6ms、448.53m两次西入口原步道往返零阻、HTTP114零缺、退出0；详 `assets-source/world-v4/legacy/crater-C-R1-rtx-receipt.json`。首测直线E-43.5/N159触原铁路阻挡，改用原公共绕行路线非关碰撞；独立120s实际GPU螺旋调用异常无回执，不代签。当前仍须D真实Host合法E0双向域交接、灯/活动/旧铁路唯一owner、Q2正式整图冷/热与真实手机/多人终验。严禁用隔离239.6FPS或微基准声称整游戏100倍或发布通过。

## 12-09 补令收件：唯一 v4-slice、Q1 四区装饰及统一选件
- 按主干 `a75f6425e` 补令执行；C `b8072cef8` 缓存未满快路径、队列旧任务取消修复，115/115公共测试（10,000次缓存填充321.45×微基准）；`df70c4a99` 统一编译器可选精确V/S pin校验、真实根目录检查、拒绝unresolved S/未消费pin，7/7编译器测试。
- Q1 固定源 `0105987ac`、`9a57f1fd1`、`f49990a58` 已依序收件为 C `11f607c3d`、`4651feb3e`、`58753ea57`。22个地下/D13显式scope（不自动开放权限）；Q1 13/13资源/路线/闭包/旧源一致性测试通过。近远景1079个唯一装饰区块、32876/15903实例，39个原型LOD GLB。C保留Q1原pin，运行层将Q1 THREE scale XYZ转ENH XZY；`loadQ1RearArt()` 核验8个envelope及registry，`await loader.indexVerifiedVisualAlternatives(selection,signal)` 验证空S后以唯一slot绑定近远景、共享原子LOD替换及预算，不进物理分区、不建gate、不得用于stageWorkset。D应在后山预取作用域显式调用，取消信号随宿主退出；不得把全部区块eager挂载，不得重复原始地表或额外Host。实际原pin/loader测试采用真实PC Entity但fake container，无新GPU实测；108/108公共回归、tsc、diff check通过。
- R30原坑体26/26（77110三角，21420路线及17191灯具采样）；工坊/旧物理灯/陨石坑专项22/22。原广义测试中两灯断言因根Three r180/实际r183的instanceof失配已修测试导入；另两旧断言仍不宣称通过：西入口顶层装饰比正典地表高约1.4cm、实际ground ray与采样一致；旧统一铁路净空2.6m与已批准低谷局部修桥上限不一致，原46处坡度违规和旧支线未通车仍保留，不改权限或放宽门。
- D 已在 `55918d882` 正式候选入口消费上一轮手机适配；不重复合Q2，不改D服务端。Q1完整R30坑体首件尚未收到（最新检查`f49990a58`），旧两GLB不作完整场景。Q1色板预览尚未烘入正典PlayCanvas地表，真实画面/全域性能、D新域唯一Host通行/HTTP与Q2真实配对GPU测试均仍待闭环。C分支无生产发布操作。

## 12-09 Q2 手机接线与真实渲染节奏审计
- Q2 固定 `9e720e11c` 已无损收件为 C `8695c2a97`。四模块21/21测试；公共 `mobile-quality.ts` + `RenderPipeline.installMobileQuality` 消费实际设备事实与Q2决策，比例先降、再降30；不假定未配对GPU时间为余量。真实postrender与更新tick独立，帧率/长帧新增 `PerfSummary.displayCadence`，禁止用跳过渲染的60/120次update冒称画面帧率。预热批次按移动upload预算收紧，单个不可分割资源仍允许推进且报告超额。保留物理、联机、输入、覆盖和显式渲染优先级。
- D 接线：import {currentMobileFacts} from './rendering/mobile-quality'; 在普通入口且触屏设备、非prepare条件，已有 host.app.on('update', onUpdate) 之后、app.start() 之前调用 render.installMobileQuality(sampler,{facts:currentMobileFacts(host.device),active:()=>!disposed&&!document.hidden&&!coverActive&&!deviceWasLost&&!recoveringAuthority&&worldGroundReady&&!pendingTransferDomain&&!state.domainWorksets.pending}); Pipeline.destroy 自动释放。使用现有D手机门控，禁止高档手机误开PC-only宇宙。pairedWorkMs 仅真实frame-paired证明才供入；目前不传，30→60不可宣称已实证自动恢复。缓存/阴影/粒子/纹理/LOD预算仍须具体资源适配与实游核验，未做真机性能承诺。
- 129/129 公共/手机/预热/采样/运行时 tests PASS，锁版 tsc/diff check PASS。120Hz模拟tick保持120次原更新、约60次实际渲染；真实设备fps未测。流送微基准本轮922.7×，真实镇36,341 S报告675.3×，非全游戏GPU。
- Q2 `375154181` 报告陨石坑入口缺失：本地候选工具实际将 /vertical-slice/ 映射到资产源目录，不能以public/models搜索不到推断全部文件404；但冻结 meteor-crater chunk 仅worklight与旧interior-dressing两件，后者旧源码明确R30已关闭视觉重复陈设，S仍unresolved。不能用两件旧V充当完整坑体。Q1需交R30真地形/壁/工坊/铁路/原S的完整闭包及普通入口资源选件，D接唯一宿主；旧3.x路径不能代签。Q2网络/发布QA由D消费，C不动服务端/部署。Q2合成异步管线证据非StandardMaterial真实场景，不对锁版引擎做未验证monkeypatch。
- Q1仍仅原型`c25e08b0c`，四区放置闭包未到。D `10c15523a` 已合C上一包；不重复合历史。联合发布仍HOLD。

## 12-09 公共流送待加载热路径交付
- 基线 C `67c6f184f`，D 最新 `672c50c20` 已消费原子选件接口。Q1 `c25e08b0c` 为后山原型（30 GLB），尚无四区placement闭包；Q2 `cd984bba8` 无新增收件。
- 公共 `ChunkStreamPlanner` 按owner索引，并增加单chunk观察接口；`DomainLoader` 跟踪真正pending的mount，异步流送等待期间只检查待加载对象，而非每帧重新观察全域。保留原scope、hysteresis、prediction、workset保护和inactive取消优先级；迟到/替换控制器不能清除当前pending。D 无须修改调用方式。
- `runtime/mounted-mountain-route/covered-prewarm/traversal-gate-hotpath/engine` 111/111 PASS，锁版tsc及diff check PASS。1000同域chunk、1000次单目标决策微基准：全域观察316.2259ms→0.4434ms，713.18×；合成规模测试，不是全游戏GPU/FPS实测。实际镇36,341 S报告对照1654.4515→2.1914ms（754.97×）。
- 交D固定新增SHA时仅消费本包差分；不改Host/Node/地图坐标或发布。铁路住宅完整实游、Q1四区放置/Q2新增手机与陨石坑适配器、全新世界合法通行与真实硬件联验仍HOLD。

## 最终轮交付截点（12-08 13:48，以下新状态覆盖后文历史截点）
- C `a2a356f4d`：16种显式开口组合真实分区；四开94块/219房室/188门户，10新增实际连接廊区域，8未解析权限边界保留；run-13fd82aa5f6b443cb21cfc9bce883f7a PASS。
- C `10ad30746`、`8fae29bd9`：真实workset句柄生命周期，原伴随V/S在退出、取消、设备代际变更同步退休；同ID错误闭合revision、外部support/app/containers上下文及复制源对象均在reserve/I/O前拒绝。run-d135c89f13dc4fc7a959a6d6efd8f107 PASS；四处同时真实挂载2665帧/332.382369m/3348支撑采样、五次重进、零阻挡/零残留。非正式权限。
- C `14177c238`：修PC当前帧draw/无render tick CPU统计，实际RTX 4060 Laptop 1080p九区块首件（12 Meshopt HLOD+实例簇）60s 60.0069FPS、449.1m、P95 17.1ms、三新设备固定转向/五次重进PASS；`c6-pre/c-rtx4060-soak-receipt.json`。驱动缓存未清，GPU profiler值未配对，不声称完整冷启动或OS VRAM。
- C `435a74b2e`：同一RTX 4060 D3D11 WebGL2无MSAA，全94真实解码出画3584V/9166S/94帧；五域分别全量挂载及各60s真实闭环，累计18011帧/2245.3796m/零blocked、零退出资源；平均60.017–60.039FPS，P95 17.1–17.4ms，max59ms。真实原侧伴随源只覆盖四处已审接缝；非全旧域。run及完整指标见`c6-pre/c-rtx4060-full-domain-receipt.json`，含初次MSAA像素回读失败、两次合并工具返回中断和独立复验。不把60Hz均值外推为未限帧能力。全域刻意eager加载0.5–17.4s，非首屏优化结论。
- D 已推送 `b0a799638`（合入10ad30746）：实际唯一候选WebGPU Host+原Node WS、原town rev0；同账3镇块+四选定owner 175放置/17 colliders/474 blockers/4原伴随源，2665帧/332.382369m/3348支撑点零阻，57,128,952V/4,489,102S/11租约，释放后精确恢复镇49,432,840V/4,186,180S/3租约；D run-8795116c0eb94b948b4d5716a21112c7 PASS，0页面/HTTP错误。D `7a100b326` 原真实Node WS首井25s→自然落床→返程25s闭环，143实际受理脚位/350步行帧，初始checkpoint及快进时钟是夹具。不得冒充实际4.0浏览器玩家全线准入。
- 最终公共回归 runtime/schema/engine/frame-sampler/joined partition/selection/rotated seam/五原政策测试122/122 PASS，锁版tsc通过。未修改D、Q1/Q2或发布分支；保留未跟踪资产。

**验收判定：C候选V/S、分区、公共资源生命周期、全域PC硬件隔离性能证据可收件；联合发布门 HOLD。** 余项不能由候选测试代签：D合法入口/原全域唯一owner替换及双访客正式Host流程（含完整旧玩法）、D北岭旧middle-station传递摘要差异及全域旧源预算、16 D资源语义HOLD/依赖新权威、真实手机物理设备与性能、真实跨端网络和生产Host长时回归。ADB不在PATH，本轮无手机实测，软件/桌面仿真不替代。原封门和旧资产固定SHA保留；新证据不修改mountAllowed，不自行发布。

具体交付：`c6-pre/c-rtx4060-full-domain-receipt.json`、`c6-pre/c-rtx4060-soak-receipt.json`、`c6-pre/c-joined-partition-receipt.json`、`c6-pre/c-joined-companion-lifecycle-receipt.json`、`tests/world-v4/underground/rtx-full-domain.browser.ts`。D `5f3b6ed5f` 已正常合入本线 `435a74b2e`（含此前全部本轮代码和实测）；最终状态文档仅作收件记录。后文历史状态保留供追溯。

本线 v4-underground / .worktrees/window-c。接任源 316cf5bae（含 AB 3a6d7fb70），正常合并 f884761e；保全未跟踪资产，不重新安装。以下均指已验证范围，非收工宣告。

| 工包 | 状态与已落盘提交 | 剩余真实施工 |
|---|---|---|
| C-A01 | 7ec378658 修正旋转踏面接触与域作用域；D 两栋六门原资产完整往返。841e08633 精确三角面所有权、工作集空间作用域，81/81公共回归 | 新增独立S租约并发合并、逐消费者取消、跨域退出阻止迟到提交、冲突回滚仅撤本租约；84/84回归，tsc通过。四营地门真实开闭V/S公共接口完成：原叶364角度/100闭+100开射线；prepareDynamicBlocker + owner-ref原子S/V、revision拒绝/代际状态保留；真实run-63fb24ca8c5d44398dfced97725bdf30 8闭拒/8开通过/4完整回路（宿舍911帧/其余144）零阻、105V/338S不变、退出0，89公共tests/tsc PASS。见C-A01-camp-dynamic-blocker.md。全选件25门统一独立pin完成：21 C05 城门实际36块640V/3514S、42闭拒/42开过/21全路线9927帧零阻挡，原闭门/二次关闭/代际恢复像素完全同，退出0；run-efec1f8a928f43719872063c3532f478 PASS，营地复跑run-4f0e962bfa28466d8646a1f98e19eff8 PASS，tsc PASS，见C-A01-full-dynamic-blockers.md。D 正式Host实际权威绑定、占用/动画扫掠、跨域入口/返程与作用域联验；已验证原几何不改 |
| C-A02 | 8c9b8df5d 真正DomainLoader工作集；c70d1e779 原Cosmos运行时适配器，真实Chrome补跑PASS | Cosmos真实IndexedDB派生缓存已接入（同AB 8MiB store，按Worker SHA/行星/region/res分键，坏数据再生成；真实Chrome 5块841490B/1MiB测试预算、重进相同meshHash零Worker、损坏重建、退出零V/S；run-d8366e63b72a4c768092ce974a6c21fd清理成功）；修复LRU并发touch复活旧行。UW-WP 已接入94块195真实旋转房室及121物理portal、67未解析保留阻塞；双域坐标隔离/3D优先级/提交门禁撤销，83/83与真实Chrome全量PASS。见C-A02-UW-WP-runtime.md。D adb5aa41d / 73a194999 已接收v1并验证两闭合选件。v2保留两份v1原hash；按冻结source.placements/replacedVariants精确恢复30条（151/188，37未解析），首件19条；14条跨块预取提示逐一验证，195房室不变；run-1448740a9a8945fe85ec6a800bc226c5真实Chrome PASS、scratch已回收。D可择新pin而无需替换已接收v1。V/S/P encoded workset预算实际准入完成（opt-in）：同物理资源去重、staging+旧tier共计、预测独立cap、保护源、回滚释放；run-54fc8a3cfe4948a49423db4d2944134f真实矿井175实例607 S、V1228300/S70723限额拒绝目标不损源，全部归零；81+2 tests/tsc PASS。见C-A02-workset-budget.md。真实WebGL2 device loss/restore修复：PC URL解码对象所有权隔离、晚回调清理、恢复epoch与退出防复活；run-ce46d61311354e76aa43ab590878ee35真实mine-m1恢复175V/607S/23容器/286draw完全同、57600像素精确，全部释放0；全量run-4a359d2b4be34100b399059178c4bc69 3浏览器测试+87公共/分区/预算tests PASS。见C-A02-device-recovery.md。实际解码后V资源预算完成首件：ContainerRegistry真实VB/IB/Texture对象去重、独立GPU估算/CPU backing上限、idle LRU、拒绝保源；run-6052b1ae42f442bfa134d45f0b2a0589矿井23容器175V/607S，编码1228300B、108纹理150994800B、GPU估算152022048B/CPU backing2156644B，5次往返30拒绝、真实画面同、设备对象0残留，详C-A02-decoded-resource-budget.md。跨容器精确PNG共享首件已完成：23容器矿井108→15纹理/93共享、GPU估算152022048→21998748B（-85.53%）、原175V/607S与像素保持；跨块退出/实际WebGL丢失恢复/坏hash/消费者取消均通过，run-41f8bcdd53434c99910b7b8f062db6fa，见C-A02-verified-texture-sharing.md。全94闭合区块实际WebGL纹理共享及实例化联合批次验收完成：五域94/94实际可见帧、3533V/9017S、3152共享、4420哈希核验、6块/批GPU容器估算峰值30898140B/21纹理、每批设备对象/引用归零；run-becb31be24054bfc91ea5878750d49cd，见C-A02-full-texture-runtime.md。UW-WP v3恢复33/37源门户：27新增、6旧别名归并、14开放S预取区（原195房室保留）、178实际portal；126 S采样/4真实跨块往返204帧零阻挡、9城门闭/4营地原姿态开不改、全94实际WebGL复核run-3cc685916ef6458298f0b7ae7c45aabd通过，详C-A02-UW-WP-v3.md。剩4权限/物理边界（返程笼、两donor门、地宫封门）、营地门公共V/S状态适配已完成、待D正式权威绑定；预解码峰值、真实全CPU/GPU总预算/独立S与N调度、D Host恢复门禁/真实WebGPU与硬件、chart/annulus/POI接线；C17实际WebGL2跨面Worker混合LOD已通过，3→6→9→6 V/S、216样本0.121mm、82944覆盖像素零差、32实际GPU缓冲退休、暂停队列/迟到缓存/提交取消全部回收；run-3a4c0eb2c9e544b1b05dcb1771db7633，详C17-actual-gpu-runtime.md |
| C-A03 | 原AB渲染消费路径继承；Q2最新已知 a31ba12ac / a43185d7b | Q2实际实例化消费完成候选准入：94块109组672实例、优化子集1862→440提交单元、119168B矩阵buffer释放0；SwiftShader真实WebGL2 mine-m1三视角像素全同，绘制312→286/283→257/339→313，607 S不变。见C-A03-Q2-runtime-instancing.md；显式enableStaticInstancing默认false。HLOD实际首件haul-west：源13组身份复核通过，首件31成员/66→12 primitive/6940 tris，实际WorldError 0.000000939852m；DomainLoader prepareHlodGroup + Q2 SSE/near fallback，独立S不变；run-e106896e410e423f90c72c4f2db662f8真实WebGL三视角312→276/283→229/339→289，色差>8像素0、恢复原图逐像素同、拒绝/取消/退出清理通过。见C-A03-HLOD-first.md。P01 HLOD 13组/39视角实测，12组通过、返程连廊1组像素HOLD；9块同时12 parent/6原路线视角1919→807 draw（2视角小回升）、最大大色差0.08333%、1027 S不变、额外10468776B编码资源、退出归零。见C-A03-HLOD-P01-set.md，run-03c96a7121e341aa9978bc5c4c053624。同12组Meshopt实际消费通过：566 bufferViews逐字节一致，父GLB10468776→4011980B（-61.68%），实际6视角345600像素精确/绘制同，未配置解码器真实拒绝不损原V/S，释放归零；run-e0b6873ad14e4252a8a4fa450ebf1b78，独立压缩pin及原始fallback见C-A03-HLOD-meshopt.md。静态连廊lightmap实际消费首件：精确11源实例/2灯/168 UV2顶点、512²线性RGB8还原RGBA16F 2MiB，Q2准入、原PC lightMap材质、静态光照显式scope，V/S不变；run-bc4107cea987410087ebeb3b7ef161ad真实WebGL原生采样改变34490像素、直接/环境光变化0、恢复57600像素同、预算/取消/退出0。见C-A03-lightmap-runtime.md。HLOD/实例化联合所有权已完成：实际成员冲突拒绝、非相交同块共存、预选优先策略；9块6视角实例化优先5簇20成员+7HLOD/5拒绝、1919→1126 draw/额外2351036B，HLOD优先12组1919→807/4011980B，两策略像素门通过，1027S不变/退出0；run-d4f7cc01bb8a4476b8e6fb081254ca8b，见C-A03-hybrid-visual-runtime.md。剩全地下HLOD适用范围、其余光照动态环境审查、RUM及真实GPU/手机；非均匀法线由Q2处理 |
| C-A04 | 全闭合94区块及286条原建模路线通过；原首井/返程V/S、四处旧源接缝独立真实实走，4dd5418b1、77e7dad5f；98b466395统一选择16组合及四处同时挂载，3348采样零阻；四开全94批次真实出画3584V/9166S，run-699904d52c17492188cae06f131a7192通过；D d7171aa03已验闭合唯一Host | 四开专用分区、D正式旧域唯一owner及权限绑定/入口返程、动态活动及完整多人验收；不把隔离组件测试作正式授权 |
| C-A05 | 已交付本线原资源组件/公共接口、四开全量浏览器证据；尚未达到联合终验门槛 | D正式Host联验、真实硬件PC/手机性能、全部旧玩法及多人权威/回滚验收；SwiftShader不代替硬件认证 |

最新Chrome受管证据 run-974bcf169c81405e8182065e336b39d4：94块、3533实例、9017碰撞体，首件9块322实例1027碰撞体，两路线5108帧、584.2308m零阻挡；退出V/S与容器引用归零。Cosmos 1→4→1→0，S最大偏差0.0599mm，P95队列1ms/超预算0。临时scratch已正常删除。没有GPU实测声明。

### C-A02 工作集事务取消/退域闭环（本轮）
修复公共 DomainLoader：准备期间及 ready 后取消立即释放本工作集新增 V/S，保留原有源资源；主动 unmount/exitDomain 自动撤销整组准备锁，旧句柄不会干扰重新进入的租约；冻结公开 chunkIds；受保护工作集从 P 预算提升为当前工作集。新增三项回归全部通过，包含迟到加载回滚和源/目标引用平衡；公共 runtime/walk/独立 S/预算/真实地下分区合计 107/107 PASS，直接 node node_modules/typescript/bin/tsc --noEmit PASS，git diff --check PASS。npm run typecheck 在当前 bash 的 Windows npm shim 报 node 命令找不到，改为同一锁版编译器直接执行，未安装依赖。未改 D 事务/Host 或服务器；本次为公共接口回归，非真实浏览器联机新验收。D 无需依赖旧句柄 release 才能重新准备；仍须在权威提交后调用 commit，并按原约定 release。

### C-A02 独立 S 资源缓存故障回收（本轮）
修复 S-only Registry 在失败 fetch / 最后一消费者取消后遗留 LRU stamp 的无限增长风险，限制参数必须为非负安全整数，新增源/引用/在飞/租约/BSP 独立计数接口。64 个不同失败 URI 后解析缓存、引用、在飞及 LRU 元数据全部归零；8 个成功源在 2 项 idle cap 下只保留 2 个解析项和 2 个 stamp；与 D 固定真实 BSP cell/动态门 provider 回归合计 6/6 PASS、直接锁版 tsc PASS、git diff --check PASS。此处是资源身份计数，不是进程堆字节或显卡实测。

### C-A02 固定 GLB 完整性闭环（续轮）
全闭合选件真实 GLB 审计：899 个不同 V GLB（169 无纹理、730 含外部 PNG）、2940 个外部 PNG 引用均有固定 pin，无外部 buffer。公共 verified-texture-pool/ContainerRegistry 原本在无可共享纹理时可能丢弃已核验 GLB，再走普通网络加载；缺失外部图像 pin 时亦可能降级。现固定 GLB 一律把已哈希核验字节交给实际 PC decoder，嵌入数据随 GLB 哈希覆盖，外部 buffer 或未知图像依赖明确拒绝；共享只在已验证适用材质路径生效，未固定旧资源保留原路径。真实 WebGL2 run-8770c133439e4f259f2cfd8407ea1f08 PASS（缺 pin 拒绝、无纹理真实 gate 解码、原像素精确、错误哈希、设备恢复、共享取消、实际 buffer/texture 归零）；全94 run-943eb494c26a4ec39a70d42eff4805b1 PASS（3533V/9017S、94可见帧、4420哈希核验、3152共享、峰值30898140B容器GPU估算、退出0）；两 run scratch_removed=true；直接锁版 tsc、diff check PASS。SwiftShader，非 RTX/mobile 性能认证；外部非 PNG 与外部 buffer 仍需独立适配后准入。

### C-A03 HLOD/Meshopt/UV2 资源真实解码完整性（续轮）
HLOD、Meshopt 及 UV2 替代资源原先先核验 GLB/PNG 再让 PC 重新下载；现在统一通过 ContainerRegistry 的单次加载局部固定闭包，直接消费核验后的原始字节及 blob 图像，不改全局纹理池，依赖 pin 进入物理缓存键，拒绝缺失/未知/冗余外部依赖。真实 WebGL2 run-8a6bfe5c60874bebb13ad51ec2fd83f7：Meshopt 原始/压缩 12组6视角逐像素一致，10,468,776→4,011,980B（仅 GLB）；缺 PNG pin、错误 PNG SHA、未配置 Meshopt decoder 三项真实拒绝，原322V/1027S及预算不变。UV2 静态照明实际采样、预算/取消、原像素恢复通过。HLOD 与实例化混合 7/12 组两策略和 6视角均通过，1920附近的原绘制总量（准确1919）→1126/807，退出0；3/3浏览器测试、tsc、diff check PASS，scratch_removed=true。仍非硬件GPU性能终验；外部图片字节尚未纳入现有 GLB/S 编码驻留预算。

### C-A02/C-A03 外部纹理工作集编码准入（续轮）
不改既有 registry/envelope SHA，新增独立可选 pin：P01 `/models/world-v4/underground/runtime/c-p01-closed.visual-dependencies.json` SHA `0de8582bac6916e5f8d48017c63cf03fcd44fc352289d75c7097ca658e334cc8`（76 GLB/24 PNG）；全94 `/models/world-v4/underground/runtime/c-full-closed-r2.visual-dependencies.json` SHA `6536e32784e7a709bcef0a043ade6064c88bdb477bf22b323831bf5b76d07a91`（899 GLB/32 PNG）。按 URI 字节序和 PNG 位掩码绑定原 envelope 的 registry SHA，逐 GLB/PNG 离线真实哈希及依赖集合复核 2/2 PASS。D 在已有 loadCandidateRegistry 后 await loadCandidateVisualDependencies(pin,envelope)，传给 DomainLoaderDeps.visualDependencies，配置 worksetBudget；不改变旧资源、主机或权限。预算 V 同时计 GLB 和共享 PNG，HLOD/UV2 也按 URI+SHA 与原组去重，实际 decoder 按局部闭包再次核验；全局纹理池对同 pin 仍共享，不匹配则独立核验。旧未配置调用保留原 GLB/S 计数；不是进程内存、解码峰值或硬件带宽。
真实 WebGL2 run-4da6e916855347fa89657b98994cd84d：矿井首件 GLB 1,218,392B + 外部 PNG 4,670,602B = 5,888,994B；GLB-only 限额在任何资源 fetch/decode 前拒绝，V/S与预留为0。8MiB V 上限下分批6区块，全94/3533V/9017S、94可见帧，精确 encoded peak 7,971,185B、PNG peak 6,523,978B、各批退出0；pool 3152共享/4420核验不变。P01 HLOD/instance 真实联合预算 run-54505043c7814244a8980990c2b3f559 PASS，原共享 PNG 不重复计费，附加父 GLB 2,351,036/4,011,980B，六视角像素门、原图恢复、S不变、退出0。两次scratch已回收、4/4离线/预算测试、锁版tsc PASS。仍待D实际Host采用可选新pin，真GPU/mobile与剩余C-A04/05。

### C-A03 全地下已有 R2/R3 HLOD 资产实际消费（续轮）
复用 scale-r2/optimization/catalog.json 的131组，不重做建模。冻结全94选件当前精确匹配100组/32区块/862成员，31组对应已替换旧pack，排除而不强行匹配。新增 underground-verify-scale-runtime-hlod.py，逐成员匹配原源URI/SHA/位置/四元数/尺度/静态所有权/原烘焙fingerprint，重验真实父GLB与全部外部图片，双向KD-tree顶点误差最大2.6763µm，离线源primitive 1753→330，非实测帧率。独立review pin SHA `7f6c0f8d7d88377743c7ccf0396ff4f2cff69fff487967f2e2f3f9892fb40eb4`。
真实WebGL2 SwiftShader 两批run-1c67c0f2029848d9b6b3139e39a8acc4、run-a9716394024d4486bd285ca9db1266c9，40+60组单组逐3视角，16+16区块合并逐3视角全部通过；单组累积draw 31139→28035，组合96视角10411→7365（-29.26%），最大大色差像素占比0.0217014%，最大平均通道差0.007542，100组与32组合原画面回退逐像素精确。每块原S/V、纹理共享、精确编码预算和退出实际GPU对象不变/归零，两scratch已回收。保存两批原测量receipt，--select 校验完整身份、实际双重门槛后输出 `/models/world-v4/underground/runtime/c-full-closed-r2.scale-hlod-verified.json` SHA `67a76596c0fcfaf356c913848885c330881338d6af3308b138dd5d013b6abb96`；100组通过，31旧pack未接入。D可按原loadCandidateHlod接口加载全选件新pin，preferStaticReplacementMembers避让实例簇，原S及权限不变；不改P01已验选件及Q2策略。仍需D实际Host启用策略、其余62块适用性、跨块实际路线及真实硬件性能验证。

### C-A03 原始 HLOD 库余量接入（续轮）
53组原库：20个旧pack不在冻结全94，13组P01已独立审查（包括1个HOLD，不绕过），剩余20组7区块逐源精确匹配，支持原城市localOffset并逐位置/旋转/尺度验真，最大2.1272µm；原100组scale review SHA不变。实际WebGL2 run-5338f5436b744e22af755f49a6559269，20组单测18通过，6区块组合5通过；最终15组/5区块/123成员、primitive482→101，组合15视角1640→626 draws，最大明显色差0.00814%、平均通道差0.00627，原画面逐像素回退、V/S与GPU对象及预算释放通过。HOLD: dwarf-column-hall/chasm-bridge 无收益、palace-guard-link/passage 像素差、cave-falls三个单组虽通过但组合不通过，保留原始V。与前100组成员重叠0。独立 `/models/world-v4/underground/runtime/c-full-closed-r2.legacy-hlod-verified.json` SHA `3caddbd6832a99c93c203e509529646ab0a656d9cb502d94805bfcbb50b22ed9`，可与scale-verified同时按实际块启用；P01不重复消费。未改原冻选、碰撞、权限及Host。保存原测量凭据、scratch_removed=true、tsc/diff check PASS。真实硬件及跨块路线仍未认证。

### C-A04 四处开口替代区块真实运行时（隔离准备）
新增 underground-compile-aperture-review.mjs，以已冻结four-open-review-only重建并核旧/新owner、全选件原始digest/资源digest、非替代90块完全相同、原源许可和每个V/S/PNG原始字节SHA。四个唯一隔离owner envelope与registry位于runtime/c-aperture-{mine,river,city,palace}-review.*；旧closed-r2原字节不变。新 loadCandidateApertureReview(pin,base) 只接受明确固定hash+闭合baseline同一owner，校验旧owner身份、源selectors/fragment契约、单owner闭包、全GLB/PNG pin；正常loadCandidateRegistry仍拒绝openApertures=true。不能原地叠加owner，必须另行验证原墙V/S及合法入口，不自行授权。
四个独立envelope SHA：mine `edebe77aa8e1d0932ff2bd5fa9b7311d5d6c9141559a08a7dd246b081c0ecbb4`；river `fc13187fdad490dea1ca86260e6d9eed7b44e6287ad7a23035ae2c3898731eca`；city `ec81d971823e351c85f37d0b9a059a5defb257e5b158c991c99f083e166dd253`；palace `02465502af6b03ef7df1f36bae04729e49641341dd7cd37b3093f7d149ce8332`。实际WebGL2 run-20cfa087e2884751bb05b34f423780e9 PASS：4/4闭→隔离替代→原闭像素精确复原；正常scope拒绝、错base拒绝、同owner叠加拒绝、无旧源脚位拒绝，各4/4；124→175真实V、342→491真实S，55,884控制器更新、309.73188m候选侧往返、零blocked、零高度误差、真实资源/预算/GPU对象退出0。未插入之前离线回放的假设old floor witnesses，原旧墙没有实际挂载，四处入口保持关闭，源V/S选择原子接驳及D唯一Host权威仍待完成。保存 c-aperture-runtime-review-receipt.json，scratch_removed=true，tsc/diff check PASS。

### C-A04 全94块原始 authored 路线真实运行时全量复验
冻结 registry-candidate.json 的全部286条原建模路线，不抽样、不删失败。按实际五域完整挂载（非生产同时全图常驻），共享纹理+精确V/S编码预算+partition v3+Q2静态实例簇。原源3533V/9017S、94/94路线视角真实WebGL2出画、286/286完整LocalWalkSim路线、122447控制器帧、12483.52755m、504高差路段、零blocked；25个真实动态门逐闭/开端点双向拒绝/允许，50+50次，逐恢复原源状态，V/S/纹理/预算/实例buffer/GPU对象退出0。各域：晶2/2 679帧；矿75/75 25050帧；暗河68/68 27069帧；勇士城73/73 41020帧；地宫68/68 28629帧。受管run-9c26252fe25a4a2f9794783554b25d39、run-db711df4b1b44ba7909bacab73944d43、run-67a5d30b761c40b184f0979bea4fa173、run-92063fb420fe478188465185fe6edef9、run-fe70351a4bd54b1f8ee639bf44b6a534 PASS scratch均清。保存五域逐路记录及c-full-runtime-routes-summary.json（固定原registry/source/测试源/凭据SHA），测试现强制全286 PASS。隔离真实WebGL2/SwiftShader、测试门端点非正式权威；不代替旧入口/跨域/返程/实际玩家输入或硬件验收。

### C-A04 / A71 D X02 栈道独立C验收（隔离组件）
不改D原资源：variant SHA `0ff595a5bf6414420e51517d818d366cf0b412c79e9725063aa15c2cd991e223`；V SHA `9f9818f63741bce1ee7f56acef7188b090553344652869130c0b53cb5f92863e`；S SHA `3236204e1703edcf64ba7339178cb4c1127bf140a5788992445e9cc3e213f858`；design SHA `f0868cc474aeeb56e9b82ca9a9cd0c553185e12e2f97171312cafce25344607f`。以D原compiler chunk重新通过当前公共编译器、实际DomainLoader和LocalWalkSim；扩展固定glTF JSON原字节核验后交PC decoder，嵌入buffer允许、未知外部buffer拒绝，PNG规则不降级。实际WebGL2 run-1af1af0b10a14219865a6cf59f7cb508 2/2 PASS（含GLB纹理池恢复回归），1596真实V三角面、127 blockers、6 analytic surfaces；9305个五点V/S高度样本最大误差0.0004221mm；栈道内侧186m单程/371.619m往返2976帧，零阻挡、最大步高0.077411m，3/3实际画面；错hash及跨域S拒绝，退出V/S/预算/GPU归零，scratch_removed=true，tsc PASS。D原候选variant仍mountAllowed=false/defaultSelection=null/需总控，未验证栈道至旧地形两端、完整210.96m线路或Host授权，不扩大结论。C组件审查PASS，D可依据此记录继续接驳。

### C-A01 / A11-A17 D固定BSP资源全59项逐源复验
新增 d-fixed-bsp-coverage.test.ts、c-d-fixed-bsp-coverage.json；核D冻结registry SHA `e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16`、5共享BSP源及59资产原V/S SHA、原放置和一次外层变换、40静态资产cell选择/brushIdDigest精确匹配。当前SupportResourceRegistry逐资产376租约，静态1080对照（独立垂直线/半空间求交oracle，206正样本，874无顶面；每点错域拒绝），16动态门逐17位置共272次精确阻挡、旧位置清空、回闭、非法运动拒绝、不得给门顶walkable S。56项provider通过；model5/6/7三部电梯保留HOLD-motion-contract，未伪造运动闭环或乘客support。所有已挂载资源退域/关闭缓存归零。d-fixed-bsp-coverage与原d-fixed-provider合计3/3 PASS，锁版tsc PASS。此为独立S接口/身份与采样验收，非实际Host V/S全覆盖或生产权威。其余14精确/50障碍/52动态仍需审查，不把59项计作175全完。

### C-A01 / A11-A17 D固定障碍源50项与双面精确三角网格碰撞能力
公共SupportIndex新增begin/createTriangleObstacleProvider：分批准备三角索引、水平体高区间裁剪、真实投影多边形圆接触、双面，AABB仅broadphase；v2 sidecar显式obstacles字段、原一次姿态变换、S租约统一注册/清理，绝不发walkable S。保留原洞口与体高间隔，非闭合实体内点包含/连续扫掠保证。独立Trimesh解码50原V、逐源/解码指纹SHA匹配，学院81976原墙三角（已移门四边形）不改。50资产/1184放置全分类：36资产/1165放置实际provider逐租约检查4660个真实面质心/错域/无support，累计1727478三角注册，14装饰/钟面/高位标记共19放置不提升为碰撞。保存c-d-fixed-obstacle-coverage.json；2项新测+85公共回归=87/87 PASS，tsc PASS。此仅证明几何障碍接口兼容，不代表各资产在Host生产选件许可；家具占用、玻璃门窗、舰体密封/内点碰撞和连续扫掠仍需源语义/实际路线与D选择验收。未直接复制D资源，测试只读同机固定worktree。

### C-A01 / A11-A17 剩余66项固定D源分类与逐放置组件复验
固定registry同一SHA，14 exact/52 dynamic全部逐源及原V解码指纹复核，合计175/175源审查（59 BSP+50障碍+14 exact+52 dynamic，不是175正式准入）。14 exact/249放置，254个真实面高度样本（5 adapter各2面），源顶点最大偏差1.079µm；9结构源244放置仅逐放置单个近水平原面隔离验证，整个lowSupport不擅自提升为承重，保留reachable-face-scope-hold；3固定adapter组件通过、2门槛adapter保留权威部署HOLD。52 dynamic/136放置，50门叶134放置实际闭合网格障碍536次面质心/错域/无承重检查；所有原dynamic.defaultTransform完全匹配compiledTransform且enabled=false/approvedBinding=null，2货运dock不注册部署面。全部隔离租约释放0，tsc及2/2测试PASS；保存c-d-fixed-exact-dynamic-coverage.json。未验证开门扫掠、周边实体全路径、真实Host状态授权。初次测试读取SupportHit错误字段heightH已修正为topH后全部复跑通过。D可复用组件接口及分类凭据，但不得据此跳过现有Host门禁。

### A17 固定175源统一交接矩阵
`c6-pre/c-d-fixed-provider-review-matrix.json` SHA `8e523b9ea412cd402a45ba435496b835c9d2df929cf5e2f21b52ff7f93f900a8`，生成器 `tools/asset-pipeline/import-source/underground-build-d-provider-review.mjs`，`node tools/asset-pipeline/import-source/underground-build-d-provider-review.mjs ../window-d --check` 字节确定性通过；交叉8个原packet、3个实际测试receipt及固定registry、175唯一资产/放置ID/S/V哈希/状态/下一道门。145 componentPassed（包含50门叶closed-only），14 visualOnly，16 hold（3电梯/9可达面/2门槛/2货运平台）；全部 mountAllowed=false、authority=none。D按固定源/状态筛选适配，不能直接把矩阵当加载manifest。

### A14 model-5货梯原始闭环补证（不解除上下客HOLD）
真实源target链lift6→lift7→lift8→lift9→lift6；源probe与车体GLB/BSP哈希核验，model-5 brush 6580明确为局部坐标而非普通舱门绝对平面，顶面H=.75，宽7.5m。用现有S-only BSP接口显式原source位置（非门delta）、原assembly一次变换及真实9 brush，按原始initial→首站及60.810155m循环隔离410姿态、25合法乘载点/姿态共10250精确高度样本，最大误差0，车体内正阻挡/站立净空/错域负例/非法位移不改状态/退租0。1/1测试及tsc PASS，c-d-fixed-cargo-lift-path.json。原probe仍有未认证dock、plate部署权威未绑，未签全船扫掠、客运或实游；A17的3 lift motion-contract HOLD维持（model5已有局部路径组件补证、仍欠完整乘客/泊位契约），model6/7依旧缺独立motion record。

### 接任 AB 任务号对账（当前证据截点 4c13ad88b）
原61项及C长期池门槛不删，以下仅C职责子门。D权威、Q1/Q2固定素材及真机缺口不计作C已验。PARTIAL不等于收工。合批实际运行 runtime/schema/compiler/Q1旧捕获/固定D各项/预算 109/109 PASS，A17 --check、锁版tsc、diff-check PASS；保留未跟踪源资产。

| ID | owner / 当前状态 | 实际证据 | 依赖与下一道门 |
|---|---|---|---|
| A01 | C VERIFIED | f884761e 正常接任、每包推送 | 保持原分支和冻结资产 |
| A02 | C PARTIAL | 原761入口图/39资产12块6域；Q1两原捕获回归 | Q1新固定源、760源逐条归属及全旧域六态 |
| A11 | C PARTIAL | 7ec378658、387074394、d9ec6fb8d、b0aa4b23a | 9结构源可达面/层与真实障碍选择；旧路径 |
| A12 | C PARTIAL | e2c8a028e 50源1184放置分类 | 真实Host源语义、连续扫掠及全路径 |
| A13 | C PARTIAL | a469a527b 59 BSP、56组件；4c13ad88b货梯 | model6/7运动契约、真实舱段/机库/泊位 |
| A14 | C PARTIAL | C25门、D16 BSP门/50闭叶、货梯实际源轨迹 | D权威开门/扫掠/占用及交通上下客、2门槛/2dock |
| A15 | C PARTIAL | 公共事务、取消、作用域、回滚及94块浏览器证据 | D唯一Host真实多owner/层与跨域回滚 |
| A16 | C PARTIAL | 冻结94/四替代owner、D源身份、依赖pin | 唯一Host跨版本与旧源接驳，不自行换正式选件 |
| A17 | C PARTIAL | 9ccbe2458 175矩阵确定性、145组件/14视觉/16 HOLD | 固定D实际V/S/P/N消费，保持未准入资源关闭 |
| A31 | C PARTIAL | UW-WP v3 195室/178门户 | 4未解析边界；天空/BSP/空间图同调度 |
| A32 | C PARTIAL | 双工作集/预测预算与保护源 | 独立S/N及D跨域事务联验 |
| A33 | C VERIFIED（公共组件） | 独立消费者/代际/取消、真实纹理恢复和释放 | A84全Host长跑另验 |
| A34 | C PARTIAL | ce181d6a1 等物理键、去重/编码与解码后GPU估算 | 预解码峰值及总CPU/GPU实际资源预算 |
| A35 | C PARTIAL | 既有预算队列真实实例化、terrain Worker、真实V/S准入 | decode/upload/dispose实际分段与stage观测 |
| A36 | C PARTIAL | Cosmos IDB损坏重建/精确键/恢复 | D HTTP及移动端拒绝，CPU/GPU实测 |
| A37 | C PARTIAL | 100+15 HLOD、P01 12父、实际混合LOD | Host实用SSE、跨区域/远舰策略 |
| A38 | C PARTIAL | C五域UW-WP、Cosmos V/S | 其余旧域及D图/PVS/空间单调度消费 |
| A39 | C PARTIAL | 独立限额拒绝/回滚/恢复 | 同设备PC/手机档、D失焦恢复 |
| A41 | C PARTIAL | 原FrameSampler真实backend/未知null | 真实硬件与GPU配对 |
| A42 | C PARTIAL | AB既有shader观测、隔离渲染回归 | 三冷三热同候选、真实compile/upload |
| A43 | C PARTIAL | 实例化109组、HLOD 115+P01、Meshopt实际消费 | 旧森林/住宅/酒馆真实Host对照 |
| A44 | C PARTIAL | UV2真实采样及像素恢复首件 | 其余区域真实烘焙和天气/动态光照 |
| A45 | C PARTIAL | verified GLB/glTF/PNG与Meshopt、共享释放 | 全选件Host及首入/实际GPU带宽 |
| A46 | C PARTIAL | 原本地诊断与stage/lease/资源计数 | 同Host慢帧归因/开关开销 |
| A48 | C/D PARTIAL | HLOD/instancing/lightmap原画面保持 | D环境状态与完整旧新路线 |
| A51–54 | C/D/Q1 PARTIAL | 保留原G1、旧资源和坡/踏步证据 | 旧酒馆、陨坑栅栏、后山、缆车的实际源/Host回执 |
| A55 | C/D PARTIAL | 94闭合块286路线、四替代隔离 | 旧井/返程/原墙实际源owner与合法跨域 |
| A56–59 | C/D/Q1 PARTIAL | 旧源账、D固定源组件审查 | 镜湖、原天空/未央、六旧外星完整V/S和旧入口 |
| A61 | C/D PARTIAL | 9块322实例、D固定候选已挂载 | 原井双向和双访客权限 |
| A62 | C/D PARTIAL | 387074394 全94原路线；af24ba210 四开口隔离 | 旧入口、活动/跨域/返程、开口互斥源替换 |
| A66 | C/D PARTIAL | C选择和依赖SHA、A17源矩阵 | 全域单一选择及D/Q1/Q2固定回执 |
| A71 | C/D PARTIAL | C17实际GPU混合LOD/缓存/地形S、X02独立栈道 | X02旧地形端点及D星域/返航真实消费 |
| A81–82 | C/D BLOCKED（联合门） | 局部物理/运行时证据已交 | 依赖A51–59/A66与D实际玩法、双访客、全域六态 |
| A83 | C/D EXTERNAL_PENDING | SwiftShader只作功能/像素证据 | RTX4060/手机真机三冷热、60s及5次往返 |
| A84 | C/D PARTIAL | C资源退出0/设备恢复/预算局部 | 64总在线、长跑、网络恢复由唯一Host联验 |
| A85 | C/D WAIT | 未冻结联合release candidate | A81–84未过 |
| A86 | 总控 HOLD_RELEASE | 未操作发布 | 仅用户显式许可 |

### A51 旧酒馆原始楼梯与门洞实际V/S往返
原town三块18资产全部从已有GLB/sidecar重新编译、完整SHA pin（没有重导或替换旧资源）；36341碰撞、49,432,840B原编码V。旧探针贴南墙，实际合法转向需N226.65，E165.65避开楼梯顶左墙；真实原4级外阶+20级内阶，E159/N220.9/H16→室内H16.9→E165.65/N235.3/H21.4→原脚位，42.1m/342帧/零blocked。Node原S与真实WebGL2 run-60fabebbe8ca4d5fb618f40cc35b21a4均通过，8/8路线视角绘制，错域/墙面负例、全原GLB核验、两次挂退V/S/预算/纹理归零。首轮发现1个256B UniformBuffer；按对象身份证实属于GLB解析器共享默认材质，二次进出同一buffer、不增长，不误报为零设备缓存。scratch_removed=true，tsc PASS。c-legacy-tavern-route-receipt.json。仍待D唯一Host真实键鼠/活动、完整酒馆玩法及双访客；C提交可供其消费的合法路线，不签A51/G2全过。

### A56 镜湖冰雕岛实际源坐标修订
原GLB根重心回移与原builder组[50,207,10]（ENH）位置相抵，但旧v1碰撞实际是builder局部盒，误按世界THREE处理。复现原虎石脚位只能读H10冰面、原点幽灵H1.2。固定原V SHA f8c3460f56e2cfd0e090896c45e095054b41cd6f23d44eb2205348fa0dc48e37、旧S及chunk字节不变；通过原createTerrainGrid/isMirrorLakeIce共1262严格冰面样本调用实际builder，29 floors+159 blockers完全匹配原userData及360个GLB实例，最大盒角误差0.229µm。独立review `assets-source/world-v4/legacy/runtime/c-mirror-lake-frame-r2.review.json`，新S SHA ac84bc18243522d2ee18338a4d073fd5659403ae18df6ece396ff667b20fb3ca；明确world/ENH按源组而非重心变换。新旧版本互斥，不修改原registry或正式入口。实际WebGL2 run-6cda423a167d439ab647f942ce1bd2ff：原V逐像素一致，旧原点幽灵清除，真实源冰面S到三阶/虎石脚位E50/N204.35/H11.2往返13.1m/108帧/零blocked，原围栏和石台拒绝、资源退域V/S/实际device buffer/texture归零。原冰面V未挂载，虎石活动/正式Host/进出旧域仍待D；确定性复算测试及tsc PASS，scratch已清。供D审合后消费新review.chunk，不把未准入旧review改true。

### A56 冰宫前庭与滑梯源坐标/坡面修订
原mount-single导出在空父组（建筑局部坐标），原生产mount在icePalaceBuildingOrigin=[484,72,12]。两原GLB与源/旧S SHA、真实builder raw floor/block数组及GLB根重心相抵全部核验；修订独立review `assets-source/world-v4/legacy/runtime/c-ice-palace-frame-r2.review.json`，V placement+原建筑origin一次，14 floors+136 blockers转换world/ENH，补原导出丢失的8段明确源ramp为精确三角面。新S forecourt SHA a207ccfd1b3b31d2bde46eb968417a571101c7bffc5608406e53d1a9c680bbb6，slide SHA b38bee5fa48d709ef28e30d303fb326c2e70c1e720cb63c0852cfa1e2e2431fc。真实WebGL2 run-42e29197410b4b1091a14d30bd2cea7e：2V/150盒/8解析面，滑道402点源profile验证（唯一原launch slab重叠造成0.5263mm实际top差，其他<=1µm），原楼梯E460.87 N44.15 H12.12↔N50.22 H14.28往返12.14m/98帧/零blocked，3/3出画，原点ghost与错域拒绝，所有V/S/预算/device资源释放0，scratch已清；确定性及tsc PASS。原建筑主厅、迷宫活动动态状态、滑行乘载权威与旧域连接不在该隔离件。旧registry/源资产不改，D按review选择互斥准入。

### A02 公共 S 网络消费者生命周期与承重就绪修复
- DomainLoader 的普通/完整性固定 sidecar 均由共享 AbortController 管理，独立消费者取消立即回滚；其他消费者继续请求，最后一个离开才撤销网络并删除未完成缓存。旧请求晚到不能污染新进入，同一键纳入 sha256 与 byteLength；取消时不登记伪阻塞。
- 区分三角障碍 provider 与可行走 surface，supportRequired 不可仅凭障碍面达到就绪。
- 新增共享请求、末消费者取消/迟到响应、固定字节 SHA 验证重新进入与障碍-only 门槛回归；主工程 tsc、runtime 88/88 PASS；真实 WebGL2 酒馆/镜湖/冰宫 3/3 PASS，run-7ac06a94eff340d7801d0301aa53eb04（scratch_removed=true）。浏览器使用 SwiftShader，不代表真机性能；不宣称已完成所有 A02 项。

### A57 原天空核心六建造器完整源步行策略（D cadcb30e5 收件）
D原core V SHA `437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b`，原B捕获 V SHA `6efec667eab42e8c3bba869a18d650df3165a9a2f5a1b59b7625b59bcc890371`。仅离线内存提取6个固定源码建造器原闭包数据：49边界点/46周界rail/46树court段/90旧宿舍实障/256住宅district障/4塔门框及门障/35hall实障、46塔阶/25hall阶。`assets-source/world-v4/legacy/runtime/c-original-sky-core-policy-r1.json` 39958B SHA `b284f9bb63b03c0d9c37984ea71075b1b09bfdb2cab89d7da92ae369414ab9d5`。`verifyOriginalSkyCorePolicy(bytes)`核固定hash，`leaseOriginalSkyCoreSupport(index,policy,domainId,chunkId)`注册6原S provider并返回一次性退租；必须与D原core V互斥拥有，不能叠加partial turf S，不另建Three运行时或入口权威。源地面半径/rail/树/住宅/塔/天文馆纯数据策略204938次逐点与原建造器一致，公开选择器仅作用域内grounded生效，修复螺旋阶五点探针提前升层，冲突/错域/错误SHA/井口拒绝。真实固定D Git对象WebGL2 run-05589dfefb364b5cbad04ab4b102fd2d：279 render/279 meshInstance、宿舍/星台/天文馆三路线往返196.884m/1638帧/170路点零blocked且所有点高度严格一致，6/6真实出画，原星台闭门、井口、伪review落点及错域拒绝，GPU及引用退出0，scratch_removed=true。锁版tsc、Node源/步行15/15 PASS。C独立S候选不改D原core、原权限或Host；原附加活动道具、天空扩建连接、真实起飞/落点/返程和真机仍待联合门槛。D可消费固定policy并在正式闭合选件中用唯一lease替换partial S；不把mountAllowed改true。见c-original-sky-core-runtime-receipt.json。

### 原返程井下部接收室 S（本轮续）
- Q1 固定提交 c71d1549a3034087df9352ad4adb532ecdde3fa6，逐一核实其 10 个原源 Git blob，实际旧接收室建造器内存提取 4 房间并集、131 个有效障碍零件；原数据未改。`assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json` 15245 B / SHA256 `6b609fc68c0ebffd8e23349134c9f1094d6024d5370ccf69b2ad2a6bf8c16ce8`，`verifyOriginalReturnRoom` + `leaseOriginalReturnRoom` 提供纯源 S 接口；D 必须绑定真实 V 并独占旧接收室 S，不能与旧墙并行开启。
- 64800 个实际原规则采样逐点一致；旧接收湾至 Q1 原呼梯脚位(-123.83645353074365,178.59753124637282,-89.3705827604478) 并返回 47.0087015871 m、380 帧、0 阻挡、错域/错高度拒绝，释放 S=0。旧 B/C detached 井筒试验原真实地表切口 4.84 m²、原墙切口 11.2 m²、井筒 65.13188836 m、375 个原坡面/通道几何采样、502 个原井笼时钟/实体采样通过；未改原生产几何。
- 本轮 TypeScript 检查及公共 runtime、walk、S lease、workset、partition、原天空与原返程井共 117/117 PASS。原地下旧捕获 GLB 未包含完整返程室/井筒 V；本包为物理适配与原 Three 源几何独立核验，不是 PlayCanvas 全井筒 V/S、合法 firstShaft/transport 或正式联机接通。历史 mountAllowed/entryAllowed=false 不变。剩余正式接入依赖 D 唯一 Host 和 Q1 真实 V 供给。

### A55 原返程井实际 V 及原运动合同（2026-12-08）
从 Q1 c71d1549 固定10源blob 和真实B/C detached trial 建造器原始地表、矿井、接收室及井筒一次世界矩阵导出4个GLB，22嵌入原纹理/708实例/24渲染组件/18,145,280B。冻结 `/models/world-v4/legacy/original-return-r1/manifest.json` SHA `ea468e1f3a29922e0ae76f16868bf1d4158cb85eafcd9fe75a84140063c506a9`；`surface-cut`、`mine-cut` 必须与旧owner互斥，接收室和井筒为独立V，mine-cut保留原trial的岩材质而非整旧矿井装饰。build run-d089e96f53884c31b7136c59c33b854f，重导出run-26f3e1835d004d0393e38ec6b429bdca逐字节一致。公共 original-return-shaft.ts 固定manifest核验、共享ContainerRegistry、detached V暂存/S未发布，显式隔离挂载/退租，原唯一transport接受时钟驱动井笼/盖板/护栏/双门叶，不另起运动权威。真实WebGL2 run-66c267277dde490f9c8714f9408a1a1a: 502原时钟姿态全一致，实际cage世界高最大5.738µm；下/中/上三视角出画，真实decoded V地表孔9/9无封面，原上部呼梯脚位V高度误差0，202下部V/S坡面样本最大2.685µm，47.0087m/380帧/0blocked，退租实际device buffers/textures=0。凭据 c-original-return-shaft-runtime-receipt.json，scratch清理、tsc通过。当前仍是隔离V及下部S，未替换生产地表、矿井旧owner，原上部S/交通授权和firstFall真实入口仍待联合。D可直接消费固定V及时间绑定接口；不得叠加两原owner或开启未批准入口。

### A55 原返程井双端 V/S 及原 transport 合同（续）
新固定 `/models/world-v4/legacy/original-return-r1/upper-support-r1.json` SHA `70dcca41dc51017e2bbe68c8522bf4be2f979e596bedbae2b98a4ed5bfc42b78` /739461B，直接从已核原cut GLB抽3715三角/11145顶点（无高度重采样），明确局部west范围、原井口/12井架障碍/弯道与呼梯脚位；原manifest不改。公共prepareOriginalReturnShaftReview现在必须传upperBytes，与下部S同步隔离激活，第二端冲突仅撤本租约，abort清除detached V/S；D依此接口更新，不可当生产授权。
实际旧mountProductionReturnShaft.blocksSurface 8064组对照全同（694正阻挡）；原westWalk.floorAt旧路线151个S样本最大1.066e-14m。原createReturnShaftTransport内存隔离fixture按Q1真实双端脚位、实际旧supportsDeparture及新S，在24999ms拒绝、25000ms实际受理双向、重复及错游客拒绝、恢复持久row通过，资格为fixture不读真实玩家存档。真实WebGL2 run-392506c228224f1aaa6ad612fc6e2347 24render/502真实clock/202下部V/S样本，双端实际往返63.71021m/514帧零blocked，普通井口/错域拒绝、第二端S冲突回滚保原、准备取消、坏S pin拒绝、重复挂退所有GPU对象归零，scratch清理、重建逐字节一致、tsc PASS。详c-original-return-upper-receipt.json。返程井组件双端V/S+原时钟闭合，但旧整域owner替代、firstFall、唯一Host正式联机交通及实际入返仍HOLD，不把fixture两腿作玩家完整实游。

### A55 原首井 V 与首落时钟（续）
固定原14源Git blob，原建造器导出封盖/绞车/斜井井筒及井笼/水池轨道残骸4 GLB，16嵌入纹理/647实例/24render/212528B，`/models/world-v4/legacy/original-first-shaft-r1/manifest.json` SHA `9473ea4028a9e0e2cbdd7e46a7d62fe6688cf68881b05a82139cf5f8a434e396`；源32合法环脚位，shaft(-120,185,-24.2226944)，pool(-119,189,-90)，原rock bed -91.2、水深1.2，旧水面不得作为普通walkable S。build run-667f007e64af43ae918f34f8e7cd38f1，rebuild run-83d78b19274547e283a51e82ee83bd82逐字节同。公共bindOriginalFirstShaftVisual仅消费已接受时钟，不创建第二运动owner；真实WebGL2 run-e77b5874c0d74ace82d4aeb3916190a7 两种原first/repeat fall各251姿态，cage/rope最大8.434µm，eye误差0、门/断绳/灯光比率/黑屏/闭开封盖一致，四真实视角出画、9水面顶点H=-90、退出GPU对象0，scratch已清。首次PC点灯实际为glTF导入子实体，按唯一light component绑定；末帧parent隐藏用有效visibility核验。此为V与源时钟，不是首落授权或水域运动。新增路径精确.gitattributes text eol=lf，防Windows autocrlf改变C固定JSON pin（D已遇到），不修改既有哈希或放宽核验。旧checkout已存在CRLF需按Git blob重新物化/现D严格pin服务端恢复，不得将CRLF直接作为合法新字节。

### A55 原首井 S 与首落原权威合同（续）
冻结 `/models/world-v4/legacy/original-first-shaft-r1/support-r1.json` SHA `efa799edbafc0899787cad87e47c64457711cd59de2fbde18494f4f896d6ce34` /780775B，原cut GLB 3823地面三角、原独立封盖96面、原矿井底2面及4原障碍；重建逐字节同。公共createOriginalFirstShaftSupport提供原五点脚位、winch reach、开井扫掠、深度线、水池landing判定及三S租约，封盖只读accepted状态，水面H=-90不注册普通walkable S，池底H=-91.2。原旧port独立比对5040次departure/winch（137正例）及5040次open/closed sweep全同，32/32环脚位有效；原createUndergroundFirstShaftRuntime隔离夜间开井、25s到达、提前/错游客拒绝、恢复receipt、ledger提交后首落资格签发通过。测试直接tsc通过、原source builder重建同，详c-original-first-shaft-support-receipt.json。C首井V/S及原服务端合同已交；正式Host仍须按旧owner互斥接线并验证水域运动、下井至返程完整路径与双访客真实操作。D截至c6d222b42已合77e173252，新增原首井共享视觉clock，C不重复改权威。

### A55 首落水池→原出水坡→旧矿道→迁移返程室实际V/S接缝（续）
新公共 original-mine-return-link.ts 复用固定原createUndergroundMineLayout（原spec/relocated passage，非新地图），仅声明经复核的pool/shore/gallery中心连接与z15.8支路，x=-2.27与旧return-room provider互斥；不扩大旧矿全域授权或水面承重。实际旧production host passage 2475正脚位/水深对照，最大高度误差1.421e-14m；原首落H=-90用现LocalWalkSim正常重力21帧至真实bed H=-91.2，原出水坡/支路/迁移呼梯点完整往返84.0087m/678帧/零blocked，逐控制器帧与原host floor一致。真实WebGL2 run-b78269c4e555483b8e71c2c5a688f600，旧cut rock、原rail、水池残骸、实际receiving-room共存，431个真实decoded V/S脚位最大3.052µm，4/4连续路线画面，全部退租GPU对象0。首次真实几何对照发现x=-.5,z15.8原rock没有地面三角，独立解码证明这是原floorStrip刻意交给rail的同高度地面，不是缺面；加原唯一rail作对应面后全部通过（未放宽误差、未使用水面作S）。详c-original-mine-return-link-receipt.json，scratch_removed=true。D消费leaseOriginalMineReturnLink及固定pool-rail-wreck资源，正式水域运动、整域owner、玩家输入/联机及其余路径仍需唯一Host。非全矿准入。

### C-A04 旧矿井真实开口双侧V/S实走（2026-12-08）
复用原返程切口GLB，固定12源墙三角逐字节SHA匹配（原序号-2正是已移除旧返程两面），移除12、保留16870；新旧V互斥，原jamb候选保留6组残墙片。新 `/models/world-v4/legacy/original-return-r2-aperture/mine-cut.glb` SHA 8651bf3c5f05d13f397302cfd55079a655d4a107620e1fe2f145d5c7dd10a379；S support.json SHA 9c44eeaf2e30b75bc98ae415142c92f647d779cfe5495302ba758a2d48e09d1d，44原floor/30闭墙/18开墙，逐字节重建一致。真实WebGL2 run-664ccce9c82647e694b4bff77f03bda8，旧闭19V/36S、新开25V/60S，原合法foot→新侧→原foot 181/181连续支撑、35.38237m/356帧/0blocked、原墙关闭拒绝开启通过、重复owner拒绝、闭合原图恢复、退租GPU归零，scratch_removed=true。D可消费createOriginalMineApertureOwner及固定V/S、原mine review envelope；仅隔离闭/开/闭顺序验收，未执行正式Host原owner事务切换、未开玩家权限，原长矿道与其余三旧侧还需闭合。详c-original-mine-aperture-owner-receipt.json。

### C-A04 四旧源接缝实际双侧V/S全部独立通过（2026-12-08）
复用原固定C08源建造器，暗河18、勇士城7、地宫26源实例矩阵及原三角SHA逐项匹配。勇士城第7项null sourceId是整原底板见证而非批准移除owner，故保留闭/开两版；三域共移除50真实墙/栏/装饰实例，由固定新侧jamb接管残片。新实际旧侧V/S：original-river-aperture-r2 support SHA 43ed33d498e399db645163392457dae9c17d8e442da57844b23f59f19257d4d7；original-city-aperture-r2 SHA e62adc45e273d4ebff91da7570dc24467f6ffe2c28c72fcbb82481b470b0b525；original-palace-aperture-r1 SHA 1c1ebbc3862c2ca5817b720316a7e3d6db6fab8f37bc542959573727009d9a2a。原材质/实例子几何/原floor真三角，不造旧地板；重建run-02c3f1bbf2ba437c9f73cedc2c1c7bcf逐字节同。暗河原石面-0.02m，原非solid碎石保V不作假障碍；城市保整底板-0.001m，修公共rotated polygon共边浮点相等判定（1nm，边外10µm拒绝，非step/radius放宽）。统一真实WebGL2 run-09b92d6ddd8941bbba165a8df6f5252b 5/5：矿35.382m/356帧/181点、河54m/542帧/273点、城200.3m/2006帧/1006点、宫42.7m/430帧/217点，合332.382m/3334帧/1677点零miss/blocked；四闭拒开通、重复owner拒绝、闭合像素恢复、GPU残留0，旧新侧逐次隔离验收。保留失败证据及两份未入库初版river/city r1（不得消费），本次仅选择r2/r2/r1。详c-original-deep-aperture-runtime-receipt.json。D消费createOriginalMineApertureOwner / createOriginalDeepApertureOwner及固定V/S，需在唯一Host按真实原owner精确替换/同一事务stage+commit/退原旧域源，不能把局部旧侧review当整原域或直接叠加；未开放正式入口，旧五域长路线与真实多访客、真机性能仍待联合。各旧review V另载，browser encoded为候选budget而非整旧新闭包。

### C-A04 四开组合唯一索引/共同资源预算及同加载器联合验收（2026-12-08）
新 joined-underground-selection.ts：显式16种子集、固定原闭包/开口/旧侧pins，索引前唯一chunk替代，重复/坏hash/取消拒绝，94唯一chunks；四开3584放置/848资产/1835候选资源（逐字节SHA验证），不重写旧envelope、不在已mount slot内偷换。DomainLoader.reserveScopedCompanion将旧侧实际GLB+S纳入同一预算，prepareJoinedApertureSource真实detached V、S未发布、明确owner workset.ready后显式隔离激活；取消/冲突仅撤本租约。真实WebGL2 run-d52d1ff10ace4ede8d9688fa1aed76c7 同一App/DomainLoader/SupportIndex/ContainerRegistry四开owner+四旧侧companion同时mount（余90仅indexed），179实例、8预留、encodedV7696112/S302922（含旧V1475840/S209617），332.382m/2665帧/3348正脚位、0blocked、4实际视角，预算不足先拒、错owner拒、重复/取消保原、device与预算全退0。scratch_removed=true，前公共回归92/92、16组合及失败拒绝2/2、tsc PASS。详c-joined-underground-selection-receipt.json。D直接用loadJoinedUndergroundSelection显式scope选择，在唯一Host索引前替代，prepareJoinedApertureSource仅在确认原owner退租/源域合法事务后用；禁止把隔离局部旧侧叠加整旧域或提前grant。D截至13bd250da合入4dd5418b1及首落池底settlement。C-A04四开接缝、原首井返程的独立组件工作基本闭合；剩整旧域唯一owner正式选择、旧长矿路线/跨域活动、实游双访客/性能等联合门槛，非终验收工。

### C-A02/C-A04 四开专用3D分区（2026-12-08最终轮）
新增 loadJoinedUndergroundPartition(selection)：复用固定closed-v3及各实际S sidecar、选中owner transform/双侧固定link，16组合逐个构建，旧209房室及178门户逐字节对象不变；四开增10实际连接廊S体积及10内部/新mouth portal=219/188，旧4未解析+新4原侧owner frontier仍拒绝。旧mouth原recipe实际位置/大小、dogleg 6原portal坐标独立核对，真实S采样及域/高度隔离、坏S/取消拒绝2/2。D无需新增静态JSON白名单（已消费closed-v3、open S）；唯一Host应在索引前await loadJoinedUndergroundPartition(joined)并indexPartition，不能叠加closed-v3。真实WebGL2全94四开回归 run-13fd82aa5f6b443cb21cfc9bce883f7a：3584 V/9166 S、94实际可见帧、14旧支撑区/13原门状态/10新区全部通过，预算peak7971185B、GPU估算30898140B、退出0，scratch_removed=true。详c-joined-partition-receipt.json。非授权、旧侧完整owner事务仍由D实际Host完成。

### C-A02/C-A04 旧侧companion工作集所有权及退场（最终轮）
公共DomainLoader trackScopedCompanion/bindScopedCompanionWorkset，真实冻结工作集句柄WeakMap绑定，伪造同IDs/错owner拒绝。预加载在真实owner退域前跟踪，内部AbortController取消最后消费者；workset.release、owner unmount/exit、device lifecycle cancel自动清理旧侧V/S和共同预算，迟到不能复活。仅隔离review lifetime，正式Host旧owner事务独立。实际WebGL2 run-95d28b3616444c3896dc774eb03c341e 四处同宿主332.382m/2665帧/3348脚位零阻；5次重新进入（退域/设备代际取消/释放/退域/释放），每轮资源0；伪同ID、重复、错误owner、迟到退域、外部取消/预算拒绝均PASS。公共92/92、tsc PASS，scratch_removed=true。设备代际取消不是新增物理context loss认证，原真实device loss证据仍保留。详c-joined-companion-lifecycle-receipt.json。

### C-A03/C-A05 RTX4060真硬件首件性能与资源稳定性（最终轮）
硬件探测run-4b56b1a09f8f41fb8d15da3fef9e2bea实际D3D11/Vulkan均NVIDIA RTX4060 Laptop且EXT timer。首次run-5b7e5804533248459d8335a12047a40f失败（重进draw读0）；查锁版PC2.24.3 app-stats.js证实drawCallCount在下一tick起点复制上帧计数，修公共FrameSampler/RenderPipeline取本帧device计数、未render tick CPU render=0，旧primitive getter非本帧则null；6/6回归。新显式UW_RTX_ACCEPTANCE=1硬件harness run-d7fdeffec7474034a1d34c0d702a3478 PASS：D3D11 1920x1080，P01 9块322V/1027S、三新Application/device（驱动cache未清），首次固定低draw(6)转向5.2/2.3/2.5ms wall，12热转各P95 20/19.9/29.2ms；12真实Meshopt HLOD+无冲突instance，60.0098s原路线449.1m/3600 walk steps/0blocked，3601帧60.0069fps，wall P50/P95/P99=16.7/17.1/17.4ms，CPU render P95 1.6ms，draw P95 250，GPU unpaired P95 5.064704ms/3601样本（不配对当前帧），容器GPU估算219686052B。五次全9块重新加载/出画/释放均0（4.32–4.78s重进），真实device对象退0，scratch_removed=true。详c-rtx4060-soak-receipt.json。仅首件真实PC硬件证据，不是正式Host全图、冷driver、输入延迟/手机或网络验收；朋友Q2未修改，D可消费公共采样修复。

### A55/C-A04 原R30两条跨深层斜坡唯一原材质V/S闭包（2026-12-08）
原固定1f451eec5七源及原ramp-provider-handoff逐字核验，原mountR30DepthCorridor实际构建，254原楼板三角/9752障碍三角/607原放置与原几何逐点0差。锁PC不消费EXT_mesh_gpu_instancing _COLOR_0，按原7颜色簇每廊分组，精确保留材料baseColorFactor与全部TRS，实际解码instancingCount逐簇验。原Float32地宫端面在精确终点脚位S miss（run-824f67.../3580f71...保留失败），改用原r30LinkPoint三段原解析平面12个双精度三角表达S，不扩大几何，原V仍254面/原障碍全保。冻结`/models/world-v4/legacy/original-r30-corridors-r1/envelope.json` SHA 5a065ac32d628eb060043d2fdb408db8a2120d805e483b4b66645517c8ca4e19；registry 7939d5e050a69775433eb5d4168ac0261f7fea385e9d4f1c681659ea6efb8f8d。公共loadOriginalR30Corridors返回正常编译registry、固定V/S资源、embedded图闭包与原link合同，无新入口权限。实际WebGL2 run-af3d1761e13340ad81f916d6f491eed8：两原transit域同一loader同时mount，2 V/S工作集，共V442792B/S1873962B，12路线/12162帧/1519.1416556m/3054脚位零blocked；真实V最大误差1.788µm、S最大5.7e-14m，6画面，每廊7实际instancing批，坏S拒绝、错误域、侧墙、过高身体拒绝、先退出一域不影响另一域、全退0。受管临时已清。D只需消费loadOriginalR30Corridors并合并pins/deps后索引，保原registered link domain、原服务器portal及两端旧接收室，禁止重建或叠加R4 ramp候选；正式源/目标工作集权威事务、原接收室仍需D实游。详c-original-r30-corridors-runtime-receipt.json。

### A83/A84五域全量真机补证及接缝准入加固
435a74b2e：RTX4060 1080p五域顺序全部94块、3584V/9166S（四域带旧侧companion），全部94画面；五个域各60s，平均FPS 60.017–60.039，P95 17.1–17.4ms，合2245.3796m、18011帧、0blocked、全部退出0。无MSAA，首次MSAA像素回读失败保留，原因未证实；全域eager mount 0.5–17.4s不是生产首入，60Hz均值不等于无上限余量，59ms峰值仍需正式Host优化。详c-rtx4060-full-domain-receipt.json。8fae29bd9：companion必须来自WeakMap核验源、真实选中owner revision、同app/support/registry，闭合owner/伪source/foreign support加载前拒绝，run-d135c89f13dc4fc7a959a6d6efd8f107实际回归PASS。未宣称全图手机/联机/正式owner通过。

### A55 旧世界12块完整字节账本及7块隔离选择（2026-12-08）
复用公共compileLegacyWorld，旧registry SHA 84fd827... 原12块39资产39实例，39 V 51909372B、25已解析S 4265059B、14 unresolved S绝不填0。历史38/39传递摘要复现；北岭唯一历史450f0170...不符，原a6ab53525建造器SHA 8a8a5643...与当前相同，原S规范LF SHA 49383b0d.../9494B，真实mountNorthRidgeMiddleStation输出1 floor/52 blockers逐字段相同，重算原定义摘要5bbc84f4...；历史registry未改、历史异常未伪称复现。新C隔离候选registry SHA dcc3191b4dc45db13c10b207709de38f1bcde8767f3a85bed7501146fb636b52，front-ridge/ice-palace/mirror-lake-core/north-ridge/town-core/town-landmark/town-street共7块23资产23V 50280000B/23S 4257373B。其余5块（main-summit 2、meteor-crater 1、starport 2、underground-crystal 2、underground-mine 7）14原S未解析，保持hold。所有39 GLB原hash/size及自包含图/缓冲闭包验证；候选原定义与placement不变，S加hash/length；未修改原文件。新工具tools/asset-pipeline/export-legacy/c-legacy-budget-selection.mjs createLegacyBudgetSelection(root,scratchRoot)，可供D调用得到registry/bytes/sha/review/sourceBytes（仅选中规范S字节），冻结assets-source/world-v4/legacy/runtime/c-legacy-budget-r1.{registry,review}.json，重建run-29b5114784774c9d8a06510fb410d5a4逐字节PASS/清理；北岭真实source+loader两回归PASS。候选仅资源闭包，不是原旧域全部walkable或正式入口权限，特别镜湖/冰宫仍应选用此前已验证的frame修正版而非直接叠加。Q1未完成捕获保持hold；D须实际选择/授权/联验，不另建Host。

### C 原镇公所/星环/地窖联合候选验收（2026-12-08）
- 原 builder 2108 placements、17 instancing batches、21 floors/106 blockers、12级真实地窖台阶、12星环槽，V124900B/S9512B；原矩阵重构最大误差 4.533e-9；原文件未改、邮局不替换。导出重建 run-a559f8c4d79e468bb76742e708165d25 字节一致。
- 公共 loadOriginalTownOffice 精确闭包，envelope SHA 8ae1410df10aaf702170f2c5cd85df544aab44532213995ab4075e3adbf7fbc9。原 ENH 盒显式 yawRadians:0 使用现有精确 polygon 圆接触，不改全局规则；楼梯接触仍按 .43 步高，最终脚点 .01，绕原桌椅。
- WebGL2 软件渲染复验 run-cd41b9cffe1d419da1e409c1a0b526a6 2/2 PASS，独立 26.561m/218帧；同原小镇18V/36341S/3 reservations 与原 terrain provider 连续室外→门厅→星环→NPC→地窖→返程 69.469m/566帧/6视角，零阻挡，旧租约保留，最终归零。旧源测试5/5（Three跨模块 isGroup 类型判定），tsc PASS。详细 receipt: c6-pre/c-original-town-office-runtime-receipt.json。
- D 接入唯一宿主、活动/权限/实际多人回环仍待，不冒充正式实游。禁止自动准入。

### CF1/CF2 保全并完成在飞联合测试（2026-12-08）
以212aba2d3休假令为准。原两个未提交像素测试及其依赖joint-original-runtime.browser.ts保全。run-4baaf9593d174e5ba79b70b88c27d616 PASS：同一app/loader/SupportIndex/容器/预算，索引100块，真实同时200V/36959盒S/14解析S/14 reservations，57,696,644B V/6,372,576B S，8视角；坏S拒绝、取消保源、错域拒绝、按序释放均通过。四个原坡道接收侧脚位在本次实际挂载范围未支持（0/4，非最终旧房间复验），保持HOLD。残留1 UBO经真实对象身份核对属于GLB parser共享default material，不是场景资产，重复加载无增长；其余全部0。失败run保留，c6-pre/c-joint-original-runtime-receipt.json。未冒称正式Host/权威。

### CF1/CF3 朋友固定收件与公共Pipeline真接线（2026-12-08）
- Q2 79f11ed6c 整支正常合入020c18923，实际75/75；Q1 c71d1549a 正常合入0d8461b5b，19 component+11 GLB直接核原commit SHA/length 30/30，晶洞/山顶适配3/3。Q1原候选仍mountAllowed=false，非全图准入；原Q1/Q2分支未写。
- 公共RenderPipeline真实framerender→Q2 observePcShaderFrame→frameend恢复hook，实际GL program/WebGPU queue证据替代旧真实设备shaderCache推断；driver compile/upload区间测量仅请求帧启用。FrameSampler.captureScenario复用Q2 exact-rank，GPU未配对继续null；RUM off。warmShaderCoverage为D原Host提供最多8个明确合法视角，必须加载cover/input guard，原相机还原，不另开Host，不自动设长时间loading。
- 同一公共loader实际矿井m1 175V/607S，run-451ebd2b281e41ef9bdd4f8235ba30c9 WebGL2 SwiftShader 320x180：3 cold +3 hot 5 native programs/view 全部实证且draw逐帧完整，cold wall 48/303.9/42.2ms、CPU render43.3/3/1.5ms，cold compile15/0/0 calls，upload52/8/1；hot wall23.8/28.3/31ms、compile0、V/S与相机不变，stage1280.8ms，ready2354.7ms含预热，30活跃软件帧P95 50ms/P99 66.6ms，不能签G-F3。第二冷视角无compile却303.9ms，GPU/driver/RAF分解仍需真Host；不能把搬到遮盖层当解决。
- C既有UV2 pin/budget/PNG/静态光照政策保留，实际使用Q2 makeIrradianceTexture/bindStaticIrradiance，恢复源材质而非重复clone。原真实测试采样26752变化、直接/环境光变化0、真sampler34490变化、退出像素精确、取消/预算拒绝/释放0。两WebGL2回归PASS、17专项PASS、tsc PASS。receipt c6-pre/c-cf3-q2-public-intake-receipt.json。D可以立即消费固定合流，原Q1/Q2文件不重写。WebGPU/正式宿主/手机未验。

### CF3 Q2 酒馆真实静态簇接入公共生命周期（2026-12-08）
- 公共 DomainLoader `enablePinnedQ2Clusters` 显式候选开关；仅旧酒馆固定 GLB SHA 43e03f5147e1ec636e50eb07cd166e241e775b2c7051623ddc83c708c614ed3b / 16371592B、fixed-static、无状态/锚/房室覆盖。通过现有 verified-pool 加载精确嵌图字节，正式 legacy 同源 URI 仅开放这一精确 pin；Q2原 applyStaticClusters/harnessStaticRoom 不改写。与既有跨实例/预选HLOD排斥，attach后同一次swap绑定，回滚/换代/退域先还原原网格再销毁；失败保原视觉。`pinnedQ2Diagnostics` 供D读取实际批次及绑定耗时。
- 同一真实软件WebGL2 320x180原镇三块18V/36341S/49432840B，31原静态网格→6组，绑定4.4ms；42.1m/342帧，8视角draw 293/293/291/159/320/336/327/250 →286/286/284/159/320/336/327/250；八幅SHA逐一相同，零阻、原二层21.4m、退出0、再次重进无增长；仅共用256B default材质UBO保留。run-d634358cc6a5460c8c6f59f52147ff36 PASS并清理，首次run-4053fb00532b444c87ab7a6f19a4a3c2失败保留（PC实例名不是可靠关联，改用实际parent链）。tsc PASS。D可正常合入并选开关；森林尚未实际挂载，冷首转、硬件正式Host未签。

### CF3/CF4 最新公共 Pipeline 真机双后端冷帧分离（2026-12-08）
- `nativeFrame.timing` 实报 request→framerender→frameend→证据返回，非显示present时间或GPU timer。实际1080p硬件run-9a5ecb40fdf1466c911fcdf211a002ba 2/2：WebGL2 D3D11直接RTX4060；WebGPU浏览器仅暴露nvidia lovelace，OS唯一NVIDIA设备RTX4060 Laptop PCI10DE:28E0驱动32.0.15.6094。mine-m1 175V/607S；冷frameend GL 56.2/3.3/4.7ms, GPU 54.5/14.8/8.8ms；证据完成GL58.6/4/5.5ms，GPU636.5/19.7/12.9ms（首帧结束后582ms等待真实队列与validation，非CPU卡顿、非显示延迟）；每视角5/6 native programs/pipelines全部认证，GPU draw 286/257/313逐帧全提交；hot证据16/16.6/17.6、16/16.9/13.9ms；各30活跃帧P95 16.8/P99 16.9ms、>25=0，退出0。实际stage1237/1363ms、含预热ready2350/3106ms。初次run-d7b2998... WebGPU首次证据888.4ms且型号断言失败保留；env被managed runner过滤的一次skip run-f5a6319...非实测。详c6-pre/c-cf3-native-hardware-timing-receipt.json。驱动缓存未清，不是三独立cold session/60s，不以短样本签G-F3；正式Host、实际呈现/输入、手机待验。

### CF2/CF4 休假前最终逐项账与verified native dispatch补证（2026-12-08）
- ee61b9ae3：真实GLB校验/依赖异步完成后，native Asset dispatch重新进入原StreamingResources帧队列，不另起调度器；取消可撤第二队列，未调度不解码。新增本地512条阶段样本，verified-input为fetch/hash/依赖准备wall时间，native-dispatch/instantiate为同步CPU时间，不冒称独立decode/upload/GPU时间。88/88 runtime、tsc、run-a80ee1c50e2b43a88fd67a0af319abdf真实WebGL2：校验后取消/下一drain才decode、纹理108→15与恢复像素一致，所有场景资源退0，受管scratch清理。两次TLS握手失败未冒称远端已更新，待实际push核验。
- 新 `CF-休假前逐项验收账.md` 与212aba2d3原池机器对比：61 AB +47 CD +14 Q1/Q2=122 unique ID逐项证据与缺口，17 VERIFIED（限所述范围）、92 PARTIAL、12 BLOCKED、1 HOLD。C/D不是已收工。D只读固定e3add8713真实Host酒馆双客回环PASS，但最新鼠石权威回退FAIL；64同机near WS gap P95 134.46ms、角色149.17ms，未达100ms。四工包及G-F1–5均未齐，严禁发布。D实际已经启用C固定tavern静态合批，消费SHA 92bac7b5b；未声称D已经合入最新C的timing/队列增量。

### CF2 旧镇原支持地形冷计算移出主线程（2026-12-08）
- 原 `sampleTerrainGrid` 不变，新增同源Vite module Worker，转移 Float32 elevation / Uint8 surfaces 两个ArrayBuffer，严格尺寸/有限值验证，超时/失败终止并保原算法fallback；外部Abort不回退同步计算。原prepareLegacyTownTerrainSamples默认自动消费，IDB算法版本更新、原完整源指纹保留。D无需新Host或另建地形owner。
- 真实Chrome+Vite run-0896f959e35b48b2a0007ed5fd6f1f10 PASS，513441采样/2567205B，同步原算法、Worker、实际IDB缓存SHA全同86781fab60a8ea302f4952dd0d68afae698504efbf85bea5addaa66521fc8bde；同步952ms/心跳最大间隔952.4ms，cold worker 1036.9ms（compute993ms）/心跳最大11.6ms、105次；warm IDB21.9ms/11.6ms；Worker实际取消通过。3/3 Node cache regression、tsc/diff PASS，scratch_removed=true。详情c6-pre/c-cf2-town-terrain-worker-receipt.json。单次主线程心跳并非GPU/显示输入延迟，不缩短本次冷计算总耗时，不签G-F3。追加真实Vite production module build run-fde67ddbff3c42198b97c4fe1489c6f5 PASS，输出主module及/assets/legacy-town-terrain.worker-BhFD64Al.js，真实Chrome消费编译后worker，898.1ms compute/908ms wall，同2567205B及SHA、无404/pageerror、scratch清理。非整游戏build。D正常Host合入后需复验加载cover与实际首入。122任务状态不变。

### CF3 Q2 冷首转最新固定收件及唯一Host桥接候选（2026-12-08）
- 朋友最新 a02ce4287（3b4202d88/10f96858f 两功能提交）正常合入0abfb4f3c，92/92 Q2测试通过并推送。保持原朋友文件不重写。
- 新 public RenderPipeline.warmCoveredFirstTurn(camera,{signal,isLoadingCovered,budget,maxSteps,timeoutMs,onStep})，消费原collectSceneDrawInstances/planFirstTurnPrewarm/stepPrewarm/createGpuDrain/awaitGpuDrain；只包装原Host下一次实际render调用、同步恢复visible/cull/driver hook，不另起renderer，不另调用app.render；按帧最多2组/估算8MiB（单大组仍可超限，真实耗时记录），工作集draw集合变化/取消/guard丢失/timeout拒绝，完成分批后真实drain，原完整warmShaders帧及最后实际drain。显式候选入口，D需在真实loading/input guard下调用，失败不能冒认ready。
- 92/92 Q2，8/8公共frame-loop结构模拟/既有FrameSampler专项、tsc/diff-check PASS。结构模拟仅验证调用顺序/取消、可见性与原hook恢复，不是GPU证据。新增真实浏览器WebGL2及1080p WebGPU候选用例；受管temp admission明确BLOCKED: UNVERIFIED_SCRATCH_INVENTORY，run-2a5b725dd8f74b44b305362536ee3ade protected_or_unreadable/FileNotFoundError，D同时在飞，不清理别线或绕过保护，未跑实际浏览器、未签首次转向改善，默认旧入口不变。D已经本地正常合入前C c4091ef15（79cd5f635），本增量交审。

### CF2 公共物理热路径小改动（2026-12-08）
- SupportIndex仅在有显式source replacement的provider集合查替代，不改变source namespace/坡面/实体窄相；walkable计数随现有insert/remove lease更新，避免diagnostics逐次扫描；同一次重叠门禁共用精确脚位S查询，不跨帧缓存；DomainLoader保持未变化的门禁，按差分增删，其他owner不受影响。未改LocalWalkSim、输入、回弹、跳跃、旋转踏面、原坡道/门的几何。
- 实际旧镇原三块 36341 S/36217 walkable；3批每批2000次诊断原扫描224.4513/230.734/283.9657ms，新0.0266/0.0792/0.3049ms，中位约2913x（单CPU计数微基准，不是游戏FPS）；真实旧镇42.1m/342帧、0 blocked、二层21.4m、原墙阻挡、结束回到159/220.9/16，退出S0。100个重叠门禁结构负例同点查询100→1，当前gated chunk及独立门禁仍阻挡，无S全部拒绝。原100/100 runtime+walk、3/3新回归、tsc/diff通过。receipt c6-pre/c-cf2-support-hotpath-receipt.json。实际D Host/GPU/手机门保持原状态。

### CF2 统一 V/S/P 工作集账本热路径（2026-12-08）
- 原WorksetBudget逐次measure全租约，尤其updateStreamTick对已是current的每块setPredicted(false)反复重新全账；现用V/S/P分别按精确资源key+bytes引用计数，单次只变更本lease，已同态立即返回；同名V/S分离、不同byte冲突拒绝、PNG共享去重、旧源保护/预测chunks配额/回滚和release幂等均保留。ChunkStreamPlanner.commit直接复用原ChunkRegistry.has，不再每块重新list().some；不改hysteresis/LOD/物理/输入。
- 原17/17相关测试、5,000次随机差分操作逐项同旧全扫描账本、94块全部转预测/倒序释放逐项同账、tsc/diff通过。冻结C94/796 assets/3533实例/899 GLB依赖映射（含PNG）实际清单入账21,724,726B V+1,031,611B S；94租约20轮重复current确认，三批原1618.23/1748.55/1504.39ms，新0.506/0.3665/0.3959ms，中位4087x，纯账本微基准、非真实94同时挂载/帧率；退出0。receipt c6-pre/c-cf2-workset-hotpath-receipt.json。正式Host仍需复跑。

### CF1 原前山精确S候选补齐（2026-12-08）
- 消费原Q1固定GLB `3a816b46...` 的唯一命名子树（排除平铺重复节点），78块305630个1m顶点全部与原mountProductionRidge重跑height逐值相等；63998为捕获视觉LOD三角数，绝不以远景面代S。原网格精确导出1,403,916B（SHA 922d82cfccb2eb37440a3048e7647a4f5f461c5e56bfc65b08d447504ee27503），229581原owned cell /109619原保护cell，原226850改变顶点；两实际三角/格459162样本与原grid.heightAt逐值相等，原三路6196采样全在owned，原blocked=false复核、原Q1回执逐项相同。输出二次源重跑字节全同。新增prepareLegacyFrontRidgeSupport只收V精确pin+S SHA/长度，O(1)原三角插值和scope租约，保护格/错域/坏pin/退场均拒绝，4/4专项及tsc通过。原rearConnected/transportReady/cloudDomainReady继续false；本次未启用D实际Host，原障碍/围栏/完整路线/V准入待联合，严禁将候选S签作通行修好。详c6-pre/c-cf1-front-ridge-source-grid-receipt.json。

### CF2 真实旧镇流送报告增量计数（2026-12-08）
- DomainLoader在首次S staging结束计算walkableColliderCount，LOD复用同一S数组及计数，动态门仅原blocker-only同拓扑替换；reportChunk不再每次filter两遍全部碰撞体。hasTraversableChunkAt复用原WorldPartitionIndex的精确XY候选，仍要求同frame/room/layer、实际mounted和原S/实体阻挡判定，未改权限。原18实例36341 S固定源用真实sidecar SHA/bytes（Windows测试读取原LF）及假视觉容器挂载，旧全扫描逐项同账、LOD原S引用不变、原酒馆入口/错域/退域拒绝。2000轮旧两次filter纯扫描2119.814ms、新完整report 2.687ms；独立联合复跑2110.5931/2.2021ms。仅CPU诊断微基准（788.9x/958.4x），非GPU/实际帧率。联合110/110、tsc/diff通过；真实浏览器仍被R29残留阻塞。

### CF2 公共容器驻留计数与退场防旧句柄（2026-12-08）
- ContainerRegistry在原loaded/acquire/release/instantiate/dispose/unload/clear生命周期增量维护encoded bytes、unknown、leased containers/refs、live instances。unleased count/bytes仅作为idle真实集合的保守上界，能证明两cap均满足才跳过全扫描；否则完整原LRU/eligible条件保留，不改GPU decoded准入及纹理共享。旧entry退休后拒绝instantiate，禁止孤立旧V复活；拒负/非整数编码长度。原两个测试从直接注入私有Map改为调用实际load/acquire/instantiate，保原断言并增强clear零计数。冻结C94 796 assets/3533 placements + 1 unknown通过实际ContainerRegistry逻辑生命周期、真实PC Entity/假Asset decode，797 containers/3534 refs/3533 instances/13153880B，逐项同旧scan；物理alias、销毁/倒序释放、LRU、reset、stale、退出全0。2000次诊断三批旧39.8907/23.9542/25.738ms、新0.4375/0.1563/0.1863ms，中位138.15x（纯逻辑账、非实际GPU/FPS）。90/90、tsc/diff通过。真实浏览器仍待共享temp恢复。

### CF1/CF3 原前山78区块 V/S 同源三级LOD固定候选（2026-12-08）
- 原Q1冻结GLB唯一命名子树与原mountProductionRidge重跑全部3,361,930位置/法线/颜色/UV数值逐值相等。只复用原mesh near/far/distant index，移除未引用顶点、保持三角顺序及属性，排除重复flatten节点，原PNG 2912B唯一外部共享、原材质与nearest/repeat采样不改。78块209唯一GLB、234 LOD引用；near 239702顶点/459162三角/13446684B，far 42714/65186/2414408B，distant 41184/62126/2328724B。各LOD边界引用顶点集合与原fine相同，近景每owned cell精确两三角=229581格；原S r1 1403916B独立不受LOD影响。远景比近景减86.47%三角、82.68%编码体积，非FPS或像素验收。
- `public/models/world-v4/legacy/original-front-ridge-r1/review.json` 固定SHA b30affeb0f77c2a4b52e3c5d221cc30153525812e401d3f44ea68d8af48fb3ce /127799B；grain PNG SHA df256785b02f0eb856c5c19b4cbcfedca81b4554ab0be10811fc95bb2e550ea8。完整生成后read-only源重跑字节一致；独立GLB/PNG SHA、3559600实际输出属性、各近景三角与S mask/高度及三层边缘5/5专项通过。D消费同一ContainerRegistry load-local verifiedPins=[目标GLB,grain]、同原world ENH单位/identity transform，S共用prepareLegacyFrontRidgeSupport的per-tile provider；当前仅review固定候选，尚无正式registry/挂载许可，不可用旧proxy替代；原围栏/森林/站台/缆车和后山接缝须匹配原owner后接入并真实宿主验收。禁改历史mountAllowed=false。

### CF1 原前山运动控制器离线往返（2026-12-08）
- `tests/world-v4/legacy-front-ridge-walk.test.ts` 重建原mountProductionRidge并直接用原障碍谓词，接固定S及LocalWalkSim；真实原三路六方向全部到终点，18918帧/2232.18320398m，0阻塞、0掉落、原allowsUphill全部通过，五点支撑与中心原地形最大差0.022874m。S释放至0。原rearConnected/transportReady/cloudDomainReady=false，不是D完整Host实游或正式权限证据。联合116/116、主tsc和diff通过；122逐项账同步，原有门不扩大。R29残留仍阻塞受管浏览器，未绕过。三个功能提交73750b89f/240b23b48/53e610833已推送，运动复验与验收账同提交。

### P0-REAR 原D2四战区已开挖地形/南西路面固定选件（2026-12-08）
- 合流最新主干e87acc6cb与Q1 0e69b0b8f，0ffd146e6无冲突并已推送。原A32 joint seam + rear connector + Q1 final routes/wing owner 8/8；原E300/N668同足门口实际前后mount/certify/enter/leave通过，原connector 567.255m/7833障碍采样/保护及旧路0变化，局部earthwork最大49.4756m，保持独立互斥候选而非覆盖已冻结前山。旧原D2 southRoad.connected仍false；不将原前山回环rearConnected当作D2域接入。
- 35e0eaeb5修公共v2 triangle验证THREE Y-up/ENH H-up，水平真实tread接受、垂直墙拒绝，106/106及tsc。原错误误用原始Z轴当up，真实south-tread-001暴露。
- `tools/asset-pipeline/export-legacy/c-rear-summit-ground.mjs` 消费原createTownD2R30ProductionHost(347)、A32 south/B west/C2 east installers及原retireA31LegacySectorOverlays，直接导出最终72个near top tile（9 cut）、32 A/B原tread mesh、118359顶点/158513面。原position/normal/color及index完整，Lambert以原色/vertex-color glTF PBR近似，尚无像素签收；S sidecar为同一GLB实际三角，按原summit-local→world ENH[300,676,0]一次变换。11985原三角内部对照source surfaceAt/supportAt 0 unsupported、最大0.0000282241m；原rear band 66/66，原前条带77 missing属front owner。原场景其他props/decks/围栏/动态/upper cable未导出，本包不得作全后山准入。
- `public/models/world-v4/legacy/original-rear-ground-r1/envelope.json` SHA a0032a5e6e3fee426d9c7d026e183738e48c152434cf4d786bd99936f56640f5，registry b22f27a83f5f81c008b3f1747073e925585efb05725191cbb5518dac0e73b852，review d7e687222f8492558826f90f64b5f668113bd56c4150b3f16efa6d916f2094be；104 V +104 S，5289876B V/7210315B S，生成后独立源重跑逐字节相同。`loadOriginalRearGround`走原loadCandidateRegistry固定envelope、visualDependencies完整。`tests/world-v4/original-rear-ground.test.ts` 独立208 SHA/GLB与S所有位置/索引同值、真实DomainLoader与SupportIndex、假decode port（非GPU），104/104挂载、121接缝脚位、原山门到广场及返回704帧88m地面专项、拒前条带/错域/坏pin、退出V/S/lease/budget全0。D须待原障碍及完整选件、真正Host授权后才能开启，禁止以当前indexed-review-only候选作为默认通行。当前仍未修正式rearConnected/seamReady/domainReady或原栅栏/缆车。

### P0-REAR 原山门装饰实体/北壁真实缺陷隔离（2026-12-08）
- `c-rear-entry-northwall.mjs` 安装原A32南战区实际mountSouthEntry，核独立原建造器及实际安装group的GLB逐字节相同、原colliders/floors完全相同；固定7个原材质合批、18216顶点/9108面，190 authored blocker、0新造S。5130圆胶囊采样逐项与原谓词一致（1390阻挡）；555门洞路径采样保持清晰。原Lambert转换近似，未做GPU像素签收；原基座山门壳/站台及其他owner未接，不扩大完整实游结论。北壁实际原source index9 lookout pier在E-41.3/N1034.3地面772.857420466m高于平台底772.829651049m，原负高-0.027769417m、倒置碰撞盒；严格拒绝北壁资产，不能交换min/max冒认，记录review.northWallHold供原owner最小真实几何修补。
- 固定 `original-rear-entry-northwall-r1/envelope.json` SHA410ed7550a7d30b049ffa2b27ea973de61d735e40c65ffb4ad4db697e4581d46、review607cc810b053cc29aef5231f381d1802ead6a34effd964e43f0c7b5099d6047a；仅一个南门装饰chunk，不包含北壁。重复原导出逐字节相等。`loadOriginalRearEntry` 与 `loadOriginalRearGround` 独立固定候选可同公共loader索引、同一S lease测试105块/190 blockers/104 surfaces、门至广场双向704帧88m、121同足样本、实墙负例与退出零；V5934956B/S7225823B，假decode port非GPU；权威/entry仍false。主tsc通过。D继续使用正式Host，不得据此开门、跳过基座山门壳、前条带及其他真实障碍。

### CF2 真实后山三角S分批准备（2026-12-08）
- 复用现有beginTriangleSurfaceProvider/beginTriangleObstacleProvider，同一transform/原三角与scope，新增toSupportCollidersCooperative并由公共DomainLoader.resolveSupport消费；每次最多512面后走原yieldFrame，未完成任何S不发布，Abort检查/原V/S事务回滚/解析缓存消费者生命周期保留。同步API同builder仍保留；不是全局GPU drain或墙钟硬预算，顶点变换、JSON解析及其他工作仍可能长帧。
- 104实际后山地形/路面158513面、12238三角内部采样旧/新逐值同，244次分批yield；最大原mesh8014面。两次Node CPU观察最大单mesh同步10.87/16.13ms，分批6.75/8.64ms，含准备和GC，非配对真机帧率。真实原105资源组合试验从同一公共loader在真实tile-001分批期间abort，V/S/租约/budget归零，原目标重入通过；原88m往返/190 blocker/121落脚仍通过。联合96/96，主tsc；仍待D真实Host和受管浏览器恢复验证加载覆盖、Q2实GPU drain与并行预算，不签CF2/CF3硬门。

### P0-REAR 北壁原倒置支柱最小几何修补及独立选件（2026-12-08）
- 2a05814e6无冲突接收Q1 b581a3160（南路supportNearFeet固定patch/上缆车原源487620采样/滑翔原落点），不改Q1冻结数据和权威。北壁源仅改3行：原高角pierGround>=deckY时用deckY-.2埋入实体平台底，保平台、其他3支柱与所有攀登/围栏/天气原机制，非事后交换min/max。原南门历史HOLD回执原字节不变。北壁R2实际原88mesh/661 nodes/8032面/22原阻挡、594圆胶囊逐项原新一致；全部原碰撞盒有效、各4支柱真实几何底接地且顶接平台。修复既有北壁测试跨bundle instanceof漏检及旧离散贪心与实际插值ledges不符，改查原实际锚、插值位置/高度/最大20.5m间距及夜色可逆，不删保护断言。11/11北壁测试，不扩大旧统计。
- `original-rear-northwall-r2/envelope.json` SHA49e2ed33bc671d1a16324e34517555ff094529edd9084e09c1ea8920b7c788eb，review00e4812b68002c2851f6ba692538cc12f72a2f6a1ca3cd6e60695e6c01af4eeb；导出两次逐字节一致。新增loadOriginalRearNorthWall共享原props pin loader；原ground/entry/northwall合计106块212阻挡/104解析S，6184148B V/7227998B S，121脚位/704帧88m/取消重进/退出0不变；12/12联合及tsc/diff通过。攀登交互与观景台合法入口/可走支撑仍待，不给全域通行授权；r1历史export须用原56ef443da源码，r2用--north-wall-r2。

### P0 南路幽灵支撑差分及门禁优化取舍（2026-12-08）
- Q1 b581a3160明确旧supportNearFeet复活原未开挖raster。`rear-cut-ground-regression.test.ts`重建实际A/B/C2原host，以同一777段真实south grade profile对照固定C104 mesh S；41处原旧nearFeet取原幽灵面（最高偏0.436343556m），新精确S全777点有真实support且最大偏差0.0000305802m，41处幽灵全部拒绝，无补造平面，退出S0。未改旧3.x原host冻结源（Q1源blob/patch/缆车收件严格pin）；原Q1最小patch另候总控/原owner同步重钉，D消费新4.0 S不混挂旧raster。此为新候选消除该缺陷的独立物理证明，非正式跨域通行。
- 实验性门禁粗筛112真实registry bounds+5208点差分通过，但52,080次查询仅约1.39x微基准收益（原filter baseline非正式帧率）。按用户最少改动要求撤回本轮未提交的SupportIndex空间索引改写，保留原代码及实际边界/层域/重复ID/超大范围/回收差分回归，不因百倍目标引入低收益维护复杂度。

### P0-REAR 前山真实回环互斥选件R2（2026-12-08）
- `c-front-ridge-connector-grid.mjs`直接调用原mountProductionRidge(rearConnectorCandidate:true)，非手设flag。567.255274m实际原工程、21399>1e-5m/21402精确变化顶点、最大49.47558m（原真实大幅earthwork）；原3条路线点逐项相等、旧路/保护0变化、全部229581 owned与109619保护格mask逐字节相同，7,833路宽/原障碍/地形采样0 blocked、0源高度差，cable真实原候选仍productionReady=false。新增S 1403916B SHA5d3cfc2dcde9c7f1b54c60326181cf4b157324f92f4922b95d332d9282974818，support-review a47ec1bc199dc913173a93f9ad5dc0daff40edd81410eb80f564b8fe300d9872。
- 复用原c-front-ridge-visual.mjs增加--connector-r2，保原冻结Q1捕获/材质/PNG及原r1 78块209GLB全部原字节；R2同一78块/234 LOD refs，183复用r1、17变化块/51变化refs/35新增唯一GLB，208唯一GLB。近景459162面/13446684B，远景65186面/2414412B，distant62170面/2329960B；每级逐顶点S高度和边界index同源。原grain.png字节相同，新增路径alias仅2912B以保持每GLB相对依赖，运行loader按实际资源根绑定唯一纹理。R2 review d889624bb062244fc183e91f2eabb6e3136142110d6cc01e71b99102c97f5ef3；R1/R2/grid全量只读重跑逐字节相同。
- `loadOriginalFrontRidgeConnector`固定review/S/208 V+对应PNG闭包，不自动挂载；R1/R2共享per-tile S lease ID避免重复owner，坏pin拒绝。独立test实际读208 GLB和每条相对texture pin、459162 near triangles与全部mask同源、三层边缘一致；78个真实S tile与原ridge.blocked谓词（未迁移GPU props），原三路+回环8方向LocalWalkSim 28214帧3366.69373m、0 blocked/掉落/坡度拒绝，五点支持与中心最大0.022874m；同名R1 owner重复拒绝、退出0。R2仍indexed-review-only概念，productionRearConnected=false/transportReady=false/domainReady=false，原forest/furniture/banks/站台/门栏完整V/S尚未迁移，D不得自动启用或把原回环等同D2真实跨域。

### CF2 密集三角准备小改动及历史回归（2026-12-08）
- beginTriangleSurfaceProvider单次验证顶点及bounds，移除六份临时数组/spread参数上限；collision-sidecar每surface只校验一次不变placement，原四元数/非均匀缩放/坐标运算不变。不改移动控制器、门禁或权威。160000顶点压力输入（真实tile-005顶点复用）、真实南路旋转缩放与非法输入负例通过。104真实后山网格118359顶点、各20轮单独transform/bounds微基准三批旧346.599/343.317/345.715ms、新108.292/108.240/101.973ms，中位3.194x，非完整staging/GPU/FPS。107/107 runtime/walk/sidecar/原后山联合、tsc/diff通过。
- Q1 south-support/upper cable/practice glide/public summit route、原A32 joint seam及多层支撑联合12/12；原接缝按真实前后owner certify/enter/leave、栏杆侧仍闭、原返程及多层不瞬移通过；不替代D正式Host授权。Q1冻结旧源未写，旧源最小patch待原owner同步重钉。122项状态不扩大。

### P0 西区原围栏与井返程联合回归（2026-12-08）
- 原mountWestCraterRoad+真实铁路loop/branch+ar30SurfacePort.attach+createMountedPresenceWestWalk原谓词，不改任何源。E-70.5335167栅栏19个N样点，N157.5–160.5七个缺口双向通过；两侧12个均拒绝双向穿栏，保留原障碍。N159直线11个半米采样不支持；用0.5m四邻实际脚位搜索（每边双方原supportsStep扫掠均通过），E-4/N159→E-74/N159找到145点72m路线，途经N159.5/160绕行铁路障碍。4321个可达搜索点，未删碰撞/加平面。不等同原B浏览器失败已修，待D以该真实路径正式宿主验证。
- 西区+原首井+矿井返程+下接收室+上接收点联合6/6：原首井5040阻挡检查、32 approach、原25000ms回执；矿底到返程678帧84.009m无阻、21帧自然落地；下接收室64800源样点一致、380帧47.009m往返；上接收8064阻挡点/151原脚位/双向原owner运输拒绝错人、提前结束及重复操作。均独立原源/权威fixture，不冒认D实游。ee141c6fd密集三角提交已推送。原122项状态不扩大。

### 2026-12-09 CF3 Q2最终固定收件及真实公共帧入口消费
- 正常合流Q2 4270c3295（功能7496bb341）→16bd448c4并推送；Q2全96/96本地独立复核。D 6e7f42153已含C025f0b499。Q2 AMD780M独立GLB首次新域挂载83.3/83.4→17.1/17.4ms，加载pipeline step仍82–145ms，非实际整图。C只复用Q2模块，未重写其领地。
- 公共covered-prewarm消费stepTextureUpload，在原不渲染frameend按4纹理/估算4MiB分步，已settled跳过；纹理和draw共用原maxSteps/deadline/cover/cancel/scene守卫，原draw预算与最终真实drain保留。driver observer移src固定接口，新增各step调用类别及可选drainEachStep用于隔离积压（默认不增加每步fence等待）；不引入跨设备/场景的永久已预热缓存，不重写PlayCanvas pipeline。结构回归验证共享纹理仅一次上传、已上传跳过、texture先于draw、driver hook恢复、取消无upload及逐步drain；22/22专项、tsc/diff通过。仍需真实GPU像素与最新D入口覆盖重测。managed_temp status再次确认run-2a5b725dd8f74b44b305362536ee3ade protected_or_unreadable，未尝试新admission或删除。默认普通warmup路径不变。

### 2026-12-09 P0-REAR 原主峰/南谷/西次峰连续往返
- 新增 original-rear-hiking.test.ts，真实原D2 A/B/C2安装障碍谓词 + 固定104块精确S（不混原raster）；原34路标/4491样点主峰1120.99789m、双向证书保持。用原0.70坡度/0.25m边扫/0.27m足圈，8m离线A*提出南谷334.76357m、西坡704.36232m，末段粗网格无法直连原次峰，改0.5m局部搜索得33.65685m合法绕行至原E-550/N900/H553.46898实际地面（不手设原名义560）。三段最大坡度0.49322/0.68630/0.55294；全双向证书。原控制器不跳不传送连续35134帧4387.56128m、0 blocked/0 air、实际五点最高可用接触误差0，最大上步0.215765m<0.43，中心高度差最大0.672897m（陡坡足圈差，不等同中心抬升）。精确回E300/N668/H347，S退出0。源级实走而非正式Host/GPU/跨域授权，原障碍仍须迁移与D真实宿主复验；不改任何移动/地形源及权限。tsc/diff PASS。

### 2026-12-09 P0-REAR 前后山固定S同足联合
- original-joint-seam.test.ts：固定前山R2 78 tile S + 后山104 mesh S各自原域，原铁路/站台/云台/山门/四战区障碍与实际原preparePublicFrontCable、certifyPublicSeam重跑。297前条带+121后重叠脚位均H347，与原rear surveyedSupport逐值同；后域N665拒绝。初始闭门、缺唯一E300/N668支撑回滚闭门、完整认证开中门但侧栏仍闭；原云台survey从324/655到300/662.5、实际控制器同足走到300/668，原enterAt拒绝callback不移位、接受fixture仅切域不传送，后至300/712再返，leaveAt负例/正例同足，原路回324/655/347。1294帧161.564449m无阻无掉落、全过程H347，撤销认证恢复实体栅栏，释放全部S=0。独立原owner+精确S测试，不是D正式Host/GPU/真实缆车搭乘/服务器认证，冻结entryAllowed=false不变。

### 2026-12-09 四线并行 C1 公共 source-grid V/S 实际预算及阻挡语义
- 按总令从原C工作树快进2f70f2258→联合候选9d11f7787（祖先检查、未跟踪文件与新增路径交集为空、无在飞Codex）；已核主干7bcb16be8/Q1 95756dfaf/Q2 cd984bba8。不另重合历史分支，不写D独占文件。D 819.42m回执34/2 canonical同拒、不是单纯网络回弹，Q1负责合法旁线/局部真实路面提案。
- 原mountain route的source-grid://无byteLength，启用WorksetBudget会拒绝全部前山；修为共享真实已验pin（同一1403916B binary）精确key，跨town/mountain与LOD只记一次，固定原门栏inline S明确为obstacle-only（编入应用非额外S下载），严格校验chunk/domain/placement/pin并拒用纯障碍满足supportRequired。公共三角障碍同标志，SupportIndex不把其样本当脚点；报告区分解析障碍/可走面且每次staging只计一次。原物理、几何、授权未放宽。
- 实际固定registry/DomainLoader/SupportIndex（假V decode port）同足双域、LOD2、侧栏原谓词、低1B预算及缺pin拒绝、退场全0；113/113 runtime/walk/mounted-mountain/covered-prewarm，主tsc/diff待最终重跑。编码准入账不等于真实已预读grid CPU堆或显存；GPU/完整Host另由Q2/D复验。

### 2026-12-09 C1 前山34/2拒绝源定位与公共地形步进否决口
- D固定9d11f7787回执总819.42178m/单向6669帧1109网络样本，34上/2下拒绝；保存的20上/2下全部用原R2 SHA固定格重新计算及真实createMountedPresenceCablePolicy验证。20上违反原0.85定向坡度；2下真实高差-0.441/-0.439m超过原0.431m wire步上限；原端点最大偏差0.0113614m，不是S错位或网络独有回弹。未保留的14个拒绝坐标不能冒称逐项修完。
- 公共SupportSurfaceProvider新增可选allowsGroundStep否决口，只有已实际注册的原mounted-ridge centre S采用；按域计数无policy域不做额外索引查询，原步长、跳跃、所有其它支撑和权限原样。纯certifyOriginalRidgeGroundStep对同一R2 field依照原0.20m采样/0.85上坡/0.431 wire step规则，非授权、不产生S；真实楼梯/deck高度差>0.04及原域外交还现有规则。Q1可直接消费此纯函数预检合法旁线（须再测真实原障碍/Node/10Hz wire）；D消费C实际公共口，不改server。22/22记录拒绝一致、实际LocalWalkSim首个非法步不移动、合法原路点通过、域外与退场不误阻；191个双向原N650同足点及山门真Node接口成功，20/20专项回归。原819m路径尚未换线、34/2全程尚未闭，待Q1路面或合法旁线实际交件，禁止标零拒绝。

### 2026-12-09 C2 统一Q2覆盖预热生命周期
- 消费已固定Q2 cd984bba8 weak coverage与原texture staging，不重写Q2或Host。公共RenderPipeline.warmCoveredMountedDelta(options)复用首次预热锁/abort/真实GPU fence，避免同时调用普通warmShaders覆盖帧标志；warmCoveredFirstTurn全阶段共用原timeoutMs截止（原final full frame在后台停帧可能一直不resolve），最终frame+evidence+drain都能被destroy/owner abort/timeout取消。invalidatePrewarmCoverage在material/pass/quality改变前清掉弱身份覆盖并撤销在飞准备；不自行改画质。26/26结构专项+tsc/diff通过，新增画质变化重预热、互斥、取消恢复和无host tick最终帧超时。非真实GPU耗时结论。
- D接线：将正式transition现有runCoveredPrewarm(host.app,{...})换为render.warmCoveredMountedDelta({...同一guard/timeout/maxSteps...})；原fallback、旧V/S lease及服务器权限不动。Q2移动质量策略收到后在原pass/quality revision变更前调用render.invalidatePrewarmCoverage()；不新增第二pipeline。D拥有正常入口开关，现prewarm=covered URL限定仍未默认化，须按总令消费Q2真实同Host验收后默认启用。Q1/Q2新远端交件本次fetch仍95756dfaf/cd984bba8，未生成其重型资源或假称已收。

### C3 新旧世界公共接入事务（12-09）
`DomainLoader.indexVerifiedSelection({registry,visualDependencies,sourceGridSurfaces})` 接受已经验证的资源元数据，在全部区块身份、V闭包、S pin、源网格owner预检成功后才发布本loader的依赖覆盖；旧调用兼容。新入口不是字节核验、挂载或权限授予，实际加载仍复验。已接入现有全地下闭合准备流程。真实固定196山地区块+94地下区块（8域、899地下V闭包）同loader索引通过，场景和S为0；原山地双域实际组件挂载/LOD/退租复验通过，坏pin、错域网格、冲突旧ID、末尾错误bounds整批拒绝，重复索引无重复区块。公共130/130 PASS、锁版tsc/diff-check PASS。D接口：mountain intake成功回调将原先逐项写外部pins/surfaces再index的三步替换为`loader.indexVerifiedSelection({registry:value.registry,visualDependencies:value.pins,sourceGridSurfaces:value.surfaces})`，保留原激活与跨域授权流程；不需要改现有服务端。已确认D b9507f463消费C2公共Pipeline，设备丢失覆盖失效。Q1新交付仅原型库，落地/完整路径尚待原作者固定；Q2移动适配仍未有新提交。所有新增资源按独立pin接入，不自动开门或替换原S。

工作树决定：PlayCanvas 2.24.3从原B锁版依赖目录做本地junction复用；根tsconfig排除独立实验室tests/world-v4/space-terrain-lab，按原独立配置测试。主工程直接tsc通过，未宣称整个实验vendor类型检查或生产构建通过。保留原C长期任务池所有未闭合事项；继承AB长期任务池所有未完成项，不将表中局部验收代替任务池收工。未修改D独占Host、Network、Presence、Node或玩法文件；未写集成/发布分支、未部署、未迁移玩家存档。

### CF1｜云海台山门固定结构（4.0 候选，不开放中央门）
- 基于 C `4de841fb`。提取原 `mountRidgeCloudTerrace` 的固定左右栅栏/石柱/横梁；生产绘制与导出使用同一组作者参数。19 件为一个实色网格，228 三角形、22,948 字节；12 个作者明确标注的阻挡沿用原圆形脚位判定，其余装饰不产生额外空气墙或顶面。
- D 消费 `originalFixedTerraceFrame()` 的 chunk、surface 和 pin；仅 mountain 域随同一 V/S 区块装卸。E296.2、303.8 / N663.25 / H347 侧栏在中央门开闭时始终挡人，E300 的中央门仍由原 C2 与服务端决定。11,970 个身体边界正负例及卸载通过。原接缝 297+121 个脚位、控制器同足往返 161.56 米通过。未据此把主机跨域、A52 西区截图身份或缆车实乘标成通过。
