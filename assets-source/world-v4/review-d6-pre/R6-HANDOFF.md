# D6 → R6 联合阻塞收敛与首件准入交接
状态：四批离线交付完成，联合准入 HOLD。candidateOnly=true，mountAllowed=false。基线 D 8a2d71654。原 R5 冻结选件、704 分片、806 资产、2529 放置、旧注册表及原权限均不修改。本轮仅新增审查证据与定向测试，不改原 GLB、不重复建模、不合 integration/release。

指定《4.0-CD联合阻塞收敛与R6首件准入准备令.md》在 D 工作树、当前已核验 integration/AB/C 提交和可检索 git 历史中未找到；依总控本次消息的四批明确授权施工，不推断额外权限。

## 1. C 固定 donor 六扇门（2e131d3f0）
- 固定来源 347130b692850a2eddbf96604f6b12193d0b8faf；C 扫掠与已放置 S 来源 ed9d4107。原 donor 原封保留，不使用 D 八栋母版替换。
- 原实网格在 11/17/16/11/18/15° 即出现相交，先于原 C 碰撞盒。修订仅提供独立门轴/门叶位姿：两外门移至墙面 0.28m，四内门 0.12m，三扇反向开门。91 个角度与 12 高度采样、原墙体三维 SAT 盒回验，六门候选均通过；独立实测门叶包络的闭门阻挡 54/54。未缩减墙体盒。
- r6-fixed-donor-leaf-diagnosis.json 含 closedTransform / openDeltaRadians / candidateLeafCollisionLocalENH 等输入。两扇原网格局部射线穿透、铰轴距实体墙约 2–5cm，实体铰链安装件、完整 CCD、组合开合及权限仍待 C/AB。此证据是位姿候选，不是已经接入的修复。
- 定向复现：python tests/world-v4/sky/diagnose-c-fixed-donor-leaves-r6.py

## 2. 剩余 175 份 sidecar 真实源数据（7c06e38d9）
|类别|唯一资产|关联放置|原源网格三角面（非 S 数量）|
|---|---:|---:|---:|
|精确支撑|14|249|575740|
|障碍|50|1184|273047|
|动态关闭|52|136|10956|
|BSP|59|59|371637|
|合计|175|1628|1231380|

r6-provider-exact.json、r6-provider-obstacle.json、r6-provider-dynamic-{0-20,20-40,40-52}.json、r6-provider-bsp-{0-20,20-40,40-59}.json 是真实源输入及选择器，保留源 SHA、源变换与既有索引；九项低层支撑子集匹配实际网格顶点（误差小于 2e-5m），五项精确适配器保留状态条件。BSP 29860 平面、6203 凸刷（6170 world）、22 models、95 支撑 cell、4279 nodes、4314 leaves、1668 机舱甲板三角均来自原源数据，两个不可见 brush model 8/9 不丢弃。BSP 绝对源平面只应用外层 assembly 一次，动态只加 motion delta，禁止再叠 GLB 原点。不能把所有网格三角当作可走 S，不能用包围盒代替真实障碍或忽略不可见刷。
- 输入已备齐 175/175；不是 AB 公共 provider 运行验收 175/175。原 631 项已有某类公共接口证据（含明确纯视觉）保持原口径。
- 定向复现：python tests/world-v4/sky/build-r6-remaining-provider-packet.py；按脚本参数分段输出。

## 3. 六域返程（3349fe438）
原六域合法返程 [E80,N64] 保留，原支撑与坐标 roundtrip 6/6。Goal-A 四域真实旧支撑/阻挡/候选返程 intent；Garden 两域原地形、原 POI/浮岛实际支撑与阻挡（非完整正式 host）。旧直线 5/6；浮岛门柱真实阻挡，绕 [64,64]→[64,66]→[80,66]→[80,64] 的 20m 路径，203 样本通过。
新候选六条 16m 接续带实际近景 GLB 的三列支撑 2898/2898、净空 2898/2898、双向扫掠 17280/17280，最大台阶 0.07m。新旧同 E80/N64 的 H 差 15.43–66.25m，不能把新高度写入旧返程，不能原地迁移旧入口。原域和新候选分开等批准。
- r6-old-return-receipt.json、r6-old-return-isles-detour.json、r6-candidate-return-strip.json
- node --import tsx tests/world-v4/sky/verify-r6-old-return.mjs
- python tests/world-v4/sky/verify-r6-candidate-return-strip.py

## 4. 两个最小首件（b6216e2cb）
r6-first-piece-sky.json：完整 main-island-r2-1-0-0 + sky-v4-annex-0-0，112 放置，25/89 两套 D 自有住宅（25 个原房室、18 门），主岛支撑、8m 实桥与住宅分片地面。整屋外壳、窗、家具、门、楼层 S 保持闭合；所有开口保持原数据，动态门禁用，未装邻区不得穿越。旧 sky 坐标可编码。近景 V 磁盘依赖 8722544 B，不是显存。源住宅街区要求与主岛及功能附岛原子替换，故此小样仅供离线首件，不单独替换旧城。
r6-first-piece-station.json：sealed-canonical-approach / deck--6 / expedition-outfit / expedition-outfit-airlock / port-common 五组 35 放置；另列 7 个未装邻区的原闭门叶依赖。远征舰 exterior/corridor/habitat/cockpit 四组作为 deferred 精确目标，far/near 互斥（307089 / 22185215 B 单舰 V 磁盘依赖），不递归 P，不提前加载全舰。独立 S 引用不因 V 变化卸载。核心 V 2890625 B。旧 weiyang-hub 坐标可编码；保留 canonical 原墙及 R4 cap、Tremor 原墙与 cap、原五舱与星台唯一入口，全部原门户关闭。压力互锁仍 unbound。
r6-first-piece-admission.json：源输入与 138 个资源文件哈希索引，全部原门户关闭与原星台引用。首件复验通过：node --import tsx tests/world-v4/sky/build-r6-first-piece.mjs --verify-receipts。该脚本只做装配闭合、源哈希、门状态、依赖和坐标回验，不声称真实场景物理、多人或房室流送已接线。

## 下游消费顺序
C 优先消费 6 门独立位姿候选并核验实体铰链、完整门扫掠/封闭阻挡，原固定版本不动。AB 消费 175 源记录，接公共精确障碍、凸刷、动态 S/授权以及 room/portal/S-only 工作集；保留原共享定义冲突负例。总控决定旧返程和首件逐域准入，实际 host 安装、合法入口、双访客、PC/手机性能门槛不降低。禁止直接挂载 candidate envelope、打开旧封闭边界或改任何旧权限。
