# C6-fix 地下最终适配与联合准入回执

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
