# Goal-B 植被独立备件选型（D-Art02/03 预备；非正式宿主变更）

原作者 Quaternius；Ultimate Nature Pack https://quaternius.com/packs/ultimatenature.html 、Ultimate Crops Pack https://quaternius.com/packs/ultimatecrops.html ，CC0-1.0 (https://creativecommons.org/publicdomain/zero/1.0/)。
GLB 转换来源固定 https://github.com/trebeljahr/quaternius-showcase/tree/0128ca510d653bb04d6d1e4885bd8890b5050b4f/public/glb ，该提交 LICENSES.md 对 nature_pack/crops_pack 明确 CC0。运行文件 public/models/goal-world/B/garden/quaternius/*.glb.b64 为无损原始字节（DevSpace 文本写入）；本地交 GLTFLoader，不远程加载、不引上游程序。

| 原始 GLB | 目录 | 原字节 | git blob SHA1 | 实际初选结论 |
|---|---|---:|---|---|
| Plant_2 | nature_pack | 16040 | b693392dc53c654d80c7b9f11a50264a1e64c1d2 | 稀疏枯枝，拒绝主植株 |
| Plant_3 | nature_pack | 34872 | 8014c77f46a0533f9a9ae6a2bf2414b68c65ccf3 | 细叶草，伴生 |
| Plant_5 | nature_pack | 36992 | 713258e45d30e51739d4180398dd87774fe82bf1 | 宽叶轮廓，主/伴生 |
| Flower_4 | crops_pack | 12844 | e377e7d25d9c32d8ff6f92ca993f869ac56ac8ac | 小花伴生 |
| BushBerries_4 | crops_pack | 50900 | b11c169e0495dba3fde7c60feca915aaed71ab1b | 偏实心球，暂不采用 |
| Mushroom_3 | crops_pack | 55104 | ebcb4bc4fc53cbea9e8c9bc450a7a7a5666bd507 | 菌簇细节 |
| Lettuce_4 | crops_pack | 80716 | fdbeff91de94e22631e68971e468d46ffac0e5f2 | 低矮叶簇 |
| Tomato_4 | crops_pack | 92252 | 7bae5aa1bb89b5d7042e56e8ce052989404a95ca | 高茎果实轮廓 |
| Carrot_4 | crops_pack | 32472 | 53ec1171e25f8779f1f06aa945584194ba5578bf | 根部原点低于地面，暂不采用 |

首批6件试装实际游戏模型后发现稀疏，二次增加3个成熟作物模型比较并调整组合。最终试装采用6种36实例，原GLB材质/形态不改变，等比缩放并将根部定位于既有苗床上表面；原先0.03m苗床边缘越界已按实际AABB修正。可复用组装器 goal-b-garden-art-kit.ts；独立候选页 goal-b-garden-art-candidates.html 使用真实 mountSkyCity 全城，精确隐藏48个旧作物实例再展示候选备件，既有苗床碰撞、窗格、建筑及空城/梦态均不改。正式实施应直接消费构件与真实苗床锚点，不把审图实例遮罩带进生产。所有模型仍属试选，原始备件保留但未采用者不得默认挂生产。第二轮依然偏稀疏，非最终R4样板，需继续筛选更丰满叶片、藤蔓及岩石构件。实际候选对照在 .evidence/goal-b-garden-art-fit-r2/。

## 第三轮：新增6件原始GLB，真实叶片冠层及单户立面备件

同上游固定提交；House Interior (https://quaternius.com/packs/ultimatehomeinterior.html)、Medieval Village (https://quaternius.com/packs/medievalvillage.html)、Nature 三包均在该提交 LICENSES.md 明确为 CC0-1.0。
| GLB | 目录 | 原字节 | blob SHA1 | 用途 |
|---|---|---:|---|---|
| Houseplant_3 | house_interior_pack | 23044 | fba0afaede43899bdedb71b767eb56c996e60284 | 花茎与花瓣 |
| Houseplant_6 | house_interior_pack | 25884 | 4cc178d6dfa909475988f11df8bd2ede026eccb1 | 原宽叶网格 |
| Houseplant_8 | house_interior_pack | 19568 | 2bef6c9d4150b6763efed7e4e3df37a6fa192f17 | 高瘦干枝，留备选 |
| Door_Round | medieval_village_pack | 56644 | a6011029a794b15c78827f281d5c755f4f7cde16 | 石拱木门 |
| Window_4 | medieval_village_pack | 10328 | 197cace1d0cf0f099981a1fa9e8a39e1e2e2d306 | 木石窗格 |
| Rock_Moss_4 | nature_pack | 9932 | d940fbd5134c4f214bb5a646efad98a401271147 | 墙脚苔岩薄饰面 |

Houseplant_3/6 只移除克隆中可分离盆与土网格（原GLB未修改），原叶/花几何与材质保留，按现有苗床边界等比适配。专门几何 goal-b-garden-leaf-canopy.ts 为本地原创宽叶冠层（两床108叶，曲叶轮廓、中肋、分色和轻微裂缘），仅补充当前可得低模植被的冠层缺口；无外部纹理，不另做性能引擎。goal-b-sky-residence-art.ts 以原闭门体为碰撞owner，真实成品石拱门、两窗、六苔岩饰面仅试装一户。实景发现拱门背面遮木门，修正朝向后重新截图。旧视觉实例遮罩只在独立审查页，不能直接搬入生产；未接受前不大规模复制。第三轮温室 .evidence/goal-b-garden-residence-r3/，住宅修正 .evidence/goal-b-residence-r4/。
