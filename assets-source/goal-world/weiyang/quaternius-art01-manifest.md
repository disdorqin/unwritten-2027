# Goal-B D-Art01 — Quaternius 开源成品选型与派生登记
作者：Quaternius。原作者 Sci-Fi Modular Pack（CC0）：https://quaternius.com/packs/ultimatemodularscifi.html ；Ultimate House Interior Pack（CC0）：https://quaternius.com/packs/ultimatehomeinterior.html 。许可 https://creativecommons.org/publicdomain/zero/1.0/ 。
转换/分发来源：https://github.com/trebeljahr/quaternius-showcase/tree/0128ca510d653bb04d6d1e4885bd8890b5050b4f/public/glb ，该固定提交 LICENSES.md 将 modular_sci_fi_pack 与 house_interior_pack 标记为 CC0。仅使用原包对应模型，不引入展示站代码。
运行时原始字节：public/models/goal-world/B/weiyang/quaternius/*.glb.b64。DevSpace 文本写入无直接二进制能力，因此使用无损 Base64，浏览器本地解码交 GLTFLoader；不是几何重绘或远端运行时请求。git blob SHA1 验证原始 GLB。
| 文件 | 上游目录 | 原始 GLB 字节 | git blob SHA1 | 用途 |
|---|---|---:|---|---|
|Props_Computer|modular_sci_fi|42080|2662e373e0176adbf830ab84d368472b4c64483c|辅助操控、诊断|
|Props_ComputerSmall|modular_sci_fi|42088|3b9f2f2e2d38dcc39647277ea66f8efbe788f47b|舰桥主操控台|
|Props_Vessel_Tall|modular_sci_fi|20668|460b015bb790f6775728f212bf9b71a9435a637d|核心压力容器、蓄压器|
|Details_Pipes_Long|modular_sci_fi|26912|a6241ed6a999694933c272cd5a0a60f5b88315b3|墙侧管束|
|Wall_3|modular_sci_fi|64828|64ea6c8e2f4bf0e6ba4f654b81c84e72d7b712ac|舱板|
|RoofTile_Pipes1|modular_sci_fi|24932|96313ee508685903926ff60167a406c1850a16ac|管线顶板|
|FloorTile_Basic2|modular_sci_fi|33716|a8f4cb6b1f482513abbf3edd47ae1725f550a5ec|地板模块|
|Chair_3|house_interior|22084|b4c00e9d439616c886744aedd14ff8ecee8a2583|驾驶位座椅|

本地实际候选对照图见 .evidence/goal-b-art01-v1/asset-candidates.jpg。GLB 原几何完整保留、旋转后按实际 AABB 适配，材质槽保留并生成共享的旧舰色板/粗糙度派生；不改源数据。所有实例引用原几何，按宿主释放样板派生材质/程序几何，再由调用者释放 kit 原资源。机舱法兰/冷却曲管、舷窗框与原创虚构故乡行星为本地专门几何/贴图生成；星空沿用已验 Kenney 资源，不新增其他图像来源。详细适配尺寸见 goal-b-weiyang-art-kit.ts 每个命名放置的包络。新地面装备使用同包络阻挡，原支撑、原门宽、原小游戏保留。D-Art01 尚待总控实际画面裁定，不是生产授权；场景 artKit 可选，review 可用 ?art=before 对照。
