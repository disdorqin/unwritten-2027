# D-P01 三源融合住宅街 · 离线首件交付（2026-12-04）

工作树 window-d；基线 53992122f72afcbb0922f275f969bb5f4e229fbf；A 契约只读 d4eea5d496f38441581e8b7d57a69713932eae84。无正式引擎、网络、旧岛或发布分支改动。

## 给 C：可直接按本分支 SHA 收件的共用原型
- prototypes.json：8 栋同源可进入两层建筑（25/89/105/106/220/246/255/257）、72 个房间、48 个独立门叶、6 个 CC0 家具原型、1 个 IRCSS 窗原型、2 个远景 IRCSS 外壳候选、街道与独立支撑台。全部 67 个资产；请引用资产 ID 而非复制二进制。房屋 105/106 是原相邻地块的联合街区样件。选定 placement 是离线候选，不是新权威锚。
- 各 house-*/assembly.json：实际部件实例、入口中心为局部原点、ENH 位置及 PlayCanvas 四元数/scale；support.json 是源规划墙、房室、开洞、楼板孔、楼梯 18 级实际踏面、门绑定、家具足迹，不以模型 AABB 作支撑。dwelling.json / openings.json / plan.svg 保留原生成数据。
- street-p01.chunk.json：现有 sky 域候选清单，21 个资产/77 实例，独立 podium/3.5m 原街线。没有接入旧母树或任何星台入口；不启用新域/角色行为。
- public/models/world-v4/sky/three-source-v1：真实 GLB。LOD1 去除原生家具而保留结构；共享件独立裁剪；尚无量化压缩、正式 HLOD、纹理/光照烘焙或 UW-RUM 真机验收。asset-stats.json 逐文件 SHA256、大小、LOD0 三角形及局部 bounds。
- ircss-house-catalog.json：原 50 个外壳目录，当前实际入库 00/17 两个供远景；不将封闭外壳作为可进入建筑。窗保持真实洞；动态门使用 Town 原门叶，不叠放完整门板。VKI 原几何 + UV；未获取上游打包纹理，暂用色板材质。

## 重建（在登记工作树内）
1. 将 Town / IRCSS / MedievalVillageKit 三仓分别克隆到 .evidence/v4-sources/town-medieval、ircss、medieval-village；严格 checkout 下列 SHA。Town 使用 generator-1；VKI 使用 src；许可保留在 notices。
2. 在 Town 独立缓存内应用 tools/asset-pipeline/import-source/sky-space-town/fps-stair.patch（一次）。原 NPC 梯子不足 FPS 净空，补丁只改楼梯规划宽度、行程、落地与原楼梯网格的 riser。未修改原仓库远端。
3. CARGO_HOME="$PWD/.evidence/v4-sources/cargo-home" CARGO_TARGET_DIR="$PWD/.evidence/v4-sources/cargo-target" cargo run --manifest-path tools/asset-pipeline/import-source/sky-space-town/Cargo.toml --release -- .evidence/v4-sources/generated-town-fps2
4. Python 3.11 本机 numpy、trimesh、rtree；用 python -m pip install --target .evidence/v4-sources/bpy44 bpy==4.4.0（隔离缓存，不改全局）。执行 python tools/asset-pipeline/import-source/sky-space-vki.py，再执行 python tools/asset-pipeline/import-source/sky-space-pack.py。
5. python tests/world-v4/sky/verify-three-source.py；node --import tsx tests/world-v4/sky/verify-manifest.mjs。

## 证据与边界
- Town seed42/15 patches，303 栋地块、27 街路；原 mde_dwelling::validate 及 0.20 网格、0.27m 余量校验后筛选 8 栋。每栋实际 18 级梯，梯宽至少 1.2m、踏面至少 28cm、级高约 16.67cm。
- 实际导出网格 576 条开门通道射线、864 条楼梯踏面/头部净空射线全部 PASS；逐文件哈希、门叶实体存在通过。该射线测试不涵盖动态门扫掠、真实控制器、全部路线或新引擎 FPS。
- A 固定契约 validateChunk：21 assets/77 instances，0 error/0 warning。
- 47,777,536 bytes GLB 总库（包含八栋 LOD0/1，不是同屏预算）；首街候选尚需按 64m 地块拆分，完整远景 HLOD 和缓存预算待测。楼梯、门洞及家具几何来源同源；严禁以本件宣称 P02–P04 完工。
- 固定上游：silveray/Town-Medieval-Generator @ ed90f57534e23cd3a675f2b6c01b8e543501c974 MIT；IRCSS/Blender-Geometry-Node-French-Houses @ b49b3c1dca15a57f3696e23c6f3ba8badf1fa6a3 MIT；danielgruginski/MedievalVillageKit @ 80e0952f6f2b52dcf292c7fbd32fc2be85f9eb01 CC0（仅 VKI 家具源，未带 SpriteRig）。原许可完整见 notices。
