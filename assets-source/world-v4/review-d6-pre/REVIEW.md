# D6-pre 收件候选（仅离线）
基线 D 72c6da97a、C d10b57491、AB 1f451eec550a0904c66c263244d8f0677b934ca1。冻结 R5 唯一 selection/integrity，不改任何源 GLB、碰撞、公共核心、旧域、权限、存档、集成或发布分支。所有 D6 envelope candidateOnly=true / mountAllowed=false。90.5/100 为上轮主体自评，本轮不重新评分。

|批次|成果|状态|
|---|---|---|
|1 B02|175abf33c，c6-b02-fixed-donor.json，C6-B02.md|D 资源交付 15资产/17LOD/6门/5许可；C/AB 物理消费仍阻塞|
|2 registry|1ae5474ab，registry-candidate.json，collision-v2/，public-contract-receipt.json|22包704chunk/2529 placement/806 asset，723共享引用；144种重名共732放置限定命名空间；2529旋转、698非均匀scale验真；重复编译SHA一致；0警告|
|3 分区|747683b0c，room-streaming-candidate.json，ship-previews/|39组/321实例/19门户；最大块远景 V 21,254,632→388,180 B，98.17% 降幅；真实近景与独立S不变|
|4 动作|9a77dd70c，activities-candidate.json|6类旧协议参考、12类新语义未注册、189动态未绑定；旧权限、原星台唯一入口、五舱及封闭边界保留|
|5 联合离线验收|activity-contract-receipt.json、provider-fixtures-receipt.json、本报告|实际固定AB校验与精确几何通过；公共 provider/流送/旧域迁移/权限未准入|

## 当前真实公共缺口（交 AB/总控）
- B01：806个sidecar中47个可用现有v2表达（19纯视觉、16声明保守阻挡、9盒体阻挡、3默认关闭盒门）；265放置、563阻挡查询。759个原sidecar被真实固定AB parser拒绝，含384高度场、186精确provider、70障碍provider、52动态关闭provider、8住宅解析、59 BSP。未将这些资源伪造为无S或水平AABB。registry sidecarIndex每条保原frame/原schema/路径/hash及分类；无明示frame的原网格/BSP/门保原源坐标，不能自动猜成world或套第二次placement。C donor S已落位城local render XYZ，是独立装配特例，不复用D单屋placement。provider-fixtures给X04七段真实110m/20m坡面220近远样本，原三角面、法线、接缝及位姿。AB实现统一查询/动态/注销、真正S-only后重验。
- B02：固定donor与C引用一致；不覆盖C原楼梯/门，原C支撑54/阻挡51/6门仍由C验收。AB必须独立S-only；D侧完成不等于共同闭环。
- B03：固定legacy compiler仍拒重复assetId及根URI，生产入口不能直接消费审查envelope。D仅离线数据编译，不写第二runtime；AB消费不可变共享定义与placement唯一ID、根URI和sidecar base，保留hash、租约和候选外层准入。0 unresolved source refs。
- B04：固定AB旧sky wire范围外609个候选放置原点，Tremor 17个（不是609/17实际玩家脚位故障）；其余编码成功也不代表准入。六新落区返程[64,64]而旧[80,64]，相差16m；旧返程在新坪54..74外，候选原地形H比新坪低0.07m（未测旧正典实际支撑）。不改原点/存档/旧返程，需总控审查AB真实迁移或保留范围。原sky/未央/六域ID不替换，旧唯一星台入口不增门。
- B05：C/AB共同step/controller问题不归D修公共物理；本轮仅D现有几何与B01样件。D新房/坡不可凭离线净空即宣布控制器通过。
- B06：正式R6另令。旧大气飞行、sky雪翼、未央号三层电梯、S1/原远征转换、zodiac仅真实协议引用，不接新权限。新船驾驶、空战、停靠、门/X04/新落区均无actionId/event；新增宇宙与空战PC-only，保留旧手机玩法。189动态未授权，默认位姿不改变，Tremor、旧正典主环封闭保持。AB房室/楼层/portal工作集、独立S及视觉互斥代理需要正式host消费；没有实际FPS/显存或游戏截图，禁止宣称已挂载。

## 本轮实际回归（固定AB与真实冻结资产）
- verify-d6-contract.mjs：704/704 chunk，806/806 shared asset，2529/2529 placement，0 warnings；47 v2与265放置，563阻挡查询，闭门负例及759原解析拒绝。
- verify-d6-activities.mjs：22实际协议shape，14拒绝转换，6旧manifest定义，189动态禁用。
- verify-d6-provider-fixtures.py：7精确坡段、220近远 deck 三角面样本，6旧返程点差异。
- verify-planet-r2.py x01 x02 x03 / x04 x05 x06：384块，98304精确边界样本、26040地板/净空对、77940扫掠射线。
- verify-planet-proxies-r3.py：6父级，31651保护高程点、三个球体视觉代理两个LOD。
- verify-x04-glide-mesh-r5.py：两个LOD各4190飞行扫掠、420垂直样本、840返程支撑/净空。
- verify-fleet-r3.py、verify-station-joints-r4.py：四舰实网格登舰、两条封闭接驳廊。
- verify-canonical-joints-r4.ts：实际旧模型3261 mesh bounds，321新实例，北口封闭墙仍命中、五舱旧端口保留。
- verify-door-220-swing-r5.py：D专用R5修订住宅65°门扇39390样点无碰撞，排除铰链与上下极小边缘；非全扫掠体证明、非C固定版。
- verify-r5-district-routes.py：8条路线双LOD，10拱柱+16摆设基础；真实模型离线证据。
所有测试无正式地图/服务器挂载。此前R5住宅20栋、素材签名与旧收件继续有效；本轮未重建、未重新运行整个游戏build/check或双访客/PC/手机实机。收件为D侧准备完成，联合准入未通过。
