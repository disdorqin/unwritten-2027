# D-P02 S06/S07/S09 · 生态、工艺附岛与实体桥（离线交付）

2026-12-04；base 53992122f72afcbb0922f275f969bb5f4e229fbf；承接 9945aa1db 住宅附岛。A 的契约 d4eea5d49 仅只读验证。不修改旧天空岛、母树、星台门、联机协议、服务器、引擎或正式入口。

## 实际内容
两个各 128×128m 八边形附岛，实际裁边面积各 16,096m²（不是正方形全覆盖），8 个独立 64m 顶面/岩体单元，每单元有 2 档真实几何。带闭合外向岩底、实体边栏、道路和两条 64m 桥（同一个共享原型，独立连续 S，实际净宽 7.14m）。住宅岛已有四个 terrain 单元同步开两个 8m 新桥口，只可与本包一起安装；**未连接原天空城**，不得单独安装开放边栏的住宅岛。无新宇宙入口。

- 生态：原旧浮庭成熟 48×32m 温室，按同源几何离线提取 282 对象→去 8 重叠玻璃、2 个平地入口矮支脚，6 个材质组、4,084 triangles；实体与透明玻璃分别导出和分别占位，地面来自新独立地形。原旧浮庭模型和真实地形不动。保留六个种植床和样本工作台，入口双向通透。种子档案室复用 house-25 完整两层/家具/独立门叶，不复制 mesh；10 棵共享旧 EZ-Tree 资产。
- 工艺：4 个 L12 原 canopy，独立 chimney/bellows/anvil/quench/grindstone/toolwall/coal，8 个原始 CC0 组件真实生成，保留 UV 和原顶点着色，工具板有实体背板；两座装配棚有实际桌/箱；工程仓库用 house-89 完整原型。6 棵共享树。所有工艺件仅离线可视与占位，不授予原合成、奖励或新剧情。
- 合计新增 10 个 chunk（8 地块、2 桥），159 个实例；与住宅附岛合计 14 个 chunk / 481 个实例 / 10 座两层住宅（8 个独立住宅母版，2 个复用），不重复使用 P01 街道候选。

## 重建及实证
```
node --import tsx tools/asset-pipeline/import-source/sky-space-ecology.ts
python tools/asset-pipeline/import-source/sky-space-vki.py --smithy
python tools/asset-pipeline/import-source/sky-space-residential-island.py
python tools/asset-pipeline/import-source/sky-space-functional-islands.py
python tests/world-v4/sky/verify-functional-islands.py
python tests/world-v4/sky/verify-residential-island.py
node --import tsx tests/world-v4/sky/verify-manifest.mjs assets-source/world-v4/sky/residential-island-v1/*.chunk.json assets-source/world-v4/sky/functional-islands-v1/*.chunk.json
```
- 10 条离线候选路线：710m 单程路线总和（共享段重复计，非一条710m整环），包含住宅中央街到两座桥、温室贯穿、种子档案室门内 1m、锻造烟囱正面、维修、两装配棚、工程仓库门内 1m；几何双向对称。两档 terrain/bridge 各 2,943 条真实 mesh 支撑射线通过；8,613 条实际水平扫线（±0.28m，0.22/0.95/1.70m 高度）、213 个候选 mesh 实例，零阻挡；桥中点双向栏杆实际拦截；住宅原 553+72 条再验通过。动态门以开启候选排除独立叶片；**不等同角色胶囊、动态门、联机实游和硬件性能验收**。
- index.json 记录独立地形、桥、活动点路线、温室 room/portal、V/S/P/N候选；asset-stats.json 是实物文件 hash/bytes/triangle。依赖仍走 A 单一 runtime；门绑定为 candidate，不执行。仅保留已检验几何，不声称旧门权限、原岛外扩、原母树广场、真正学院、星港、星台高地已完成。
- 来源：旧 Goal-B greenhouse，原 asset 由项目创作；MedievalVillageKit CC0 80e0952f...，见 three-source-v1/notices/vki-CC0.txt；旧 EZ-Tree MIT 源锁 dcf309bd...，原 notice 及 license 保留。VKI 上游完整打包纹理未取得，首件 PBR色板+原顶点着色；未做正式烘焙或 GPU 验收。地形与桥为本次原创离线资产。

## 后续接收门
请总控/A/B 以实际旧岛锚点测绘并明确唯一接驳接口后再安装：住宅岛新桥口与两附岛必须原子接入，先校验地形/守栏、门状态和双向真正角色输入，按统一 UW-WP 双工作集与缓存预算挂载。禁止用离线候选坐标伪造合法入口。
