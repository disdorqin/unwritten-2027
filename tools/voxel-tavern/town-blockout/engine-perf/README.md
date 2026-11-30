# 独立性能引擎 v0.1｜Friend1 / lane-friend
## 候选交接
## 候选一键复核

`node tools/verify-engine-perf-candidate.mjs` 串行跑完候选的全部验收：类型检查、依赖边界、文档-证据审计、A/B/A 对照自检、全量单测、基线档案指纹核对，以及 11 个真实 WebGL 校验器（impostor 运行时/A-B、静态编译样板、体素 AO、mesh AO、lightMap、静态包城镇/区域、天空之城、地下矿区），写 `.evidence/engine-perf/candidate-verification.json`。2026-11-29 实测 **17/17 阶段通过，总耗时约 67s**（本机无头 Chrome 158，D3D11）。

`--quick` 只跑静态四阶段（约 11s）；`--only compiler-sample,sky-city` 只跑指定阶段。它只证明模块仍能在真实 WebGL 下加载并匹配自己的计数器，**不测量帧率，也不是 PF07 发布证据**。
同内容回归：`engine-perf/evidence-baseline.json` 记录每个浏览器阶段的确定性计数（draws/triangles/chunks/bytes/AO·lightMap texel 数、材质键、revision），一键复核会逐项比对并在漂移时失败。2026-11-29 实测：把 `sky-city.stats.callsBefore` 改成 999 后该阶段报 FAIL，改回 112 后 PASS。改动行为后用 `--update-baseline` 显式重录；`--no-baseline` 只跑功能检查。计时字段（bakeMs/loadMs/fetchMs）刻意不入基线。

`docs-audit` 是独立的文档-证据门禁（`tools/check-engine-perf-docs.mjs`）：59 处证据引用必须存在且非 `ok:false`；基线 11 个浏览器阶段必须与校验器定义、README 的校验器数量三方一致；交接文档 5 处本地路径与 5 个 `file.ts:line` 锚点必须仍在原位；交接文档 §1 的 19 行工包表内 61 处文件/测试/证据引用必须存在（代码路径还必须已被 Git 跟踪）；进度卡 41 个完成行共 109 处引用必须可解析；31 个记录提交必须能在仓库里解析；README 的「引擎默认值」表 4 行必须与 `assets/option-defaults.ts` 的声明逐字一致。实测两处负例都会立即 FAIL：把 README 改成「12 个真实 WebGL 校验器」、把默认值表的 `maxTriangles 60000` 改成 `50000`。

接线契约另有独立单测 `tests/town-engine-perf-handoff-contract.test.ts`（6 用例）：`createAerialInstanceBatches()` 必须提供 `{group,update,warm}` 且相机不变时重复 `update` 零上传/零重建；三个半径包经 `loadStaticPack` 解码后的 revision/统计必须与 manifest 一致，篡改魔数/版本或截断字节必须抛错；宿主 `materialFor` 覆盖的材质不得被 `dispose()` 释放；lightMap 侧车必须保留 `axis` 且轴漂移即报错；impostor manifest 的列数/瓦片/覆盖/图集文件仍满足 field 与 planner 的假设。

- 接线点、证据索引、未验清单与回退方式统一见 [`3.3-Friend1-性能引擎候选交接.md`](../../../../docs/交流区/现役/3.3-Friend1-性能引擎候选交接.md)。本 README 只记录模块行为与复现命令。
## 定位与禁止事项
同一游戏内可移植的客户端性能子系统，不是另一套地图或玩法引擎。纯核心只读描述符/typed arrays，通过adapter消费Three场景；模型、支撑、碰撞、联机由原owner保持权威。新增任何模型可注册owner/id/revision/bounds/staticGeometry/coverageRequired，无需重写核心、无需在核心列出镇名、山名或资产名。旧模型未适配时保留原渲染路径。性能引擎不会使任意复杂模型自动零成本：动态、透明、交互、骨骼等不安全合批须原样回退。现阶段不接生产viewer。
## 已建模块与扩展任务
|路径|当前实现|Friend1后续|
|---|---|---|
|index.ts|单一公开入口|版本化API，不暴露内部可变对象|
|residency.ts/core/planner.ts|距离/滞回/必保覆盖规划|移动预测、多玩家本地视角、动态预算|
|core/contracts.ts/core/registry.ts/core/engine.ts|通用描述符、端口、登记、逐帧驻留规划|增量索引/变更订阅、快照、真正流送执行器|
|cache/resource-cache.ts|字节预算、LRU、引用租约、释放|CPU/GPU分池、共享材质纹理引用、GPU上下文丢失、内存高水位|
|streaming/build-coordinator.ts|异步任务去重、取消、过期结果释放|真正Worker池、优先级更新、限并发、重试、传输所有权|
|streaming/budget-queue.ts|分片优先队列、字节/预计时间预算、实测超预算|上传切片、饥饿防护、适应帧时、任务失败恢复|
|rendering/visibility.ts|保守可见性决定|固定chunk bounds、视锥/保守遮挡，proof key含scene revision+camera epoch，转向后过期证据失效|
|rendering/batching.ts|安全合批初筛|分块几何合并、实例化、透明/交互/阴影等回退、HLOD及接缝|
|simulation/visual-scheduler.ts|纯视觉任务分频，不追赶爆发|远处粒子/动画/音效预算；权威仿真不接此调度|
|metrics/frame-profiler.ts|完整帧分位数和长帧|CPU各阶段、真实异步GPU计时、上传、缓存命中、内存、冷/热启动|
|adapters/|通用Three世界包围盒登记样例|Three GPU端口/Worker/宿主桥|
## 冻结接口与数据流
登记→按位置规划→查CPU/GPU缓存→异步构建→预算上传→替换时保留原网格→只改变可见集合→按引用释放。渲染key=(owner,id,revision,tier)，yaw绝不参与驻留/网格生成key；遮挡proof例外，需包含相机版本。BuildCoordinator共享一个Promise，调用方只能由单一协调者接收结果并转移所有权，不能多个消费者各自dispose；取消旧revision，过期/错误不替换当前可用资源。缓存put成功后获得资源所有权；失败由调用者释放；显示期间持lease，hide后释放。帧队列仅对可切割同步工作给软时限，记录不可抢占超预算；bytes是预估提交字节而非实际GPU带宽。coverageRequired仍需原始可见兜底，规划器不能凭空生成地形；任何没有ready资源的情况回退旧宿主。模型若改变revision，先准备新资源，再原子交换显示；卸载永远不影响地形support/blocked。
### 适配器示例
新资产由宿主注册如 owner=expansion, id=bridge-01, revision=git-or-content-rev, bounds=实际世界米制包围盒, staticGeometry=true, coverageRequired=false。核心无需知道bridge类型。Three adapter检查world matrix（缩放/旋转/平移）、材质状态及交互标签，拆空间块，能安全优化才使用新路径；旧资产也可逐批迁移。实际几何、LOD简化、Worker和GPU端口须Friend1实现，不把当前纯逻辑称作已运行引擎。
## 实施顺序与收工门
F0 契约冻结和CI（总控已初始化）；F1 生产浏览器真实测绘与归因；F2 Worker/缓存/预算及新增未知资产fixture；F3 Three adapter/静态合批、HLOD、遮挡；F4 视觉分频/物理查询建议（不改权威）；F5 接线候选、长帧专项、冷热/手机/全图复测。每一阶段交可运行实际模块及新增断言，不准以TODO、空函数、单元测试绿冒称生产完成。A/D2/总控单写公共宿主；F提交精确接线补丁，不直接修改其文件。
## 自动化检查
从仓库根执行：
- node tools/check-engine-perf-boundary.mjs
- node node_modules/typescript/bin/tsc -p tools/voxel-tavern/engine-perf-tsconfig.json --noEmit
- node --import tsx --test tests/town-engine-perf-*.test.ts
GitHub Actions verify-engine-perf.yml 只负责架构/功能确定性检查；共享CI runner不能证明玩家电脑FPS。核心禁止外部/adapter依赖，adapter允许three及内部接口；跨宿主访问只能由总控桥传入。静态检查不是恶意代码沙箱。
发布证据门：node --import tsx tools/check-engine-perf-release.mjs <evidence.json>。缺真实原始报告直接失败；JSON格式见下。发布门只检查声明和阈值，不能替代总控实机/视觉/碰撞及SHA审核。每个PC/真实手机、8个场景至少3个配对，>=120连续帧/arm，固定条件、交错顺序、完整长帧；不删除异常数据。60/30FPS目标约16.7/33.3ms，脚本按17/34ms容差检测，并列目标达成；转向未达到目标时至少P95下降30%才通过暂定候选门，不能标作绝对达标。实际全局发布门仍由总控决定，不自动部署。
证据schema（字段说明，非实际数据）：scope=production-browser; baselineSha/candidateSha完整40位; checks={sameContent,sameQuality,coverage,collision,interaction,multiplayer,rollback}全为true且可核；runs=[{runId,deviceClass:'pc'|'mobile-real',case:'plaza-turn'|'crater-turn'|'front-turn'|'rear-turn'|'walk-stream'|'sled'|'cable'|'cold-entry',sameConditions,hardware,viewport,dpr,quality,rawEvidence,errorCount,baseline:FrameCounters[],candidate:FrameCounters[]}]; gpuMs不支持时null。原始证据留.evidence/或审核附件，不提交巨量缓存/私密数据。CI不自动运行伪造证据，不得为了通过阈值隐藏模型、改画质、缩短路线。
## PF01 审计 v2（真实诊断）
`adapters/scene-audit.ts` 现在与编译器共用判定谓词，并解决旧统计四类缺口：

- 隐藏祖先：含不可见祖先的整棵子树单独记入 `hidden.{objects,meshes,triangles}`，不再把其中子件算成可见开销（旧做法会遇到 `visible=false` 只跳自身、祖先隐藏仍统计）。`skipInvisible:false` 才计入可见。
- 多材质：三角形按 `geometry.groups` + `drawRange` 精确分配到各材质；单材质时忽略 groups（renderer 单材质整批绘制）。不再用平均值掩盖热材质。
- 动态父级：`perfDynamic` 沿父链传递，分类为 `classification.dynamicMeshes`，并区分 `selfDynamicMeshes`。
- 零实例：`InstancedMesh.count===0` 记 `zeroInstanceMeshes`、0 三角形、不进合批候选。
- 另分类 skinned/transparent/interactive/multi-material/morph/custom-shader；每个不合格候选把首个原因经 `BatchSkip.detail` 带到规划报告，审计与编译器对 `custom-shader` 使用同一个谓词（`adapters/three-material-rules.ts`）。

真实场景证据（PC 无头 Chrome，六站点，`.evidence/engine-perf/pf01-scene-audit.json`）：

| 站点 | 可见网格 | 可见三角 | 实绘 draws | 隐藏子树网格/三角 | 静态 | Instanced | 透明 | 自定义着色器 | 零实例 | 材质 | 规划省 draws |
|---|---|---|---|---|---|---|---|---|---|---|---|
| plaza | 2126 | 2850426 | 542 | 2290 / 2811234 | 2023 | 511 | 24 | 81 | 1 | 703 | 1035 |
| craterRim | 2115 | 2682640 | 87 | 2396 / 3701330 | 2025 | 500 | 24 | 68 | 1 | 699 | 1038 |
| ridgePass | 2212 | 3021172 | 676 | 2647 / 3402556 | 2104 | 568 | 24 | 86 | 1 | 691 | 1056 |
| northForest | 2219 | 3065102 | 521 | 2797 / 4103868 | 2105 | 574 | 24 | 92 | 1 | 687 | 1053 |
| iceRink | 2256 | 2926508 | 553 | 3055 / 3863060 | 2150 | 588 | 27 | 81 | 0 | 712 | 1069 |
| station | 2306 | 3229486 | 990 | 3135 / 3805322 | 2183 | 615 | 27 | 98 | 1 | 721 | 1071 |

结论：隐藏子树约占全树一半（旧的可见统计会把它当开销，新的按未绘制单列）；可见内容里零多材质、零动态父级，但 68–98 个自定义着色器网格无法合批；站点 draws 87–990、实绘三角 1.16–2.58M，站台超原 300 draws 预算，是后续 PF04/PF05 的真实瓶颈。`dynamicMeshes===0` 说明现存门/动画不靠 `perfDynamic` 标记驱动，接线时必须补宿主标记或改用可变实例路径。

采集命令（真 WebGL，勿与其它 GPU 任务并行）：
`node --import tsx tools/verify-engine-perf-profile.mjs --audit --sites plaza,craterRim,ridgePass,northForest,iceRink,station --out .evidence/engine-perf/pf01-scene-audit.json`

## PF02-A 静态世界编译器
三层：`assets/asset-descriptor.ts`（纯核心资产契约）→`rendering/compile-plan.ts`（纯核心 CPU 规划）→`adapters/static-world-compiler.ts`（Three 真实实现）。

- 资产契约：`AssetPartDescriptor` 含 owner/domainId/spaceId/floorId/assetId/partId/geometryRev/materialRev/transformRev/三维 bounds/kind/coverageRequired/prototypeId/stateGroup/variantId/pickId/supportId/shadow 标志。`assetResourceKey` 不含相机/昼夜/状态 epoch；`assetBaseResourceKey` 不含 variant，供多态共享底座；`AssetRegistry` 维护 dirty 序列，`VariantStateTracker` 拒绝旧 sequence。
- 注册表接入：`compileStaticWorld({..., assetRegistry})` 时为每个编译 part 注册一条 `AssetPartDescriptor`（assetId = 稳定 authored path、partId = `g<groupIndex>`、geometryRev/materialRev 就是规划用的布局/材质键、transformRev = root-local 矩阵哈希、bounds = 含全部实例放置的世界包围；instance 部件补 `prototypeId`，variant 部件缺 `stateGroup` 时不注册），chunk id 改由 `assetChunk(part, cell)` 生成，`StaticCompileReport.assetsRegistered` 报注册数量。同一场景两次编译得到的 `assetResourceKey` 序列完全一致。限制：注册表只记录会进入批处理的 part；动态、拾取、交互、透明等直接走原路径的对象不注册。
- 编译规划：同空间块+同材质签名+同属性布局+同 shadow/layers/renderOrder 才成组；同 geometryId 且放置数≥2 走 InstancedMesh，否则同组多件合并；单件/不安全原样 passthrough 并记豁免原因。预算 `minMergeMembers=2, maxTrianglesPerBatch=60000, maxMembersPerBatch=4096, maxInstancesPerBatch=8192`。
- Three 编译器：`compileStaticWorld({root,...})` 遍历真实场景，烘焙 root-local 世界矩阵，按 cell/楼层/空间分 chunk；多材质按 groups 拆分；镜像固定件在合并路径翻转缠绕、实例路径豁免；每次编译输出 `StaticCompileReport`（candidates/sourceDraws/drawsAfter/savedDraws/三角/字节/豁免台账/chunks）与 `CompiledChunk`（含 `ChunkDescriptor` 可直接进 `PerfEngine`）。
- 安全边界：绝不动 `root.visible`、不删除 authoring 对象、不改碰撞/pick；`apply()` 只把被完全代理的原 mesh `layers.mask` 置 0 并记录原值，`restore()` 还原；`dispose()` 只释放自建几何；`builder()` 返回的 payload `owned:false`，淘汰只从父级移除，共享几何不释放。
- 当前限制：编译器一次性同步编译；Worker/分帧上传属于 PF03；尚未接入生产 viewer（F 只交独立开关补丁）。

验证：`node --import tsx --test tests/town-engine-perf-assets.test.ts tests/town-engine-perf-compile-plan.test.ts tests/town-engine-perf-static-compiler.test.ts`（这三个文件 36 项；全量 `tests/town-engine-perf-*.test.ts` 现为 293 项）。

### 未合批部件的资产描述（动态/交互/视觉）

`compileStaticWorld` 只登记真正进批的 part；动态门、电梯、交互道具等留在原路径的网格同样需要描述符。`describeSceneAssetParts({root, owner, domainId, spaceId?, floorId?, registry?, include?, kindOf?, isDynamic?})` 遍历场景并返回 `{parts, registeredKeys, skipped}`：

- `static` / `instance` / `rigid` 三分类：`InstancedMesh` 默认 `instance`，带动态祖先（或自身 `userData.perfDynamic=true`，本轮同时修正了编译器原先只看祖先的漏洞）默认 `rigid`，其余 `static`；
- 每个 part 带 3D 世界 bounds、`geometryRev`（与 planner 同一 `layout.key`）、`materialRev`（材质签名）、`transformRev`（root-local 矩阵哈希），共享几何/相同材质/相同变换产生相同 revision；
- part id 默认 `mesh`，多材质网格按 group 拆成 `mesh:g0`、`mesh:g1`，与该网格将来进批时的 `g<index>` 命名一致；
- 传入 `registry` 时逐条 `register()`，重复调用得到相同的 `assetPartKey`（幂等），宿主可把它与编译产物放在同一资产契约里查询；
- 不拥有几何/材质/碰撞，不改变可见性与层级；隐藏子树、`include` 拒绝、无布局（interleaved）的网格跳过并计入 `skipped`。

验证：`node --import tsx --test tests/town-engine-perf-scene-parts.test.ts`（4 用例：三分类与 3D bounds/instanced 并集、revision 稳定性、隐藏与多材质拆分、registry 集成）。

## PF02-A 联合样板（一栋建筑 + 树 + 路灯 + 动态门）

`engine-perf-demo/compiler-sample.html` + `compiler-sample.ts`：真实 three 场景（4 面墙、2 块地板、1 扇透明窗、1 组动态门、2 棵树、3 盏路灯，全部对齐 0.5m 体素格），一次性 `compileStaticWorld({ao:{occupancy,grid,minBrightness:0.45}})` 后 `apply()`。

- 结果（本机取证时数值，随驱动/可见集合有 ±1 波动）：`sourceDraws 18 → 8`（`renderer.info.render.calls` 同帧实测 18→8），合并批次 2（6 成员）、实例批次 4（10 个放置）、豁免 `pick-owner` 1 + `dynamic-ancestor` 1；被遮罩 16 个源网格；AO 烘进 2 个合并几何（1032 顶点）。
- 动态门：编译不改层级，`doorHinge.rotation.y` 在 260ms 内由 0.67 转到 0.99（动画仍在驱动），门不属于任何合并缓冲。
- 拾取窗：透明面不进批次，`userData.pickId` 保留在原 mesh 上；`restore()` 后 `layers.mask` 全恢复、代理组 detach 为空。
- AO 证据：合并几何顶点色落在 `[0.45, 1.0]`，墙角（两面墙相邻）平均 0.85，而开阔墙面顶点为 1.0（约 15% 压暗）；截图见 `.evidence/engine-perf/pf02a-compiler-sample.png`。
- 限制：本机 headless ANGLE/D3D11 下 `gl.readPixels`/`readRenderTargetPixels`/`drawImage(WebGL canvas)` 都返回全 0（Playwright 截图走合成器正常），因此 AO 用「写进 GPU 的顶点色」+ 截图作证据，不声称像素级对照；未接生产 viewer、未做 A/B 帧时间、未上真机。

验证：`node tools/verify-compiler-sample.mjs`（证据 `.evidence/engine-perf/pf02a-compiler-sample.json`）。

## PF02-B 多态与状态差异层

两层：`assets/variant-set.ts`（纯核心状态/差异）→`adapters/variant-switch.ts`（Three 实际切换）。

- `VariantSlot` 把「公共静态底座」与「离散状态」分开：`basePartIds/baseRevision` 永不属于任何变体资源；`variants[variantId]` 只列该状态独有的部件与 revision。因此状态翻转时重建键里根本没有底座部件。
- `VariantSet.apply()` 处理权威消息 `{domainId,assetId,stateGroup,stateId,sequence}`：每 slot 严格递增、旧 sequence/未知 slot/未知 variant 直接拒绝；同一状态被权威重申时返回 `changed:false` 与空差异，调用方可零工作跳过。
- 跨域与合帧语义（`tests/town-engine-perf-variant.test.ts` 新增 4 例锁定）：sequence 是**逐 slot** 的，A 域用 5 不会让 B 域的 2 变旧；`basePartIds` 永不出现在 activated/deactivated，`baseRevision` 在整条切换链上不变；同帧两次状态变更以最新 variant 为准，重放旧 sequence 被拒；未知 slot 的消息不改动任何既有 slot。
- `VariantSwitchController`：用 `ResourceCache`（租约+字节预算）、`BuildCoordinator`（同一变体并发去重）与 `ThreeRenderPort` 完成「构建→上传→warm→显示→释放旧」。变体上传后先隐藏，warm 通过且未被更新的 sequence 取代才显示；被取代的异步结果永远不会闪现，构建失败/取消保留旧状态可见。重复切换已缓存且 revision 未变的变体是 cache hit：0 build、0 upload。
- 四 fixture（真实 Three 对象与端口，见 `tests/town-engine-perf-variant.test.ts`）：同房灯开关（只建 bulb；off/on 循环命中缓存）、天空之城梦/空（共享 `sky-wall` 底座永不出现在 build 键）、矿点采集（只换 crystal/rubble，pick target 与碰撞代理节点数、父级、可见性不变）、未央号舱门（五轮开关只上传两个叶片各一次）。
- 真实端口证据（`node tools/verify-variant-switch.mjs`，`engine-perf-demo/variant-switch.html`）：共享底座 + 一个「信标柱」两态，经真实 `ThreeRenderPort` 跑权威序列 on→off→on→重放旧 sequence→未知 variant。实测 `builds 2 / uploads 2 / cacheHits 2 / switches 4`，`off#2` 与 `on#3` 均 cache hit 零重建，旧 sequence 与未知 variant 被拒且画面不动，底座颜色/可见性不变；截图 `pf02b-variant-on.png` / `pf02b-variant-off.png` 目检两态明显不同。证据 `.evidence/engine-perf/pf02b-variant-switch.json`，已入一键复核第 11 个浏览器阶段。
- 真实玩家路径的边界：F 只提供控制器与状态集，不接管权威状态、拾取、碰撞、联机；宿主把既有状态消息转成 `VariantStateMessage`，由宿主决定哪些状态组走此路径（未知模型仍走原路径）。

验证：`node --import tsx --test tests/town-engine-perf-variant.test.ts`（12 用例：8 个原 fixture + 4 个跨域/底座/合帧/未知 slot）；全量 285 用例见上。

## PF03-A 驻留零重建与持久实例缓冲

两个交付物：

- 引擎层：`PerfEngine` 对已驻留、revision 未变的静态 chunk 只做显示/隐藏；`tests/town-engine-perf-resident-turns.test.ts` 用真实帧循环证明「原地 240 帧转身 + 带内抖动」期间 `buildsCompleted/uploadsCompleted/showCount/hideCount` 全部不变（builder 1 次、port upload 1 次），跨带行走只重建 1 次，返回时最多再 1 次。
- 宿主路径：`adapters/aerial-instance-batches.ts` 是 `tools/voxel-tavern/town-blockout/town-view-batches.ts` 的持久化替换候选，公开形状同为 `{group, update, warm}`，另有 `stats()/resetStats()/dispose()/restore()`。宿主每次相机变化都会重写全部可见实例槽并把整段 `instanceMatrix` 标脏；本模块保留同样的可见性/面剔除/实例资格规则，但：
  - 容量单调增长（`MIN_CAPACITY=64`，翻倍），缩小不释放，来回转身不再因容量边界重建 `InstancedMesh`；
  - `instanceMatrix.version` 变化时按矩阵逐项比较，未变的实例对象复用身份，因此移动一个实例只脏一个槽；
  - 只写变化槽，只上传 `[minChanged,maxChanged]` 这一段的字节范围（`addUpdateRange`），同视角重复帧直接跳过、零写入零上传；
  - 源对象仅在本帧内抑制图层，`restore()/dispose()` 恢复。
- 实测（`tests/town-engine-perf-aerial-batches.test.ts`，7 用例，同场景同 360° 路径）：8 方向两轮转身里宿主 batcher 的 `setMatrixAt` 写入次数是本模块的 2 倍以上（断言 `< host/2`），本模块首个方向后 `reallocations=0/builds=0`；单实例移动只写 2 个槽（该实例的 2 个可见面），`uploadedInstances=2`。这些是 CPU 侧槽位/上传范围计数，不是 GPU 毫秒数。
- 接线方式（F 不直接改 viewer）：宿主把 `createTownViewBatches()` 换成 `createAerialInstanceBatches()`，把 `group` 挂到同一父级、在渲染前调用 `update(enabled, camera, roots)`、启动时调用 `warm(roots)`；不满足资格的对象（透明/多材质/自定义着色器/动态实例矩阵/镜像）照旧由原路径绘制。
- 坑口长帧定位结论（承接 P32 证据，未声称已修）：P32 轨迹里坑口长帧主体是首显时的变体着色器编译（`getProgramInfoLog`）与新 buffer 上传（`bufferData`），不是视角切换的实例写入；因此本模块只消掉转身重写/重传，首显编译仍须由预编译/预热路径（PF03-B/PF04）覆盖。

验证：`node --import tsx --test tests/town-engine-perf-aerial-batches.test.ts tests/town-engine-perf-resident-turns.test.ts`；全量 158 用例见上。

## PF02-C 远景多视角图集替身（R3）

三层，均可独立运行：

- 离线烘焙：`tools/build-impostor-atlas.mjs`（Playwright + 现有 Vite bake 页 `engine-perf-demo/impostor.html`/`impostor-bake.ts`）直接读取 `front-ridge-vegetation.ts` 的真实 pine/flagpine/shrub 原型几何，不重做模型。每个原型默认渲染 8 个方位（仰角 `[0]`，可传 `--elevations=-30,0,30`），用**跟随相机的视角对齐中性光**（不烘太阳方向），2px 内缩留透明保护边，打包成 `1024×128` PNG 并写出 manifest。烘焙产物在 `assets-source/impostor/front-ridge/`（`manifest.json` + 3 张图集），带源文件 revision、图集 revision、bounds、pivot、逐块覆盖率、alphaCutoff、SRGB、内存估算与所有权字段。
- 纯核心：`assets/impostor-manifest.ts` 定义 schema（`town-engine-perf/impostor-manifest@1`）、校验、图集内存账、`projectedHeightPx`（投影高度定义 LOD，不用距离）、`chooseImpostorRepresentation`（32px 进入、38.4px 退出，20% 滞回）、方位/仰角最近块、`planImpostorInstances`（豁免交互/地标、未知原型、近景、实例预算、按距离裁剪）与 `planImpostorMemory`（设备纹理尺寸/内存预算拒绝）。
- Three 适配：`adapters/impostor-render.ts` 的 `ImpostorField` 只用 `InstancedMesh` 平面 + 自定义着色器：绕 Y 轴 billboard（树保持竖直），按相机方位选列、按相机俯仰选行，`alphaTest` 裁剪，`uTint` 接受宿主昼夜亮度（图像本身不含太阳方向）。`update(camera,candidates)` 返回 `showImpostor/showMesh` 供宿主隐藏/恢复真实网格；已写入的实例槽只在位置/缩放/图块变化时重写并按 `[min,max]` 段上传，同视角重复帧零写入零上传。任一原型加载失败、超纹理上限或超内存预算即整类回退简化 3D（`failedPrototypes` 可见）。
- 安全边界：host 仍拥有真实网格、拾取、碰撞、天气与联机；可走地形/建筑内部/桥梁/重要交互不得替换为图片（manifest 与 planner 的 `exempt` 字段是宿主白名单入口）；F 不改 viewer，只给独立开关与替换点（远树按原型筛选后传 `candidates`，`showImpostor` 时把对应源对象从 3D 路径隐藏）。
- 当前限制：本轮只烘焙前山 pine/flagpine/shrub（浮庭 4 树种与其余落区未做）；图集只有单仰角，缆车/滑翔机俯视角度尚未验证；尚未接入生产 viewer，也没有真机/同画质 A/B 帧时间证据。图集 `lighting` 固定 `view-aligned-neutral`，不允许烘昼夜太阳。
- 采样实测（PC 无头 Chrome，真实 WebGL）：图集烘焙时对每个轮廓做 2px alpha 膨胀 + 颜色渗色。原因是远树在 128px 块内只有约 40px 宽，mip 平均会把 32px 块的覆盖降到 0.3 以下并整体被 `alphaTest` 裁掉（实测三棵树在 300m 处 0 像素）；膨胀后按基础层双线性采样可保留轮廓。代价是极远距离轻微闪烁，属已记录限制。
- 运行时证据：`node tools/verify-impostor-runtime.mjs`（Vite 5213 + Playwright 真实 WebGL，3 棵 120m 远树，独立 `perspective` 相机）输出 `.evidence/engine-perf/pf02c-impostor-runtime.json`：`loadedPrototypes=3`、`instances=3`、`draws=1`、`renderTriangles=6`、`programs=1`、`glError=0`、`alphaPixels=85`、第二帧 `uploads/writes` 增量 0；截图 `.evidence/engine-perf/impostor-runtime-debug.png` 可见三个独立树形轮廓。这是功能证据，不是帧率证据。
- 烘焙命令：`node tools/build-impostor-atlas.mjs --out assets-source/impostor/front-ridge`（失败 exit 1，运行时回退 3D）。验证：`node --import tsx --test tests/town-engine-perf-impostor.test.ts`（13 用例，含真实 manifest/PNG 头校验与“基础层采样”断言）；全量 `tests/town-engine-perf-*.test.ts` 171 项。

### 多视角 LOD 规划层（PF02-C 第二步）

`rendering/impostor-lod.ts` 把「前山松树/浮庭树」的远近判定做成纯函数，供真实 impostor 字段逐帧调用：

```ts
planImpostorLod(placements, camera, previousTiers, {columnsByPrototype})
```

- 每棵树只输出 `near`（保留 3D）/`impostor`（图集平面）/`culled`（背向相机）；投影高度用 manifest 冻结公式，阈值沿用 `IMPOSTOR_LOD_RULES`（32px 进入、38.4px 退出，20% 滞回）。
- 图集列由相机方位 `atan2(camera.x - tree.x, camera.z - tree.z)` 决定，列数按原型配置，未知原型回退 8 列；`byPrototype` 只含 impostor 层，可直接作为实例分组提示。
- 结果确定且可缓存：`impostorTierMemory(plan)` 产出下一帧的 `previous`，阈值抖动带内同一棵树不会反复切 3D/图片。
- 7 个单测覆盖阈值、双向滞回、背向剔除、缩放、方位列、确定性分组与记忆；该层不触 three，字段渲染/上传适配是下一步。

### 真实 WebGL 同机位 A/B（264 棵树，`?mode=baseline|hybrid`）

- `engine-perf-demo/impostor-lod.html/.ts`：同一相机/光照/画布，264 棵树（60 棵近景 25–135m、200 棵远景 152–260m、4 棵在相机背后），`baseline` 全部用简化 3D 树替身（约 72 三角/棵），`hybrid` 近景 3D、远景交给真实 `ImpostorField`。
- 实测（`node tools/verify-impostor-lod.mjs` → `.evidence/engine-perf/pf02c-impostor-lod.json`）：baseline **1 draw / 19,008 三角**；hybrid **2 draws / 3,294 三角（17.3%）**，near 42 / impostor 135 / culled 87（视野外与相机背后），滞回带内 11 棵保持原表示。
- LOD 接缝：图集按中性光烘焙、不带实时光照，harness 用 `field.setTint(2.5, 2.6, 2.3)` 对齐现场半球光强度；生产宿主需把昼夜/天气亮度作为 tint 传入（接线项，不是把太阳烘死）。
- 画质限制：13–22px 投影下 8 方位 128px 图集的树冠只有约 5px 宽，比 3D 更细、更容易闪；提高图集分辨率/角度数、或带 alpha 的过滤是后续步骤，当前**不声称与 3D 视觉等质**。

## PF04-A 体素 AO 与光照（静态烘焙）

三层，均可独立运行：

- 纯核心 `rendering/voxel-ao.ts`：占据查询（`VoxelOccupancy`/`createSetOccupancy`/`addBox`）、逐面四角 AO（两个侧面都遮挡→0，否则 `3-遮挡数`；亮度线性映射到最低 0.45）、**把 AO 纳入贪心合并键**（`voxelQuadKey`/`mergeFaceMask`，AO 不同的面不得合并）、`assertStaticBake({dynamicSun})` 在传入动态太阳时直接抛错（禁止把动态主灯烘进静态），以及 `worldToCell`/`sideNormal`/`sideTangents`。不依赖 three。
- Three 适配 `adapters/voxel-ao-bake.ts`：`bakeVertexAo(geometry, matrixWorld, {occupancy, grid, minBrightness, guards, allowPartial})` 先把几何 de-index（共享立方体角必须按面拆开，否则边界处四角互相污染），逐三角形用中心点沿法线反推 solid 格，再逐顶点按切向 du/dv 取角 AO 乘到既有顶点色；`enableBakedVertexColors` 只克隆未开顶点色的 `MeshStandardMaterial`，其他材质原样返回并由调用方计入不支持。
- 编译器 `compileStaticWorld({ ao })`：只对 merge 批烘焙并把合并几何替换为带顶点色的版本，实例批保持实时路径并计入 `report.ao.instancedSkipped`，不支持材质计入 `unsupportedMaterials`；`root.matrixWorld` 参与烘焙，材质克隆在 `dispose()` 统一释放。

边界：只处理体素占据（非体素/平滑 AO 不在本包冒充）；不烘太阳方向；不修改碰撞、拾取、联机权威与宿主 viewer；AO 是顶点色乘算，不动昼夜/天气/实时阴影。

证据：`node tools/verify-voxel-ao.mjs`（Vite 5214 + Playwright 真实 WebGL，两间相同体素房，左房烘焙 AO、右房平坦）→ `.evidence/engine-perf/pf04a-voxel-ao.json`：`ok=true`、`quads=680`、`draws=2`、`triangles=1360`、`bakeMs=4.7`、AO 房贴墙地板亮度 `188.1` vs 开阔地板 `218.84`（约 14% 变暗），平坦对照房 `219.33`/`219.33`（完全一致）、`glError=0`；截图 `.evidence/engine-perf/pf04a-voxel-ao.png`。这是功能证据，不是帧率证据。

验证：`node --import tsx --test tests/town-engine-perf-voxel-ao.test.ts` 9 用例；全量 `tests/town-engine-perf-*.test.ts` 180 项。

## PF04-B 非体素室内接触暗部（mesh AO）

- 纯核心 `rendering/hemisphere-samples.ts`：确定性 Hammersley 余弦加权半球采样（`hemisphereSamples`）、任意法线的正切基（`orthonormalBasis`）、样本旋转（`rotateSample`），无 three 依赖。
- Three 适配 `adapters/mesh-ao-bake.ts`：`bakeMeshAmbientOcclusion(mesh, {occluders, samples, radius, minBrightness, bias, multiplyExisting, maxRays})`。de-index 后在世界空间从每个顶点投 `samples` 条 `radius` 以内的短射线，把遮挡比例乘进顶点色（保留原色时可 `multiplyExisting`）；输入几何不被修改；`maxRays` 在开算前预检，避免开发期烘焙失控。**接口要求：遮挡体材质需 `side=DoubleSide`（或在射线方向朝内的封闭壳体内），否则背面三角形会被 raycast 跳过而漏遮挡**，该要求已写入文档与测试夹具。
- 适用边界：封闭静态内景（酒馆、舱室、家具）的接触暗部；不处理体素（PF04-A 已覆盖）、不烘太阳方向、不生成 lightMap 贴图、不参与动态物体/交互物/碰撞/拾取；只提供开发期离线烘焙。
- 证据：`node tools/verify-mesh-ao.mjs`（Vite 5215 + Playwright 真实 WebGL，两间相同非体素房，左房 5 个网格/2544 顶点全部烘焙、1161ms）→ `.evidence/engine-perf/pf04b-mesh-ao.json`：墙面接触暗部 `118.13` vs 墙顶 `140.33`（约 16% 变暗），地板近墙 `90.6` vs 开阔 `102.67`（约 12%），平坦对照房 `215.33/215.33` 与 `173.33/173.33`（完全一致），`glError=0`；截图 `.evidence/engine-perf/pf04b-mesh-ao.png`。这是功能证据，不是帧率证据。
- 验证：`node --import tsx --test tests/town-engine-perf-mesh-ao.test.ts` 5 用例；全量 `tests/town-engine-perf-*.test.ts` 185 项。

## PF04-B 固定室内灯 lightMap（单房间原型）

- 纯核心 `rendering/lightmap-atlas.ts`：shelf 打包（`packLightmapAtlas`，高→id 确定性排序、2px padding、溢出单列）、`lightmapUvBounds`、`planarLightmapFrame`（±x/±y/±z 的保持文字方向的正切基）、`planarLightmapUv`、侧车 `LightmapSidecar` 编解码（FNV-1a revision，房间顺序不影响哈希）与 `validateLightmapSidecar`（轴/翻转/越界/重名）。
- 适配器 `adapters/lightmap-bake.ts`：`bakeRoomLightmap({meshes, room, revision, lamp, atlasSize=256, texelsPerMetre=24, ambient=0.16, maxRays})` 只接受**单轴向平面网格**（混合轴/退化/超大面进 `unsupportedMeshes`，不进包的记 `overflow`）；逐 texel 反算世界点，灯按 `intensity/max(0.25,d²)·cos` 衰减，被 raycast 遮挡时只留环境项；写入 `uv1` 后 `applyRoomLightmap` 只克隆 `MeshStandardMaterial` 装 `lightMap`，原材质不动。烘焙后把每个矩形的边缘像素向 padding 膨胀 2 texel，避免双线性采样到中性底色形成暗缝。
- **关键坑**：three 用 `Texture.channel` 选择 UV 集合，lightMap 必须 `texture.channel = 1` 才读 `uv1`；缺省 0 会把整张图集投影到每个平面（表现为墙面出现图集矩形的斑块）。demo 已验证修复前后差异。
- 证据：`node tools/verify-mesh-lightmap.mjs`（Vite 5220 + Playwright 真实 WebGL，同房间 `?mode=realtime` 与 `?mode=baked`）→ `.evidence/engine-perf/pf04b-mesh-lightmap.json`：7 个平面全部烘焙（`rectangles=7`、`lightmappedMeshes=7`、`uv1Meshes=7`），512² 图集、32 texel/m、`texels≈136k`、`occluded≈13k`、`bakeMs≈204`；baked 模式移除点光（`pointLights=0`）且 `atlasLitTexels≈141k`、`maxChannel=255`；realtime 模式保留 1 个投影点光、无 lightMap；两模式均 `draws=7/triangles=14/glError=0`；截图 `.evidence/engine-perf/pf04b-lightmap-baked.png` 与 `pf04b-lightmap-realtime.png`（烘焙版有灯的柔光与遮挡暗部，实时版有点光高光和实时阴影）。
- 边界：只烘固定灯的直接光（含一次可见性遮挡）与环境项；太阳/昼夜/移动灯仍实时；不支持斜面/曲面/多材质；512² 图集约 1MB/房间，尚未接生产 viewer，也没有与实时路径的帧时间/同画质 A/B；不得据此声称室内光照已完成。
- 验证：`node --import tsx --test tests/town-engine-perf-lightmap-atlas.test.ts` 7 用例；全量 `tests/town-engine-perf-*.test.ts` 223 项。

## PF06 离线静态资产包（`static-pack@1`）

- 纯核心 `assets/static-pack.ts`：魔数 `TWPK`、版本 1、u32 manifest JSON 长度、4 字节对齐后的逐 chunk 数据（positions f32×3n、normals f32×3n、可选 `color` f32×3n、indices u32）；`validateStaticPack` 校验 schema/材质与 chunk id 唯一/数组长度/索引越界（循环检查，避免大数组 `Math.max(...)` 爆栈）/`byteOffset` 连续/`byteLength`/`totalBytes`/stats 一致；`encodeStaticPack`/`decodeStaticPack`（越界、magic、version 全部抛 `StaticPackError`）；`staticPackRevision` 为 FNV-1a，任何字节变化都改变 revision。
- 适配器 `adapters/static-pack-export.ts`：`exportStaticPack({compile, packId, domainId, scene, compiler, notes})` 消费已编译的 `StaticWorldCompile`，把每个 merge batch 写成一个 chunk，**跳过 InstancedMesh**（实例批次留在实时路径，计入 `skippedInstanced`），材质表按 `serializePackMaterial` 稳定键去重；先编码占位 revision，再用字节算出最终 revision 重编码。`adapters/static-pack-loader.ts`：`loadStaticPack(bytes, {materialFor})` 只解码建几何/材质，不运行静态编译器；`dispose()` 释放自建几何与未被 override 的材质。
- 规则边界：pack 只含开发期已确认稳定的静态合批几何（S0/S1），不含高精源；动态、透明、交互、自定义着色器、实例批次、带状态变体继续走原路径；碰撞/拾取/支撑使用编译前的 authoring 对象，pack 不改变权威数据；数据带 `source.scene/compiler/notes` 与 revision，宿主必须比对 revision 后才能替换。
- 构建：`node --import tsx tools/build-static-pack.mjs` → `assets-source/static-packs/town-demo.pack`、`town-demo.manifest.json`、`town-demo.source.json`（演示房间落在单个 64m 格：floor/wall 两个材质批次进 pack，三个共享几何箱走 1 个 InstancedMesh，透明窗豁免；`sourceDraws=24 → drawsAfter=4`，其中 pack 2 draw + 实例 1 + 豁免 1）。
- 证据：`node tools/verify-static-pack.mjs`（Vite 5216 + Playwright 真实 WebGL）→ `.evidence/engine-perf/pf06-static-pack.json`：`ok=true`、`loadedChunks=2`、`draws=2`、`triangles=240`、`vertices=720`、`revision=be120c85` 与 manifest 一致、`vertexColorChunks=2`（AO 顶点色随 pack 保留）、`loadMs≈60`（从 30KB 字节搭建，不再重新生成方块）、`glError=0`；截图 `.evidence/engine-perf/pf06-static-pack.png`（米色墙 + 棕色地板两种材质，证明材质签名含基色后不再被错误合并）。这是功能证据，不是帧率证据；只代表一个演示房间，未接入生产 viewer。
- 框架修正：编译材质签名新增 `color/emissive/emissiveIntensity/roughness/metalness`——此前仅按几何/贴图/状态签名，颜色不同但其余相同的材质会被合并成一个 draw 并共用首个材质外观（本 demo 墙面被染成地板色的真实缺陷）。`planCompile` 新增用例锁定该规则。
- 导出健壮性：merge 批次若源几何没有 `normal`，导出器先在**派生几何**上 `computeVertexNormals()` 再入包；区域包曾因某个合并批缺 normals 直接抛错。包格式仍要求每个 chunk 带 normals。
- 验证：`node --import tsx --test tests/town-engine-perf-static-pack.test.ts` 7 用例；全量 `tests/town-engine-perf-*.test.ts` 192 项。

## PF03-B 空闲期驻留预热（坑口长帧归因）

`.evidence/engine-perf/pf03-crater-trace.json` 把坑口首转的长帧钉在**创建期**而不是渲染期：单个 gap 1166.4 ms 的帧里 `getProgramInfoLog` 占 298.2 ms，同一次首转还有 58 次 shader 编译、29 次 link、1210 次 upload 调用和约 55 MB buffer；trace 另有一个 2099.5 ms 的帧含 692.4 ms `getProgramInfoLog`。主体是首次创建/编译，不是每帧路由开销。

冷启动 + 隔离 GPU 进程下逐个开关实测（`--sites craterRim --steps 24 --rounds 1 --cold --isolated`）：

| 配置 | firstTurn p95 | firstTurn max | repeatTurn p95 | buffers | 说明 |
| --- | --- | --- | --- | --- | --- |
| default | 82.4 ms | 1232.9 ms | 16.8 ms | 19.9 MB | 未预热 |
| noCheck | 85.1 ms | 1166.4 ms | 16.8 ms | 20.0 MB | 关掉着色器错误回读，只省 info-log，长帧没消失 |
| sweepNoCheck | 90.8 ms | 1099.7 ms | 16.8 ms | 3.1 MB | 离屏扫掠只预热已创建 buffer，不创建驻留流 |
| spinWarm | 16.8 ms | 1199.8 ms | 16.8 ms | 0.8 MB | 加载期转满一周：p95 归零但**尖峰仍在**，因为驻留流只在玩家真正移动后建 |

结论：加载期预热只覆盖「当下可见 / 离屏扫得到」的对象；坑口长帧来自**进入保留带时才创建的流**，必须在玩家到达后、真正迈步前的静止期分批创建。

`streaming/retention-warmup.ts` 是这一步的宿主无关调度器：宿主把「进入保留带会创建的流」按 id、估算字节、新程序数、距离喂进来，静止 `minIdleMs` 之后每帧 `next()` 取一批（默认 2 MiB / 2 个程序 / 6 条），创建完成后 `complete()`，失败 `fail()`，取消 `release()`；排序确定性（距离 → 优先级 → id），超大单条允许独占一帧并停止本帧，已可见的流跳过。它不建 buffer、不 import three，宿主仍是唯一所有者。

`streaming/warmup-feed.ts` 提供从驻留变化到调度器输入的纯函数契约：`deriveWarmupFeed({previous, next, streams, options, changedRevisions?})` 只在层级真正变化（或宿主显式标记 revision 变化）时产出 `RetentionSeam`，因此**纯转头不产生任何预热任务**；靠近视锥前方 `imminentDistance` 内的块获得 +1 优先级，near 层再加 `nearBonus`；输出按距离→id 排序，跨会话可复现（7 个用例覆盖转头零任务、层级变化、revision 强制、无估算跳过、距离排序、前向锥加成）。

宿主驱动：`streaming/warmup-driver.ts` 的 `RetentionWarmupDriver` 负责异步部分——同一时刻最多一个构建、`cancel()` 在玩家移动时把批次放回待办而不是显示半成品、失败批次不重试，并记录 ticks/busyTicks/warmedSeams/failedSeams/cancelledBatches/bytesWarmed/programsWarmed/msWarming 遥测；`tests/town-engine-perf-warmup-driver.test.ts` 8 用例覆盖空队列、静止门槛、成功/失败、重入阻塞、取消后重试、feed 去重与排序、可见跳过。

端到端生命周期：`tests/town-engine-perf-warmup-lifecycle.test.ts` 把“转头零任务 → 进入新带 → 静止期取一批 → 移动取消回池 → 重试/可见跳过/预算分帧”串成一条无 GPU 的完整循环（6 用例）。
宿主接线义务（未完成，属公共 viewer 候选）：在 `town-view-batches.ts` 的保留带构建处把流喂给调度器；玩家按下移动时 `release()` 未完成批次，避免在移动帧强行创建。

限制：本模块只有单元测试（8 用例），没有接真实 viewer，**没有证明长帧消失**；它只是把「20 MB / 1210 次上传 / 58 编译」摊到静止帧的机制。真机与生产接线未验。

## PF05 首轮站点证据（六个真实场景图）
### ### 喂流之后的「预热」到底做什么

`streaming/warmup-feed.ts` 决定何时、哪些流需要预热，`streaming/retention-warmup.ts` 决定每帧多少预算，`streaming/warmup-driver.ts` 负责单飞与取消；真正“预热一个 seam”的实现是 `adapters/warmup-prime.ts`：

- `collectSeamTextures(object)`：遍历材质槽（map/normalMap/roughnessMap/…/transmissionMap），按纹理对象去重——共享材质与共享图集只上传一次；
- `primeSeam(renderer, {id, object, camera}, {budgetMs, now, maxTextures})`：`renderer.compile(object, camera)` 编译程序，再对每张未上传纹理调 `renderer.initTexture`；预算在 seam 内逐张检查，超限立即停、剩余项留在队列；输出 `compiledPrograms / textures / uploadedTextures / skippedTextures / milliseconds / budgetExceeded`；
- 语义边界：**顶点/索引缓冲仍会在第一次真实绘制时上传**（three 没有公开的“只上传顶点缓冲”API）。这个模块只消除着色器编译与纹理上传，不能声称消除全部首显长帧；
- `createPrimedWarm({renderer, resolve, prime})`：把 `primeSeam` 适配成 `RetentionWarmupDriver` 的 `warm(ids)` 契约；无法解析的 seam id 视为接线错误，整批失败以便重试；
- 6 个单测（`tests/town-engine-perf-warmup-prime.test.ts`）覆盖共享纹理去重、材质数组、maxTextures 截断、程序数增量、预算中途停止、缺失 info 的 renderer。`tests/town-engine-perf-warmup-prime-driver.test.ts` 另有 4 个组合用例：喂流→队列→驱动→预热整链、最近缝先预、未知 id 失败、取消回池后重试成功。

### 进入前预热的真实结果（2026-11-29，单对抽样，不是 A/B/A）

`tools/verify-engine-perf-profile.mjs --prime-before-jump` 在跳转之前，对目标落点半径 60m 内的网格做一次真实预热：逐网格 `renderer.compile`，再经 `collectSeamTextures` + `renderer.initTexture` 上传材质纹理；加 `--prime-draw` 时还会用目的地俯视相机在 1×1 剪裁下真实绘制一次，强制顶点/索引缓冲上传。四支都只跑 `--sites craterRim --steps 16 --rounds 1 --configs default --cold --isolated`，差别只有预跳转预热方式。

| 臂 | still p95 | firstTurn p95 | firstTurn max | 预热统计 |
| --- | --- | --- | --- | --- |
| 冷启动（无预热） | 21.1ms | 45.9ms | 1099.7ms | — |
| 预跳转 compile+texture | 17.3ms | 50.0ms | 1116.4ms | 258 网格、+13 程序、48 纹理、24ms |
| 预跳转 + 整场景强制绘制 | 33.3ms | 53.4ms | 1433.0ms | 同上 + drawMs 4447ms |
| 预跳转 + 仅目标区域强制绘制 | 33.3ms | 52.4ms | 1466.4ms | 258 网格 + drawMs 535ms |

结论（负结果，不夸大）：预跳转预热只多编译 13 个程序、上传 48 张纹理。整场景强制绘制要 4.4s（把全镇压进一次 1px 绘制，连阴影贴图都算进去）；把绘制限制到目标区域后降到 535ms，但两支的坑口首转最大帧仍在 1.1–1.47s 区间，没有随预热缩小。**这证明问题不只是着色器/纹理/目标区域顶点缓冲的首显上传**——一次真实区域绘制之后长帧依旧存在，剩余成本更可能在宿主侧的区块重建/流送/GC（`gapMs` 不归属任何测量阶段），那不在 `engine-perf` 可触达的路径里。PF03-A 的驻留上传预算仍是生产侧的正确杠杆，但必须由公共 viewer 接线后做 ABBA 才能证明收益；本表是冷启动单对抽样，不是 ABBA，不构成发布证据。


### 坑口首转 A/B/A（PF03-A batcher，2026-11-29）

命令（三条臂各起一次浏览器，冷启动隔离）：

```powershell
node --import tsx tools/verify-engine-perf-profile.mjs --sites craterRim --steps 24 --rounds 1 --configs default --cold --isolated --out .evidence/engine-perf/pf03b-crater-b1.json
# 应用 docs/.../0001-viewer-aerial-batcher.patch 后再跑一次，写入 -candidate.json
# 还原 viewer.ts 后再跑一次，写入 -b2.json
node tools/compare-engine-perf.mjs --baseline .evidence/engine-perf/pf03b-crater-b1.json --baseline .evidence/engine-perf/pf03b-crater-b2.json --candidate .evidence/engine-perf/pf03b-crater-candidate.json --site craterRim --mark firstTurn --out .evidence/engine-perf/pf03b-crater-firstturn.json
```

首转窗口（marks[] 的 `firstTurn` 区间，约 60 帧/臂）：

| 臂 | 帧 | p50 | p95 | p99 | max | 长帧 |
| --- | --- | --- | --- | --- | --- | --- |
| B1 基线（冷） | 59 | 16.7 | 583.2 | 883.1 | 883.1 | 9（15.3%） |
| A 候选 batcher | 63 | 16.7 | 483.2 | 866.5 | 866.5 | 10（15.9%） |
| B2 基线（热） | 63 | 16.7 | 499.9 | 916.5 | 916.5 | 9（14.3%） |

结论：**order-confounded**（两基线 p95 漂移 16.66% > 15% 容差）；候选对首基线 -17.15%、对末基线 -3.34%，即热态下没有可证明的改善。三臂 max 都在 866–916ms，**batcher 不是坑口首转长帧的主因**；长帧仍在 PF03-B 预编译/预上传方向。证据：`.evidence/engine-perf/pf03b-crater-firstturn.json`。三条原始臂各约 440KB，未纳入 Git（按上面的命令可原样重录），只有汇总 JSON 入库。

`--mark` 依赖 profile 证据的 `runs[].scenarios[].marks[]`（记录窗口首帧）；comparison 现在按窗口边界切帧，未知 mark 直接报错，不再静默退化成整段。

### 驻留长程 soak（CPU 模拟，不是帧率）

`tests/town-engine-perf-residency-soak.test.ts` 用真实 `PerfEngine` + 假 builder/port 跑长程驻留：

- 30 个 32m 区块、200KB 几何、8 格缓存预算，连续 400 帧在近/中环游走：每帧断言 `stats.cpuBytes <= cacheBytes`，结束时一定有淘汰（证明预算真的在生效，不是无限缓存）；
- 只改一个区块的 revision：目标区块重建一次，邻居的 build 计数不变（缓存键含 revision，不做全量失效）；
- 200 帧跨区游走后 `dispose()`：`port.live` 归零、每个 decoder 资源都 dispose（`disposals === builds`），live GPU 数量的峰值远小于帧数（不随时间增长）。

边界：这是 CPU 侧生命周期证明，不含 GPU 毫秒、不替代真机或 viewer 接线后的 ABBA。

PF05 逐区证据索引（先看这张表）

| 区域 / 形态 | 证据文件 | 采集方式 | 性质 |
| --- | --- | --- | --- |
| 六个地表站点（广场/坑口/山口/北侧森林/冰湖/火车站） | `pf05-region-compile-six.json` | 整场景 `--compile` | 规划计数，不 apply |
| 区域切片（广场 60m、车站 60m、前山 90m） | `pf05-slice-*.json` | `--center/--radius` | 规划计数，不 apply |
| 火车站离线包 40/80/120m | `pf05-region-pack*.json`、`verify-static-pack-region.mjs` | 真实场景导出 → 独立页加载 | 真实 `renderer.info` 帧 |
| 四机位就地应用抽样 | `pf05-region-apply.json` | `--apply-region` 单帧 | 真实帧，结论：无收益 |
| 天空之城（full tier） | `pf05-sky-city-region.json` | 真实 `sky-city-host` 挂载 | 真实帧，calls 112→87 |
| 天空之城梦境/空城桥接 | `pf05-sky-city-region.json`（`dream` 字段）、`-dream.png` | 临时应用候选补丁 0002 | 桥接验证（非帧成本） |
| 地下矿区（第一矿） | `pf05-underground-region.json` | 真实 `underground-domain-host` 挂载 | 真实帧，calls 185→163、三角 +28.4% |

索引边界：这些都还不是 PF07 发布证据（无真机、无生产 viewer、无同画质 ABBA）；每行只能按“性质”列解读，不能把规划计数当实测帧。


`tools/verify-engine-perf-profile.mjs` 新增 `--compile` 模式（同样注入 viewer 模块作用域）：在实时 town 场景图上跑 `compileStaticWorld`，从不 `apply()`、不遮源、不渲染代理帧，统计后 `detach()+dispose()`；页面对象数编译前后不变。

```powershell
node --import tsx tools/verify-engine-perf-profile.mjs --compile --sites plaza,craterRim,ridgePass,northForest,iceRink,station --out .evidence/engine-perf/pf05-region-compile-six.json
```

| 站点 | 候选网格 | 计划前 draw | 计划后 draw | 三角面 | merge / inst 批次 | 豁免 | 编译 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 广场 | 2022 | 2125 | 1045（-50.8%） | 1,785,268 | 38 / 358 | 649 | 385 |
| 陨石坑口 | 2024 | 2114 | 1047（-50.5%） | 1,697,988 | 40 / 363 | 644 | 265 |
| 山口 | 2103 | 2211 | 1073（-51.5%） | 1,843,790 | 43 / 363 | 667 | 275 |
| 北侧森林街区 | 2104 | 2218 | 1074（-51.6%） | 1,775,102 | 41 / 360 | 673 | 280 |
| 冰湖雪球场 | 2149 | 2256 | 1089（-51.7%） | 1,802,966 | 51 / 364 | 674 | 302 |
| 火车站 | 2182 | 2305 | 1116（-51.6%） | 1,851,902 | 51 / 367 | 698 | 270 |

豁免构成（广场）：single-member 545、transparent 24、custom-shader 78、negative-determinant 1、zero-instances 1；其他站点同量级（透明 24–27、custom 65–95、single 553–574）。透明云与火山蒸汽按规则原样保留。站点数字随天气与可见集合有 ±3 draw 级波动，引用时以证据 JSON 当次为准。

`--compile` 同时会在证据里输出页面 `#jump` 选择器的全部目的地（当前 36 个，全部是镇内地表站点：广场、木屋、纪念馆、年集、游乐区、河畔/坡地街巷、冰湖、爆竹摊、森林街区、火车站、温泉、城堡、雪场、河岸、羊圈、坑口、山口/山口站、钟楼、酒馆、邮局、长殿、灯坊、集市、暖房、灯塔、舞台、镇公所）。前山/后山/地下四层/天空之城/未央号/外星落区不在这 36 个目的地里，需要各自的进入路线与世界坐标，尚未量测。

结论与限制（必须同时引用）：

1. 静态编译把真实场景的绘制提交砍半（-50.5% 至 -51.7%），但六个站点都在 1045–1116 draws / 1.70–1.85M 三角，仍高于 300 draws / 1.5M 三角预算；剩余大头是 545+ 个无法再合并的单件与 65–95 个自定义着色器网格，必须继续做 HLOD/impostor/区域拆分与材质族收敛，不能宣称达标。
2. 表内是编译器的**规划计数**（`drawsAfter`），不是 `renderer.info` 实测帧，也不是同画质帧时间对照；`apply()` 接线、同机位 A/B、真机都仍需总控联合。
3. `renderer.info.memory.geometries` 在编译前后不变，是因为派生几何从未上传/渲染；它**不能**证明「释放正确」，释放正确性只由 `dispose()` 路径的单测覆盖。
4. 编译约 265–385ms 是开发期装填成本，不是每帧成本；同一稳定内容不应每次进区重编，PF06 的 `static-pack@1` 已能把派生结果固化成文件并校验 revision。
5. 只有这六个地表站点；前山/后山/地下/天空/未央/外星未量测，`--compile` 也不能替代真机与生产 viewer 的同画质对照。

### 区域切片编译（`--center/--radius`）

`--compile` 新增 `--center <east,north> --radius <m>`：编译器只接收“世界包围盒中心落在该圆内、且三角形数不超过 `--max-triangles-per-mesh`（默认 30000）”的网格。它是把整场景计数变成逐区计数的第一层能力，**与整场景计数不可比**。

```powershell
node --import tsx tools/verify-engine-perf-profile.mjs --compile --sites station --center 526,305 --radius 60 --cell-size 32 --out .evidence/engine-perf/pf05-slice-station-r60.json
node --import tsx tools/verify-engine-perf-profile.mjs --compile --sites plaza --center 223,180 --radius 60 --cell-size 32 --out .evidence/engine-perf/pf05-slice-plaza.json
```

| 切片 | 候选网格 | chunk | 计划 draw | 三角面 | merge / inst | 豁免 | 编译 ms |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 火车站 60m | 28 | 1 | 31 → 31（0%） | 252 | 0 / 1 | 30 | 26 |
| 广场 60m | 95 | 6 | 98 → 68（-30.6%） | 281,464 | 0 / 52 | 16 | 79 |
| 前山 90m（广场落地后传送 320,700） | 37 | 3 | 38 → 32（-15.8%） | 16,770 | 2 / 5 | 25 | 25 |

前山：以 plaza 落地后 `teleport(320,700)`、半径 90m → 37 候选 / 3 chunk / 38→32（-15.8%）/ 16,770 三角 / 25ms；而 `640,800` 半径 120m 只有 4 个候选（该处没有可编译的静态件），说明“后山/最深北”目前不是可切片区。

过滤有效性用同一站点两次往返确认：半径放到 5000m 时回到 2115 候选 / 77 chunk / 2233 → 1164（-47.9%）/ 1,795,656 三角，与整场景同量级；半径 60m 时只有 28 候选。

限制（必须同时引用）：

1. 仍是**规划计数**（`drawsAfter`），不是 `renderer.info` 实测帧，也不是帧时间对照；从未 `apply()`。
2. “世界包围盒中心在圆内”是粗判据：跨边界的大网格会被整体纳入或整体排除，逐区精度受网格划分影响。
3. 地形等超大网格按 `--max-triangles-per-mesh` 排除，保留原路径，因此切片三角数不代表该机位实际可见三角。
4. 目前只有广场（223,180）与车站（526,305）两个已知中心点；其余落点坐标要先实测，不能凭空填。
5. 切片不是性能收益证明；真实帧收益/回归只有 `--apply-region` 配对或生产接线后才能下结论。

### 区域 pack 闭环（真实场景 → 字节 → 冷加载）

`--export-pack` 把某个落点周围半径内的真实静态道具从**实时 town 场景**编译并直接写成 PF06 包（`apply()` 从不调用，代理帧从不渲染，地形与超大网格按 `maxTrianglesPerMesh=30000` 故意保留原路径）：

```powershell
node --import tsx tools/verify-engine-perf-profile.mjs --sites station --export-pack assets-source/static-packs/station-120m.pack --radius 120 --center 526,305 --out .evidence/engine-perf/pf05-station-pack-120m.json
node tools/verify-static-pack-region.mjs --packs station-40m,station-80m,station-120m
```

| 半径 | 导出编译 | pack chunk | 三角面 | 包大小 | 运行时 draw | 三角面 | fetch | decode | 首帧（含编译/上传） |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 40m | 15.5 ms | 13 | 4,638 | 374,880 B | 13 | 4,638 | 17.7 ms | 4.7 ms | 83.8 ms |
| 80m | 26 ms | 36 | 22,704 | 1,588,788 B | 36 | 22,704 | 19.6 ms | 10.2 ms | 30.3 ms |
| 120m | 34 ms | 53 | 28,624 | 2,214,148 B | 47（视锥剔除） | 28,624 | 21.5 ms | 12.7 ms | 32.5 ms |

- 区域包把 `minMergeMembers` 降到 1：区域里大量道具几何/材质各自唯一，若仍按 ≥2 才合并，它们会全部走 single-member 豁免、pack 为空（这是首轮 0 chunk 的真实原因，证据里 `exempt:{"single-member":6}`）。
- `static-pack-region.html` 只从字节搭几何/材质，不导入静态编译器；`?pack=station-40m|80m|120m` 选半径，页面分别记录 fetch / decode / 首帧耗时；`window.__regionPack` 报告 revision 与 manifest 一致、`glError=0`；截图 `.evidence/engine-perf/pf05-region-pack-runtime-station-*.png`。
- 结论（实测，不夸大）：**包解决的是「场景图编译」这段成本**——离线 15.5–34ms 的编译被换成 4.7–12.7ms 的解码；但**首帧仍要 30–84ms**，那是着色器编译与几何上传（40m 包 83.8ms 就是冷着色器编译的典型长帧），与 pack 无关，正是 PF03-B 空闲预热要处理的部分。
- `?warm=1` 用 `renderer.compileAsync(scene, camera)` 在首次可见帧之前把程序编译挪进受控阶段，同一脚本逐包冷/暖各开一页：

| 半径 | 冷首帧 | 预热阶段 | 预热后首帧 | 结论 |
| --- | --- | --- | --- | --- |
| 40m | 103.8 ms | 29.2 ms | 7.2 ms | 可见卡顿降 93% |
| 80m | 29.5 ms | 17.8 ms | 10.9 ms | 已受益于前页着色器缓存 |
| 120m | 32.8 ms | 18.6 ms | 12.4 ms | 同上 |

- 该表证明「预热能把编译挪出首帧」这一 PF03-B 前提在真实 pack 上成立；但 80m/120m 的冷首帧已被 40m 页留下的驱动着色器缓存压低（与坑口 A/B 的同一漂移问题），**只有 40m 那一对是干净对照**，引用时须写明。未接生产 viewer、未接真实空闲调度。

- 限制：只做了火车站一个落点；这些包没有 AO 顶点色（导出时未提供占据网格），运行时也不应用；实例批次不进 pack；fetch 是开发服务器数据，生产应改为本地/受检资源并比对 revision 后再替换；未接生产 viewer、无同机位帧时间对照。

### 天空之城（非地表域，独立挂载）

`sky-city` 不在地表 town 场景图里：`tools/voxel-tavern/town-blockout/viewer.ts` 把它挂到独立的 `skyCityScene`（第 568–575 行，`enterSkyCity` 目前没有调用者），36 个 `#jump` 目的地全是地表站点。所以它只能从宿主入口单独取场景图：

```powershell
node tools/verify-sky-city-region.mjs
```

页面（`engine-perf-demo/sky-city-region.html`）用 `mountSkyCityHost(scene, skyCityApproachSite)` 建城、`host.update({kind:'city'}, 0)` 一次同步建完（`show('full')` 是同步循环），取 `scene.getObjectByName('sky-city-site')` 为根，`compileStaticWorld({cellSize:32, spaceId:'island'})`，用 `proxyGroupFor(cityRoot)` 承载代理（代理几何烘在根局部空间，普通 Group 会把整批画到原点），`apply()` 后**再渲染一帧**取真实 `renderer.info`，最后 restore/detach/dispose。

| 指标 | 数值 |
| --- | --- |
| 场景网格 / 候选部件 | 120 / 106 |
| chunk（32m，island 空间） | 5 |
| merge / instance 批次 | 12 / 30 |
| 遮罩源网格 | 67（另有 single-member 39、transparent 5 保持原路径） |
| 编译耗时 | 35.3 ms |
| draw calls | 112 → 87（-22.3%） |
| 三角形（实测帧） | 111,768 → 111,768（100%，无删除） |
| 账目 | 代理 79,450 + 未遮罩源 32,886 = 112,336（与 111,768 差 0.5%，来自不可见祖先） |

- 关键修复（真实 bug）：遮罩成员集合此前用「part 的 chunkId 是否出现在 chunks 里」判定，而**被豁免的 part（单件/透明/镜像实例）可能与已编译成员共用同一个 chunk**，于是被一起遮罩，几何凭空消失。天空之城首轮就是这样从 111,768 掉到 97,756 三角（缺 13,444），draw 看似降到 55 其实是删内容。现在成员集合改为 `plan.batches.memberIds` 的并集，并新增回归测试「an exempt mesh sharing a chunk with compiled members is never masked away」（static-compiler 13/13）。
- 导出 `proxyGroupFor(sourceRoot)`：`updateWorldMatrix` 后建 `matrixAutoUpdate=false`、`matrix.copy(root.matrixWorld)` 的 Group，避免代理漂移到原点（y≈750 的天空城会整批离屏）；配单测。
- 资产契约：编译前用 `describeSceneAssetParts` 把留在原路径的部件登记进同一个 registry；本场景 **111 part（static 71 / instance 40）全部注册**（`assetParts=111`、`assetRegistered=111`），验证器断言 `assetsDescribed`、`assetsRegistered`、`assetKindsCovered`（本轮新增）。
- 限制（同样必须引用）：只测 full tier、一个昼夜/天气状态的天空之城；draws 87 仍高于 300 预算（单件 39 + 透明 5 + 大量唯一材质）；未接生产 viewer、无同机位帧时间对照、无真机；天空之城内部还有动态云/瀑布等不属静态编译范围的部分。



梦境/空城桥接（需候选宿主补丁 `0002-sky-city-dream-presentation.patch`）：临时应用补丁后运行 `node tools/verify-sky-city-region.mjs --require-dream` 得到 `dreamBridge: true`，同一相机下梦境态 `calls 112→121 / triangles 111,768→112,344`，截图 `pf05-sky-city-region-dream.png`；还原补丁后再次运行为 `dream.supported=false` 且 `ok:true`，页面不会因缺少宿主 API 而失败。

边界：这只证明“真实宿主能把离散梦境态暴露给独立页面、且页面在两种宿主形态下都能工作”；**不是**状态切换的帧成本与画质对照，也**不是** viewer 已接线。宿主侧仍需总控把 `setDreamPresentation` 收入公共接口并按权威状态调用。
### 地下矿区（非地表域，认证第一矿）

地下域由 `mountUndergroundDomainHost({parent, road})` 挂载，注册依赖实时西侧坑道（`mountWestCraterRoad`）。独立 harness（`engine-perf-demo/underground-region.html`）用平坦西侧高度、`northLimit=400` 建出可注册的坑道（200 时 C2 暖光链在 rim-05 报「lacks surveyed ground」，因为坑缘环超出 north 边界），取 `host.mounted.group` 为根，并在测量前 `road.group.visible=false`，只测矿区本身：

```powershell
node tools/verify-underground-region.mjs
```

| 指标 | 数值 |
| --- | --- |
| 场景网格 / 候选部件 | 357 / 200 |
| chunk（8m，mine 空间） | 22（merge 2 / instance 97） |
| 遮罩源网格 | 169（single-member 24、transparent 5 保留原路径） |
| 编译耗时 | 55.6 ms |
| draw calls | 185 → 163（-11.9%） |
| 三角形（实测帧） | 167,536 → 215,220（**+28.4%**） |

- **这不是三角形面的胜利**：chunk 级合批把「每个网格各自视锥剔除」换成了「整块可见即整块绘制」，矿区又高度依赖共享几何实例，代理批次一旦进入视锥就画出整批实例，所以同一机位下三角面反而上升；draw 下降是真的，但必须继续做 per-cell 预算/LOD/距离裁剪才能同时压三角面。此结论与截图一起归档，不据此声称地下域达标。
- 实测踩坑：`InstancedMesh.frustumCulled=false` 会让实例批次无条件全画，矿区现场多 +61k 三角；已改回 `true`（three 会按实例矩阵算包围球）。天空之城/地下两个 harness 都不再手工关代理剔除。
- 资产契约：编译前 `describeSceneAssetParts` 登记留在原路径的部件；本场景 **205 part（static 82 / instance 123）全部注册**（`assetParts=205`、`assetRegistered=205`），验证器断言 `assetsDescribed ≥150`、`assetsRegistered`、`assetKindsCovered`。
- 限制：只测认证第一矿的单层单状态；西侧高度是平坦夹具、不是真实 town 地形；road/地形在测量中隐藏；截图只作几何目检（内部很暗）；未接生产 viewer、无同机位帧时间对照、无真机。

### 真实场景就地应用抽样（四个机位）：尚无帧收益

`tools/verify-engine-perf-profile.mjs --apply-region` 会在真实 town 场景图上就地 `apply()` 一次（`proxyGroupFor(scene)` 承载代理、半径 80m、32m 格），同一相机渲染一帧取 `renderer.info`，截「应用前/应用后」两张图，然后 `restore()`/`dispose()` 还原：

```powershell
node --import tsx tools/verify-engine-perf-profile.mjs --apply-region --sites plaza,craterRim,station,ridgePass --radius 80 --cell-size 32 --out .evidence/engine-perf/pf05-region-apply.json
```

| 机位 | draw calls | 三角形 | 遮罩源 | chunk | 编译 |
| --- | --- | --- | --- | --- | --- |
| plaza | 537 → 541 | 1,294,524 → 1,462,692（+13.0%） | 111 | 12 | 85ms |
| craterRim | 88 → 91 | 300,102 → 300,318（+0.07%） | 289 | 16 | 24ms |
| station | 980 → 977 | 2,551,016 → 2,551,016（0%） | 40 | 14 | 28ms |
| ridgePass | 648 → 649 | 1,519,262 → 1,814,090（+19.4%） | 20 | 6 | 84ms |

- 切片就地应用（plaza，`--center 223,180 --radius 60 --cell-size 32`）：calls 542 → 546、三角 1,294,524 → 1,462,692（+13.0%）、遮罩 95、6 chunk、100ms —— 与 80m 全量结论一致：缩小半径不能消除“按格整绘”造成的放大，瓶颈是剔除粒度而非半径大小。
- 三角账（报告与实际帧反推）：plaza 编译产物 282,426 三角、遮罩 111 个源网格；应用后帧多出 168,168 三角，即这些源在应用前只实际画了约 114,258 三角，合并后被整块画出 282,426，等于把可见三角放大 2.5 倍；ridgePass 编译 402,094、应用前只画约 107,266（3.7 倍）。draws 同理：报告 sourceDraws 116→86，但帧内 calls 542→546，因为被遮的 111 个源本来大多已被逐网格剔除。
- 结论更新：编译器适合**离线包/冷启动**路径（PF06 打包已证明省掉场景图编译与 4–34ms 首帧），不适合把整区在运行时直接替换；运行时替换应先做共可见性聚类/HLOD（或只替换室内这类天然整组可见的静态组），不满足时保留逐网格剔除。
- **结论：该形态的就地替换不是帧收益**。draws 只在 station 少 3 个，其余持平或 +1~+4；三角形在 plaza/ridgePass 反而 +13%/+19%，因为 32m 格代理把「逐网格视锥剔除」换成「整格可见即整格绘制」，还把被遮源中本来已剔除的成员重新画了出来。遮罩 289 个只换来 16 个 chunk 却几乎不降 draws，说明该机位主要开销并不在这些可合并网格上。
- 采用前的必要工作：per-chunk 可见性/LOD/三角形预算、把遮挡剔除与空间流送接进代理批次、以及只在「批量成员本来就都可见」的机位上替换；这些未做之前不得把 PF05 编译器称为运行时帧优化。
- 证据边界：每机位只有一对单帧（非 ABBA、非 ≥120 帧），`station-*-before/after.png` 目检几乎一致（只差 3 calls）；没有帧时间与真机，不能替代 PF07 发布证据。

## PF07 候选配置（一个可校验的统一开关面）

`candidate-profile.ts`（纯核心）把 3.3 的十项能力收进一个可检查的候选描述：`staticCompiler / variantDiff / persistentInstances / residency / voxelAo / meshAo / impostorLod / offlinePacks / retentionWarmup / lightmap`，并冻结 3.3 预算（draws ≤ 300、visible tris ≤ 1.5M、PC p95 ≤ 17ms、手机 p95 ≤ 34ms）、驻留带（128/384/1536m、滞回 32m、模拟 96m）、远景 LOD（<32px 图集、≥38.4px 回 3D，20% 滞回带）与空闲预算（8ms/片、30s 上限、每帧 2MiB/2 程序/静止 600ms）。

- `createCandidateProfile(overrides)` 只做浅合并，未覆盖的字段保持冻结默认；`validateCandidateProfile` 返回问题清单（预算非正、驻留带乱序、滞回带不足 5%、启用 impostor 却没标 `atlasRevision`、启用特性缺回退路径、证据缺 `mobile-30fps` 声明等），**问题非空即不得当作发布候选**。
- `CANDIDATE_ROLLBACKS` 为每个特性写明回退动作（图集→全 3D、区域包→进区现编、驻留预热→首入触发、AO→实时光照、实例→历史 batcher 等）；`candidateRollbackPaths` 给宿主逐条打印。
- `candidateProfileFingerprint`（FNV-1a）用于把候选配置写进证据，防止「换了配置却沿用旧证据」；`describeCandidateProfile` 输出 README/进度卡可用摘要。
- 默认档案已启用除 `meshAo/lightmap` 外的全部能力（这两项仍是独立原型），`atlasRevision` 固定为前山图集的实际源修订 `front-ridge-vegetation.ts@9527ef41593d`，重烘图集必须同步改这个字符串。
- 验证：`node --import tsx --test tests/town-engine-perf-candidate-profile.test.ts` 8 用例；全量 228/228；tsc 0；boundary PASS。限制：只是配置与校验，**没有任何真机或同机位 A/B 证据**；`PF07` 的发布门仍需 PC/手机各站点的真实证据与回退演练，`mobile-30fps` 在本机只能标未验。

### 发布门绑定候选档案

`tools/check-engine-perf-release.mjs <evidence.json> [--require-profile]` 会把证据与 `candidateProfile` 绑定，防止「换配置沿用旧证据」：

- 证据带 `candidateProfile` 时必须同时给出 `candidateProfileFingerprint`（`candidateProfileFingerprint()` 的 FNV-1a）；篡改指纹即判失败。
- 证据 `evidenceScopes` 必须覆盖档案声明的全部 scope（`pc-60fps … revision-match`）。
- 候选臂每一帧的 `draws/triangles` 必须落在档案预算内；基线臂不受此限（基线是旧构建）。
- `--require-profile` 把档案变成强制项：生产证据缺档案直接失败。
- 用例：`tests/town-engine-perf-release-gate.test.ts` 9/9（原有 4 + 新增 5：绑定通过、篡改指纹、缺档案、超预算、非法档案）；真实 PC/手机原始采集、回退演练与生产 SHA 仍由总控审核。

## A/B/A 对照结论（`compare-engine-perf.mjs`）

profile 工具只负责记录每臂的原始帧；判断「候选是否真的更快」由这个工具做，并且会拒绝把顺序当成实验：

```
node --import tsx tools/compare-engine-perf.mjs \
  --baseline .evidence/engine-perf/pf03a-batcher-baseline.json \
  --candidate .evidence/engine-perf/pf03a-batcher-candidate.json \
  --baseline .evidence/engine-perf/pf03a-batcher-baseline2.json \
  --site plaza --metric gapMs --out .evidence/engine-perf/pf03a-batcher-comparison.json
```

规则（全部有单测）：

- p95 变化在 ±5% 死区内不算赢也不算输；长帧占比上升超过 10% 时，即使 p95 变好也只判 `inconclusive`；
- 至少两个基线臂夹一个候选臂才叫 A/B/A；两个基线臂自身 p95 漂移超过 15% 直接判 `order-confounded`；
- 只有候选**同时**赢过前后两个基线臂才判 `improved`，同时输给两者才判 `regressed`；
- 结论写出 `town-engine-perf/comparison@1`，每个臂的 mean/p50/p95/p99/max/长帧数与判定理由都在里面。

首次用它复核 P32 的 batcher 实验（同一台机、同一站点、冷启动顺序 B1→A→B2）：

| 臂 | 帧数 | p95 | 长帧占比 |
| --- | --- | --- | --- |
| baseline#1（冷） | 837 | 83.3ms | 5.6% |
| candidate（补丁） | 825 | 33.3ms | 3.8% |
| baseline#2（已热） | 834 | 33.3ms | 3.6% |

结论 `order-confounded`：候选对冷基线 -60.0%，对热基线 0%，两个基线臂 p95 漂移 150.2%。这正是当时手工写下的判断，现在由门禁机械复现；`tools/check-engine-perf-abba.mjs` 把这个「必须拒绝」的已知陷阱钉死在一键复核里。

限制：只读已记录证据，不能证明浏览器跑的是期望代码；`gapMs` 受 vsync 封顶，不是 GPU 时间；本工具不做帧率达标判定。

## 引擎默认值（PF02-A）

`assets/option-defaults.ts` 把引擎各层的构造参数默认值集中成一份可检查的数据：

| 组 | 默认值 | 来源（测试对齐的真实模块） |
| --- | --- | --- |
| `cellSize` | 64m | 静态世界编译器 |
| `residency` | near 128 / middle 384 / far 1536 / hysteresis 32 / simulation 96 | `initialPerfPolicy`（`residency.ts`） |
| `compile` | minMergeMembers 2 / maxTriangles 60000 / maxMembers 4096 / maxInstances 8192 | `CompileOptions` 缺省（`rendering/compile-plan.ts`） |
| `impostor` | full 96px / impostor 32px / hysteresis 0.2 | `IMPOSTOR_LOD_RULES`（`assets/impostor-manifest.ts`） |

`defineOptionDefaults(partial)` 校验并安装会话级覆盖（浅合并到各组），非法值抛 `RangeError` 且保留旧值；`optionDefaults()` 返回冻结副本；`describeOptionDefaults()` 给出四行稳定描述，便于写进进度卡或候选档案。

这些是**代码默认值**，不读取环境变量或配置文件；生产部署要用别的数字，必须显式传参并记入候选档案。单元测试会同时读取真实模块对比，任一处单独漂移都会失败。
## 研究依据
Sodium: https://github.com/CaffeineMC/sodium/blob/dev/common/src/main/java/net/caffeinemc/mods/sodium/client/render/chunk/RenderSectionManager.java 及 ChunkBuilder、OcclusionCuller，参考队列/区块构建与异步遮挡，不复制上游代码。现有专项P32-1..5为唯一任务源；另见现役架构验收细则。
