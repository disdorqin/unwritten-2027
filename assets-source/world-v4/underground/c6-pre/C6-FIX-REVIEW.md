# C6-fix 地下最终适配与联合准入回执

## CD联合阻塞收敛与R6首件准入准备（有限收尾）

按总控 `docs/交流区/现役/4.0-CD联合阻塞收敛与R6首件准入准备令.md`，从已收件 C `ed9d4107d` 继续；不重复286路线、504非平面段全量回放，不扩图、不改公共核心。唯一registry原字节保持不变。

- [坡道端点与正典相邻层回执](ramp-endpoint-review.json)：固定AB `053d5b81f` 原场景及接口，离线实例化原层实际网格，不启动宿主。两坡四端原侧局部坐标依次N196、E1、E179、N0.5；每端3个精确横向点双侧支撑通过（12/12），另保留每端39个邻近样本（共156，含精确点）。130个相邻层有效支撑样本全部有实际下射楼板命中，109个上射命中，21个在12m范围内未命中顶面，原样保留null；相邻层原passage最小净空依次4.88/3.24/3.24/3.24m。原楼板与可视面误差保留，不将饰面当作支撑。地宫17个中心样本确认16级0.15m台阶，H=-187.6至-190m。双侧有支撑不等于跨域授权；原Float32 provider三端点漏点仍交AB。
- [五域坐标差分](domain-admission-final.json)：勇士城保留原点(318,11,-178)，范围195×104×22→316×340×32m。其余四域保留原点不能编码全部候选角点；推荐版本化wire原点而不是整体搬动真实几何。矿井(-180,-244,-128)/239×524×64；水晶(-112,-32,-95.936)/272×293×40；二矿(-20,-165,-155)/341×385×26；地宫(613,-286,-202)/275×330×23。均为待批准方案，40角点实际编解码通过、30边界外1cm拒绝、34原脚位往返（27个旧wire发生变化）、8方向坡道交接脚位编解码；误差≤0.005001m。保留world ENH checkpoint、原权限与原路线；协议按会话/域显式协商不可变版本，拒绝混用，回滚前必须经合法路径退出扩展区。未修改协议、正式存档或registry；两个水晶接缝继续拒绝。
- [矿井营地首件选择与准入清单](first-item-mine-camp.json)：从原唯一registry固定选择9块/63资产/318实例，96个V资源10,032,512B、63个S资源123,325B，资源实际SHA256及大小核对通过。原reader/SupportIndex实际消费205楼板、814阻挡盒，两条原局部往返路线0.25m采样2400/2400通过。保留四栋营地壳体及闭门、23 portal、8内部连接，6动态实例全部禁用。候选巡检起点不是合法传送入口。原首井落点(-119,189,-90)，原侧翼口(-70.626845,76.615446,-91)，12m接驳和替换块仍仅为条件候选、未纳入9块、未开旧墙。两个省略邻块的frontier须先真实封闭；未装新门禁。返程必须沿获批同一路口回到原矿井、原唯一返程井owner；原返程调用点及25s行程、原首井到达条件、0.4m水平/0.035m垂直准入守卫已登记，未启动或验证真实行程。不新造召回/井笼/事件。旧域wire负坐标、入口开墙、两frontier及活动授权仍是隔离挂载前置条件。
- 上游新进展：AB `62f29c64d` 已提交owner/dependency冲突修复，C本轮不接管其编译器，也不将先前负例标成已独立通过。D `2e131d3f0` 提供六扇原固定donor门的壁面铰链位姿差分候选；其报告仍要求门框连接及净空评审，246-1/246-3闭门网格射线尚未通过（区别于实体包络阻挡），故不升级347130b6固定donor、不修改C位姿；最终实质修复交付后仅复验受影响住宅。

三项新证据复现（从C根，依赖原Git对象及原资产）：
```sh
node --import tsx tools/asset-pipeline/import-source/underground-c6-endpoint-review.mjs
node --import tsx tools/asset-pipeline/import-source/underground-c6-domain-final.mjs
node --import tsx tools/asset-pipeline/import-source/underground-c6-first-item.mjs
node --test tests/world-v4/underground/c6-final-admission.test.mjs
```

状态：C独立有限收尾交付；原94区块冻结，首件仅选择/证据/准入方案，`candidateOnly=true`、`mountAllowed=false`。等待总控首件隔离挂载授权；不实际挂载、不合主干、不部署。D定向复验依赖实质修复，不空转。


## 最新补验：AB fb73264e8 房室/楼层作用域

AB `93a883a3f` 公布固定复验SHA `fb73264e8ae0e297b3fe50337d66d9ed42459059` 后，C独立重跑全部286条/133561帧/504非平面段、51507点平面探针、94区块编译和S-only释放。三份实际输出除引用SHA/源码哈希外与75a6f8c7e逐字段一致；保留完整旧回执、最新[差分回执](ab-room-scope-fb73264e8.json)记录新输出SHA256与复现路径，不重复提交约1MB同内容。原固定住宅220/246均选取真实已放置上下层楼板及墙体盒，在临时fixture中添加诊断roomId/layerId（不修改资源/manifest），经实际S-only解析、lease、查询及释放，几何与旧版本完全相同；上下层H=-165/-162独立命中，错room/layer/domain拒绝，匹配scope墙阻挡，非法scope拒绝，释放回0。无scope老盒仍按旧兼容规则可查询，**绝非房室/跨域授权**。AB门禁及实际房室权限、编译器两个身份负例、原Float32三端点、D门叶问题仍为明确剩余。

复现：分别用 `fb73264e8 --all`、`fb73264e8` 重跑下文walk/probe/shared三个脚本，然后 `node --import tsx tools/asset-pipeline/import-source/underground-c6-room-scope-replay.mjs`（stdout JSON）。不改变唯一候选；先前完整证据保持可读。


## 2026-12-05 续建：AB 75a6f8c7e 新稳定候选独立回验

本轮已读 Muse 新文件：项目根 `docs/交流区/现役/4.0-C6阻塞分流与D精修收件-联合准入执行令.md`、现役README及任务看板（根checkout只读）；D新参考 `bfe6d008e`。固定AB `75a6f8c7e97d08de967cb73af24d3c52c13a39df`，其中 `811a70cc3` 原世界三角面adapter、`a163ddc7e` 5cm落地接缝诊断均实测。不重生成94区块、不改变唯一registry、不复制donor二进制、不修改AB或D。

- [全路线连续回放](walk-replay-75a6f8c7e-all.json)：从原完整286条候选路线逐一以真实LocalWalkSim 60Hz连续运行，286/286通过，133561帧，504/504非平面段到达；不做段间teleport。封闭沉船门/核心门两侧有支撑仍拒绝；真实墙与上层楼板负例保持。范围是逐条候选域内路线，不等于跨域生产实游、动态门或D住宅内部通行。
- [全51507点平面探针](support-route-probe-75a6f8c7e.json)：51479通过、28静态踏面阻挡、0无S。矿11659/11661、晶324/324、河13223/13223、城12631/12657、宫13642/13642；282个35mm porch告警全部消除，28个166.67mm tread为原有静态告警子集且全路径控制器通过。原310点逐点证据保留，未删墙或碰撞。
- [新AB坡面adapter](ab-provider-replay-75a6f8c7e.json)：实际消费原 `originalWorldMesh`，明确floor mesh allow-list；空、未知、重复名称及重复mesh拒绝。原Float32 3051/3054，3个原第二段端点漏点未消失；正典双精度3054/3054。四次上下坡、错域、闭门和卸载负例通过。中心线离线测试不等于所有肋柱、顶、灯、capsule净空或原入口/返程权限。
- [新AB编译/S-only](ab-shared-replay-75a6f8c7e.json)：94/782/3513，468共享引用，105个donor S实体、54真实楼板采样、2次S fetch/0次V fetch，释放回0。**仍有两个明确公共负例失败**：依赖列表、owner单独改变均未拒绝；不授权接入。
- [固定D门叶逐角度扫掠诊断](donor-leaf-sweep.json)：从347130b6真实六个GLB读取原字节，在C已放置city local ENH转换一次（闭门实际render bounds误差≤1e-5m），按固定开门delta每1°采91个姿态，总546。使用实际门叶三角面与已放置sidecar盒的分离轴测试（2mm内缩），六门闭位0接触、六门均在旋转中接触墙体盒，具体最早角度 -15/+22/+20/+14/+24/+19°，碰撞姿态数76/69/71/77/67/72。每门原hash、world hinge、contact box索引/坐标和逐角度清单齐备。仅证明**现有S碰撞契约下不能批准原开门动作**，不是连续扫掠或静态真实网格互穿的最终证明，未测家具/其他门同时运动。不改变原donor SHA/hinge/开角、不开门、不削墙；D唯一资源owner需复核原墙/门框真实几何及原始门扫掠，AB接权威门状态和阻挡。若需升级原型由D另提交固定差分、总控批准并让C复验。
- 全地下回归 **103/103，0 fail/skip**（99原+4新）；旧已知负例依然如实保留，103不等于正式R6通过。

复现（从C根，固定Git对象可用）：
```sh
node --import tsx tools/asset-pipeline/import-source/underground-c6-walk-replay.mjs 75a6f8c7e --all
node --import tsx tools/asset-pipeline/import-source/underground-c6-probe.mjs 75a6f8c7e
node --import tsx tools/asset-pipeline/import-source/underground-c6-ab-provider-replay.mjs 75a6f8c7e
node --import tsx tools/asset-pipeline/import-source/underground-c6-ab-shared-replay.mjs 75a6f8c7e
python tools/asset-pipeline/import-source/underground-c6-donor-sweep.py
node --import tsx --test tests/world-v4/underground/*.test.*
```
门扫掠脚本只读资源并输出JSON stdout，不更新生产文件；原独立证据不覆盖。状态：**C6-B05 离线路线复验完成；B01/B02/B03/B04/B06仍需相应owner和总控准入**。候选94区块、93/100主体自评、`candidateOnly=true`、`mountAllowed=false`。C新稳定接口后已有相关复验，等D/AB实质新修复或R6另令，不重复扩图或无意义重测。

---

以下为上一轮技术收件基线（755291d17），其中99/99和37条路线均为历史阶段证据。


状态：C独立事项交付，R6正式挂载仍HOLD。内容提交 6e3ea255742e868e3ad481231a33a752099c1486，暗河几何提交 9b8cf7258f49e653f6bda3e622171bff7cc2426e。基线 d10b57491。唯一选择 [registry-candidate.json](registry-candidate.json)，candidateOnly=true / mountAllowed=false。94区块、93/100主体范围冻结；3513实例（+1真实桥接板）、782唯一资产、956 floors、7914 blockers、1698去重V/S文件、46动态候选不变。原23房室光照贴图、Meshopt、共享资源及全部闭墙/剧情门不改。禁止正式宿主挂载、修改公共核心、原域、持久存档或权限、合integration/release、部署。

## 1 C6-B05 独立修复及运动复验

[原平面探针及310逐点记录](support-route-probe.json) / [桥接板新增收据](details/river-seam/addition.json)。

原两次缺口实际为同一桥头接缝往返，river-transfer prototype (10,20,0)，assembly local (58,86.5,0)，世界 (156.888691888,-114.383716914,-140)。旧两个零宽精确接边的多边形在旋转后的边界点同时拒绝支撑，并非两块独立坍塌区域。添加真实铁质0.24m×1.8m×0.10m桥头接合板，覆盖两侧各0.12m、顶面高1mm以避免共面闪烁。仅此1静态实例，路线与原区块边界不变。联合原真实网格9810射线、375接缝射线、1320原路线采样通过。暗河13223/13223；全区51507平面点51197通过、310静态阻挡、0无S（不等于完整运动失败）。

[原1f451eec5完整控制器回放](walk-replay.json) / [新3a6cb1329回放](walk-replay-3a6cb1329.json)：310个阻挡全部可行走楼板，282个35mm门廊、28个166.67mm踏面；每点的route/segment/sample、collider ID、根因及脚高完整保留。无墙、家具、门叶参与这310个阻挡；不削减碰撞或降低门槛。两版实际LocalWalkSim以60Hz、连续输入、无段间teleport回放37条涉及路线（含504个非平面段）均37/37，22872帧每版。原门廊/楼板两体、楼梯踏面最小真实复现，封闭沉船门和地宫核心门（两侧有真实支撑）均拒绝；实际高层楼板不被低层step选择，头部碰撞及真实墙体仍拒绝。静态body probe不传入step选择，不能等价真实控制器。未宣称正式宿主、鼠标、双访客、实时网络或手机通过。

## 2 C6-B01 精确原坡与新版AB接口

[原正典坡道精确交付](ramp-provider-handoff.json) / [新AB实际provider回放](ab-provider-replay.json)。从固定原源码提取 r30LinkPassage + mountR30DepthCorridor 的真实Three三角面（含原阻挡装饰、法线、完整world ENH几何），正典参数和15个R4候选段及hash单列，未重新生成坡资产。R4 local +E与原lateral相反，横向非对称灯饰不能直接当原正典。134m/落差25m、120m/落差22.6m；各2m两端平台，3.4m宽、名义3.5m净空、原解析保守3.24m。第二段终点-187.6m，原楼梯另降2.4m。原source support3054/3054，实际网格3054下射+3054上射，端点几何射线明确向内1mm；最大误差1.45e-6m，最小实际净空3.2025m。20个原契约边界/宽度/高度/肋柱/灯具正负例通过。新版3a6cb1329实际createTriangleSurfaceProvider：原Float32网格直接查询3051/3054，3个第二段端点漏点；正典双精度平面输入3054/3054。两坡四次中心线上下坡实际LocalWalkSim全部通过；错域、显式封闭门及卸载后移动拒绝。当前只验证S面和中心线；原肋柱、墙、顶、灯具及capsule净空和原入口ready/transfer仍需AB按正典统一宿主接入，绝不以离线provider自动授权。

## 3 C6-B02 固定D收件

[固定donor核验](donor-fixed-receipt.json)，源347130b692850a2eddbf96604f6b12193d0b8faf，D交付175abf33c632a6d64f7f83ecbfd2af6377df3988。15个定义、17个LOD、48个固定Git文件逐字节验证（含五份NOTICE），6门原closed spec/hinge/open delta；不采用D后续R5母版，不复制二进制。54 floor/tread+51墙已放置城市局部XYZ只应用一次外层city→world；发现43个D组件保留源THREE非均匀scale，现显式转换ENH顺序（不重复屋体变换）。旧C楼梯射线收据保留，未宣称旧D门扫掠已通过。新AB bcc1ed2d3 S-only实际lease见 [共享编译/S-only回执](ab-shared-replay.json)：105个实体，54 floor中心查询，错域拒绝，重复租约拒绝，单屋释放不移除另一屋，全释放回0，2次sidecar fetch、0次视觉fetch。原6门的实际状态owner、门扫掠、旧宿主接入仍待授权。

## 4 C6-B03 最新AB公共编译

固定 bcc1ed2d3aad8150ca7c542cc9fae365deeab692 实际buildCompiledRegistry编译全94个真chunk、782唯一asset、3513实例，468共享引用去重。根URI安全检查及revision冲突负例通过。没有提交第二套可挂载registry，仅derived digest与计数。**公共缺口**：实际同ID仅依赖列表变更、仅owner变更两种负例都被错误接受。当前C manifest原定义一致，C自身校验及依赖hash保留；AB必须将依赖及owner纳入不可变身份拒绝，或给出等价外部校验。没有替AB改代码。新提交相对3a6cb1329的support.ts与walk-sim.ts Git内容一致，之前两坡及路线复验适用。

## 5 C6-B04 原域、网络帧及存档保护

[真实旧位置及域差分](domain-origin-diff.json)，34个原脚位在原注册域和候选域均可编码；使用实际worldFootToPresenceLocal及12-byte协议 round-trip，误差每轴≤0.005001m；27个样例网络帧字节随候选原点变化。旧持久GuestCheckpoint.foot是真实world ENH metre/yaw，server restore才编码网络厘米。不要因原点变化重写持久checkpoint。未读取真实用户存档，仅原正典脚位构造的fixture。五域新范围覆盖、每块越界、路线点越界及原域重叠差分齐备。勇士城可优先保留旧origin[318,11,-178]，只提出正向extent[316,340,32]，其他四域候选低于旧origin（mine N -312.004m，crystal E -101.456m/N -65.384m，mine-2 N -193.695m，palace N -254.011m），无符号厘米不能以增加正向宽深解决。未批准迁移/新增域，原墙/两条晶洞seam/剧情门仍关闭，存档、权限、旧位置及返程保护不变；先由总控批准原点保留方案或版本化协议/布局选择，再单独验收备份和回滚。原AABB/候选AABB overlap不产生域权限。

## 最终准入状态与复现

完整地下离线回归99/99（92原+7新，含保留已知AB负例）。源几何、控制器、provider、编译器、S-only均为实际离线调用，非新物理引擎。C独立修复已经收束，剩余公共缺口/审批如下：
- AB编译器依赖/owner冲突拒绝；
- 坡道正式净空/capsule、房室/active域/S readiness、真实原入口和返程、失载、跨域授权；
- D固定原门扫掠、状态与权威绑定；固定二进制按原URI由D交付；
- 原域/协议版本与回滚、真实旧存档恢复验收（不直接改存档）；
- R6正式总控逐域授权与G1/G2、双访客真实输入/PC手机性能等验收。

复现（C根，固定AB/D Git对象、Python/Node依赖已安装）：
```sh
node --import tsx tools/asset-pipeline/import-source/underground-c6-pre.mjs
node --import tsx tools/asset-pipeline/import-source/underground-c6-probe.mjs
node --import tsx tools/asset-pipeline/import-source/underground-c6-walk-replay.mjs
node --import tsx tools/asset-pipeline/import-source/underground-c6-walk-replay.mjs 3a6cb1329
node --import tsx tools/asset-pipeline/import-source/underground-c6-ramp-handoff.mjs
node --import tsx tools/asset-pipeline/import-source/underground-c6-ab-provider-replay.mjs
node --import tsx tools/asset-pipeline/import-source/underground-c6-donor-verify.mjs
node --import tsx tools/asset-pipeline/import-source/underground-c6-domain-diff.mjs
node --import tsx tools/asset-pipeline/import-source/underground-c6-ab-shared-replay.mjs
node --import tsx --test tests/world-v4/underground/*.test.*
```
桥接板仅需要单独重建时运行 underground-c6-detail.py river-seam。不要重新生成原资源库。停止扩图，等待总控R6另令。
