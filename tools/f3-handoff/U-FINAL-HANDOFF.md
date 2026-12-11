# U 线滚动收件（2026-12-10）

- 基线 03332a306314ccec77551c892989378066159dc8；旧 C 分支保全；施工 .worktrees/window-c / v4-final-underground-play。
- 总控最新已核 dd5c1a8a6。按总控追加令使用既有 FormalPresenceClient.undergroundDeepGameplay / requestUndergroundDeepGameplay(intent)，不再应用旧提案中的另名 getter。F7 已合入 96cb1a01d 与 c441b5521，并把 exit-support-r2.json 加入正式验包。本线未改公共宿主、账本和发布引用。

## 已提交及验证
| 提交 | 实际成果与范围 |
|---|---|
| e0f59bcc5 | 地下深层私有状态与原事件序列桥；forge、material-stock、guardian、vault、晶洞状态；专项 2/2，拒旧版本、错误域和非法字段。未声明物品已获取。 |
| 0c22c6fe2 | 原第二井下口 station.glb 和旧房间双核验，新增 exit-support-r2.json，10351B、SHA256 c5ceae89ea619ae9c2289909037d1764b4aa5b6b0477554b40290a7015f8de02；436 原支撑格保持，新增 2576 格。N24.5 源房间可站但现有 GLB 地板不支持，故保持拒绝；旧五个 GLB 未改。 |
| 96cb1a01d | 同一真实 DomainLoader + SupportIndex 和 LocalWalkSim，原下口 N2→24→2 共44m，0拒步；真实资源字节核验、原挂载/卸载/失败回滚通过，视觉容器是无 GPU 的测试替身，非普通浏览器。 |
| c441b5521 | 已注册原地下域/连廊的 reconnect-fire 原票据恢复，未知域拒绝，仍须真实准备和服务端 CAS。桥及恢复专项8/8（含首包2项）。不包含死亡 wake 到 town 的票据。 |
| 8ce2999a3e61673436169b6185ace4400f83161b | 首井底实际 pinned S 源加载，0.2m偏移网格42805个连通格，营地/原镐/普通矿点/水线星尘矿/晶门绞盘/第二井上口6条路径各往返，连续真实 LocalWalkSim 1170.835m，0拒步。测试不写脚点或库存；初始首井底是局部夹具。 |

### 验证命令
- node --import tsx --test tests/world-v4/underground-deep-gameplay.test.ts tests/world-v4/underground/camp-recover-wire.test.ts tests/world-v4/underground/camp-recover-prepare.test.ts （8/8）
- node --import tsx --test tests/world-v4/original-second-shaft-host.test.ts （1/1）
- node --import tsx --test tests/world-v4/u-original-mine-route-survey.test.ts （1/1）
- 首井路线第一次未偏移的精确网格在 E4.366168564340271 N162.39946516036218 H-91 附近拒步1次，增加边内取样仍出现反向拒步；最终仅改变测试规划网格偏移为 .033m，未修改任何物理或源mask，连续六路线通过。边界精度/碰撞接缝仍需定位，不能宣称全路无bug。
- F7 追加令记录受管重型槽占用；本线没有抢占，也没有本轮双端tsc/正式浏览器/GPU全量成绩。未复用旧49m保存点实乘冒充出生通关。

## 待交付硬门
U1：首井普通出生自然入口和实际工具/矿核/雪弹、战斗收据尚未完成同访客浏览器证据；上述路线只确认第一矿井几何可达。
U2：晶门闭合/开启后的真实原V/S、晶洞双向门、-140 N24以后的原铁廊/暗河/水泵及渡船、-165武士城、-190宝库及两条原连接廊仍缺普通宿主完整配对挂载。老 legacy/underground-{mine,crystal}.chunk.json 的部分V为候选局部坐标且S unresolved，不能直接放开域。下一包优先原第二矿井 dry gallery 的原源几何补接（复用 createSecondMineScene，旧 station capture 互斥，严禁重复旧模型和假地板），然后按原实际 V/S 逐域接入。F7负责普通域入口、动态运输/权限最小补丁。真实 wake 恢复票据和 ferry 同域到岸须保持服务端原裁定，不伪装成 lift/reconnect-fire。
U3：既有 server 真实 forge/vault/guardian/原采矿账本仍是唯一权威；S 星港消费原 equipmentReceipt，booster / navigation-core；F7 工坊消费真实矿核，不发替代 receipt。原炉子 ring 全12已入、材料、热度、库存与 sight 门槛不放宽。未取得任何本轮自然助推器、导航芯或矿核持久回执。

## 第二批滚动交付（总控 9591fa21d）
- d9d414a99：原锻炉、导航核心及 guardian 等交互选择器；五个原锻炉 socket 和导航核心 socket 与原场景精确对应。5/5 专项通过；F7 189adcb70 已装入正常 E/触控/HUD，无需再装旧补丁。
- b540d2e4cb653c895e58c6435f8a1fdfa4cea4d6：实际原铁廊 GLB，737192 B，SHA256 8ff2800e509050e6af7a04efe6282722ff36d899a66e7829c263a45e4f71143e；1039 原实例、642 mesh、5 原纹理。旧站台实例不重复。通过本机生成与 GitHub blob SHA 一致核验。
- da7d4e54efcb6e35651930b3241b034a2ee63f94：实际 N24–95.8 铁廊支撑与原站台互斥，49886 格逐个源碰撞/视觉射线认证；source pin 5671 B。统一 DomainLoader、SupportIndex 和 LocalWalkSim 实际装卸与 187.6m 往返、1877 采样、0拒步、0双支撑所有权。
- 417140c7987cc218e3f0f25234c6671d71323d4f：原源房间 49886 格 .4m 半径扫掠头顶净空，3.2m 1556格、3.5m 8004格、4.0m 33448格、4.5m 6878格。headroom pin 20503B/SHA256 e3fe1faaf832a293d134d4ec2203c65cf21e43d7faeb74baab284d326eeaca61。移动起跳模拟1.255m、正常落地、零拒步，187.6m复验仍通过。真实GPU/跳跃实游未验证。
- F7 公共接线最新完整补丁：tools/f3-handoff/u-second-mine-gallery.patch（含3个资源的验包项，git apply --check PASS）。若已先收 da7d4e54e，追加 headroom.json 验包；勿重复加载旧站台。组件证据运行 node --import tsx --test tests/world-v4/u-original-second-mine-gallery.test.ts。
- 暗河现有 original-river-aperture-r2 仅原 bypass 局部开口候选（N136–144，candidateOnly=true、mountAllowed=false、entryAllowed=false），不能冒充整段河岸/渡船可玩。真实原 -140 N96–128 近岸、N128–146 动态水位、N146–198 远岸和离开路线仍须配对源 V/S；原 pump/ferry 账本已有同域 transportLanding，不能放宽为任意跨域票据。下一实际工包：近岸原几何与源支撑，再同域动态泵/渡船和远岸接线。老 dry bypass 不绕过剧情、不得生成假矿物。

## 第三批：-140 原暗河实际资源闭合（2026-12-11，已核总控 9591fa21d）
- 520258808 / b7eb9d080 / c162b078c / 8a4b0b8c3：原渡船专属操作（登船、撑篙、启航、准备靠岸、同域 ferry 回执）；原船体 44 实例、4 mesh、3 原纹理，9084B。持久账本 + WS 回归及客户端拒旧版本/假回执/他人乘船；不放开通用同域传送。真实浏览器尚未实乘。
- 7a855a270 / 22a9e9771：近岸 5579 原实例/21 mesh（5017 原实例色），远岸 5729 原实例/20 mesh（3790 原实例色），原泵房 50 mesh。近岸 5033→21 导出网格组（239.7×，不是FPS），原 dry grid 与铁廊互斥；两岸往返 346.8m 零拒步、五个原机械脚点通过 .05m 细网格。N196 已是正典出城连接脚点；N197.5 靠外墙的旧拒格不是入口授权。
- af5799504：原泵房私有状态、实际水位、原库存镐资格与原事件序列；长按只按新权威 revision，丢失焦点/脚点/心跳停止，无离线补发；原曲柄、压力针、水尺、维护盖、堵塞石、复位杆根据同一回执呈现。6/6（含实际 server + WS 原 pump/ferry 测试），服务器原扣费与剧情授权不变。
- 618913f4f / f6fd4c10f：原中段河壳、三块真实斜坡河床、原水面，1459实例/11 mesh/8原纹理，shell 89404B、water 2160B、双态S 7892B。高/中/低三水位实际 LocalWalkSim 原干道 N112.8→E51.5→N159→N196 各往返372.4m、0拒步，共1117.2m；不靠假地板或渡船；失效水位闭合低水捷径。原低水坡脚 N128.258–128.269 与 N145.731–145.742 在原 .27m capsule 1mm 密集检查仍拒24点，保守网格保留拒步，不能声称低水涉水已贯通。主线干道不受其阻塞。
- **F7 收件顺序：收取本分支实际最新 HEAD 后，仅应用 tools/f3-handoff/u-original-river-host.patch（替代 u-second-mine-gallery.patch、u-original-ferry-host.patch、u-original-ferry-package.patch，勿重复应用）。** 该补丁对本线普通宿主 git apply --check PASS；对9591fa21d全部原始上下文逐段匹配。含铁廊→近远岸+中段+渡船元数据一次事务；原水位随 authenticated underground snapshot；E/手机长按泵、专属渡船操作、同域抵达、原机械状态、12个新增验包文件。F7是唯一宿主正式写者，本线没有实际改公共vertical-slice-main、FormalPresence或发布引用。没有用测试替身的 GPU 当作真机证据。
- 本轮共同回归：node --import tsx --test tests/world-v4/u-original-pump.test.ts tests/world-v4/u-original-river-center.test.ts tests/world-v4/u-original-river-banks.test.ts tests/world-v4/u-original-ferry-wire.test.ts tests/world-v4/u-original-ferry-interaction.test.ts tests/world-v4/u-original-ferry-art.test.ts tests/world-v4/u-original-second-mine-gallery.test.ts （11/11）。原服务端实际持久账本与WS：tests/town-gc03-mounted-pump-ferry.test.ts 已通过。全局双端tsc/浏览器/实游/GPU仍未核验；重型共享槽不绕过。
- 下一实际件：复用已有 original-r30-corridors-r1 两原通道，不重造资源；四对同脚转场、原武士城/宝库V/S与原锻炉/守卫真实交互、晶洞及返程，原助推器和导航核心真实收据仍缺。低水捷径细缝需要源模型与服务端共同修正，不能只在客户端强行填格。总控同访客验收后才可收工。

## 第四批：原连廊、武士城及宝库源碰撞（总控 7f1ab0d17）
- 1b8b8f377：原八个 ramp 门限、四对双向同脚交接；真实旧 pin 的两条连廊 V/S 共3054支撑采样、4048连续模拟步、506m往返，0拒步。9/9（含原服务端门限）。未提交客户端直接换域。
- 0ee1d45ef / 4c8ca6379 / 062248473：原武士城19467可见实例，六个30m渲染分区，长跨地板单所有者，8个GLB共1485956B，aggregate support.json 51227B/SHA 18e051fdb4c38be172a7764e1f3de996ec9f92f830082beea4e6e747d5175188。210638个粗格、46969个细格，1781主街采样，五个原锻炉脚点全部自然模拟可达，4126帧、483.073m、0拒步。E60/E90 ULP接缝修正；缺失V时完整工作集不发布S。使用无GPU测试容器，非浏览器实游。
- a0e818026：原宝库源碰撞空间索引不改变窄阶段、门开闭、阶梯或脚点规则。10862个查询与原逐块穷举完全相同；3474有效查询521.24→13.90ms（37.49倍，碰撞局部，不是全图FPS）；原C2往返1155.69m专项6/6。宝库新宿主V/S仍未闭合。
- 本批追加：原forge.heat私有快照严格投影、缺失/失效/非法隐藏热度计；新热区和指针位置按原模型。6/6联合测试通过（含本批城市/连廊重跑）。shared pins只含字节身份，不向authority引入渲染器依赖。
- 总控唯一写公共宿主：收件 tools/f3-handoff/u-original-city-corridor-host.patch，基线7f1ab0d1715969958776993c0f48229443cbf025，11段旧文本逐行匹配，git apply --stat通过；未在总控工作树实际应用/tsc。原城市必须加入requireCompleteChunks；第二井及首条连廊/武士城的普通 E/触控经过实际源足点和准备租约，仍由原服务端批准。第二条连廊仅索引资源，宝库未完工禁止普通进入。新增15个HTTP验包路径（8城V+1城S+6原连廊包）。当前F7已安装原暗河静态链和水位，尚未安装原泵房普通长按及渡船同域转场，上一批全补丁不能直接重复应用，须保留其余新增操作/机械动态部分并与最新主干合并。
- 下一项：宝库开闭双态原V/S、守卫动态原几何与导航socket；晶洞、低水坡脚和同访客自然剧情/物品回执仍缺。没有宣称100倍全局FPS、U线完全通关或已上线。

## 第五批：原宝库、守卫与全深层V/S联合闭合（总控 7f1ab0d17）
- 6b3c06107 / a92a6737e：四段原地宫静态15429实例 + 动态3836实例（包括原开闭门、内殿、守卫、导航核心），5 GLB总1510612B。source support 21061B SHA d896e60a1421098fe0f8710722b85c6091da7f9015d006031093f3f85049ad81，闭49811格/开64381格（各有一个孤立保守格）；原14路线点、16阶、宝库核心来回340.305m/3430帧，0拒步；缺失动态V时原子S撤销。静态包含原CA02 props和石纹板视觉；石纹板实际玩法尚未迁移。
- 本批追加：同一DomainLoader的九区块、26个V pin、八转场16脚点联合检查通过；实际原服务端策略的授权与拒绝路径通过（测试主体与允许策略是夹具，不是自然同访客剧情）。守卫原命名目标、警告、双核心亮暗材质及让路脚点由新鲜私有状态驱动。旧服务端持久化守卫/宝库/导航核心三项真实回归与新客户端三项共同6/6。未获得真实玩家浏览器截图、GPU帧率或自然同访客凭据。
- **F7 收件使用 tools/f3-handoff/u-original-deep-host.patch，替代上一批 u-original-city-corridor-host.patch，不要两份叠加。** 对7f1ab0d1715969958776993c0f48229443cbf025的15段原文逐行核验及git apply --stat；包含已过门城、两连廊、宝库，共21新增HTTP验包项，shared pins纯数据；两连廊均须相邻真实资源元数据闭合，实际进入仍需原源足和准备租约。动态GLB在off-scene instantiate回调即设默认关门；宝库私有状态失效冻结行走及足点上传，不能在失去S时穿入宝库。总控实际应用及TS/build/普通入口真机未验证。原守卫身躯阶段颜色变化仍待像素对照。
- 余项：首井晶洞原V/S闭合、泵房/渡船普通宿主余补丁、同一真实访客自然剧情含锻造与导航核心/返程、全图性能及正式版验收。只推U线，不改正式发布。

## 第六批：三线纠偏令下的原 3.6 小镇内容首件（总控 25e29a990）
- 接任B线，按最新第12节优先保真小镇；A唯一公共架构写者、F7唯一宿主及合流写者。U线既有70c68d567和完整深层补丁继续等待审收，未丢弃；晶洞已核原5577可见实例、55 mesh，实际矿壁切口及新旧V/S互斥尚未完成，暂停扩建，不能开放入口。
- 原town-lights.ts在dbd2c6e01和25e29a990的blob均为229a9165af08efd69b77c32eceb136ad4eeb2cd1；当前compiled registry无town-lights条目、正常引擎无原灯路运行时。实现original-town-light-trail.ts：7原灯位/105原方块，按原ground height、变换、线性RGB、昼夜与仪式band驱动；每灯一mesh、无新增point light，颜色不变不上传。保留原本机进度key，不扩展服务器奖励。原.55m平面阻挡随地表V/S租约生灭、不得提供地板。未声称完整仪式、原book UI/视角转向或寒冷机制已迁移。
- 新旧专项6/6：node --import tsx --test --test-force-exit tests/world-v4/u-original-town-light-trail.test.ts tests/town-blockout-lights.test.ts。105/105源builder矩阵/颜色，5级昼夜、5个仪式band、租约卸载及原本机进度测试通过。尚无真机GPU色彩/实际玩家点亮、普通宿主及全量tsc/build证据。
- F7收件 tools/f3-handoff/b-original-town-light-trail-host.patch（25e29a990基线8段，git apply --check与--stat通过）。接真实preparedTownTerrain.samples、当前V/S与正常E/触控入口。只在当前已具备细地表V/S的灯位挂载；配合A近场划分调整保留策略，不声称远景灯路全程可见。此补丁和原地下深层补丁互补，最终由F7合流。未修改公共loader/registry/main/部署。
- 原保真78项门仍未过：冻结清单不能以导出数量或专项测试伪填verified；F7需审收V雪等既有证据，B继续按实际缺件恢复，优先原出生区及原动态效果。

## 第七批：钟楼动态、邮局原铭牌与逐槽保真审计（25e29a990）
- B-ORIGINAL-PARITY-AUDIT.json、b-survey-material-parity.mts：复用总控冻结门的78项真实required，额外12项原活动/动态环境缺口；13组历史120个纹理槽位逐项重枚举，52个同名节点+同材质用途+RGBA像素SHA精确匹配；68个尚未证实，不等同全部缺失。四组源builder已变更，不能仅用现行像素认定旧版完全恢复。
- 历史town-landmark.tavern-surfaces标签实际指地下武士城酒馆（原town-c2-r30-tavern.ts:399），41槽均匹配本线original-warrior-city-r1/4.glb。地表Scene_tavern-local.glb另有50张嵌图，不能抵扣此41槽。另宝库1、原层间升降6、返程迁移4槽匹配。全部仅资源级证据，未填78项verified。
- original-town-clock-face.ts：在现有钟楼两个真实instancing节点恢复182指针方块及94时刻牌像素，按服务端秒更新，保留原RGB、材质、原变换，卸载恢复缓冲；同旧builder逐矩阵比较19872个，24小时及三种仪式状态通过。
- original-town-post-plaques.ts：原邮局两块Canvas铭牌恢复（新年邮局、纪念戳台），绘制指令、原位置、尺寸、最近邻与UV；不加碰撞、不改建筑。新旧钟楼、铭牌与灯路联合11/11。真实GPU截图、实际正常宿主与全量构建尚未验证。
- F7收件 b-original-town-clock-post-host.patch：25e29a990三个hunk旧上下文逐行一致，git apply --stat通过；在B较旧宿主直接apply check因环境上下文不一致失败，不能宣称已安装。通过真实streetRoot稳定语义接线，根变更才遍历；A拆分后以原clocktower/post-office语义节点为准。与灯路及地下补丁并行收件，不改公共宿主/loader/registry。
- 下一真实缺件：原scenery 68盏路灯、每灯5部件与近身3灯池、原径向glow；原窗户/桌杯/云/雪供应/仪式及其他额外项继续对照；余68纹理逐槽证实，真机同视角与普通玩法过门，保留原地下成果。

## 第八批：原道路及广场照明（25e29a990）
- 固定原scenery.ts、terrain.ts、town-pine-camp.ts及layout.json的发布blob，真实builder捕获68高灯+12广场矮灯=80，含448部件。原三灯池保存双精度位置，按原glow源顺序保留；原source图形矩阵为float32。原广场12盏不是7个可点亮灯路，不能重复计数。
- b-capture-original-street-lamps.mts 对当前原始registry 18份town GLB逐byte length/SHA校验及67630个实际网格/实例AABB；0个原灯部件位置+尺寸匹配（容差.015m）。registry blob与25e29a990相同。仅证明原始registry缺件，不替代对F7未来叠加件的审查。
- original-street-lamps.ts及sites.json：80盏灯全部原位置、448部件原尺寸/RGB/铜饰旋转。每64m空间批最多2静态draw，光晕1动态batch；只在地表租约变化时重建受影响的批，朝向不变不上传glow位置，三灯池保留原46m选择半径/13m照明范围/.22s更新/原62强度参数/昼夜opacity .85/.18；使用native inverse-square，不声称异引擎亮度逐像素相同。原.52m水平排斥按真实灯体竖直范围约束，不给地板。
- 原builder对照全部448部件+100观察点三灯选择；PlayCanvas实际NullGraphicsDevice验证80挂载、仅三灯、昼夜、稳定buffer、释放S和回访。原钟楼/邮局/灯路联合14/14。原始capture输出与sites.json逐项一致。
- F7收件 b-original-street-lamps-host.patch：25e29a990六段上下文逐行一致，git apply --stat通过；与b-original-town-light-trail-host.patch及b-original-town-clock-post-host.patch并行收件，不能整份无审叠加。暂按townGround.readyAt+真实chunk S共同租约启用，卸载同步撤销、device loss清空；A完成空间契约后应按稳定灯位ID提供真实远景V与S生命周期，不应以地表细节区之外永久隐藏灯柱。当前未安装正常宿主、未GPU昼夜图对照/全量TS/整包；无全图性能倍数声明。
- 下一件：广场原石板/雪花纹/边缘灯、迎未牌、候场设施与动态雪堆；在原V中判定是否重复后恢复，原窗/桌杯等继续补。既有地下成果留给F7审收。

## 第九批：原广场全部剩余 scenery 静态/发光部件及雪堆
- 仍以 dbd2c6e01 固定原scenery/terrain/pine/layout blob核验，原18份town GLB逐pin核对、67630网格/实例位置及尺寸审计。扣除第八批448灯部件后，剩883（869 opaque +14 unlit）均未与现有原始registry重复。原scenery合计1331/1331源实例由两批恢复（不含未来campfire reserve和原运行时玩法）；紧凑源数据original-plaza-parts.json 42943B、85色、32B记录，不在浏览器重跑旧场景builder。
- original-plaza-scenery.ts：32语义/空间组，原石板/雪花纹/边缘灯/迎未门牌/公告及倒计时/冰马/雪人/掩体/烟花台。原12障碍V/S同生灭，地面89425个脚点对照旧blocked+cover全部一致；不增加地面S。15雪堆件保留原heightScale，0.65→1的原60秒补雪规则与原builder矩阵一致，只更新相应五件的顶点缓冲；需消费真正原雪球库存的gather成功状态，当前正式宿主无地表雪团采集端口，默认满堆，不伪造玩法。
- b-original-plaza-scenery.test.ts 2/2，原builder全部883中心/尺寸/线性RGB/yaw及动态雪堆逐矩阵，NullGraphicsDevice实际挂载32组、纹理名牌、缓冲稳定、撤销、回访、12个障碍回归。
- F7请使用 b-original-town-scenery-host.patch **替代** b-original-street-lamps-host.patch（保留全部上一批功能，新增plaza组件与共同地表租约接线）。固定25e29a990六段原文一致，git apply --stat通过；和灯路/钟楼邮局等补丁仍需F7合流。没有自动植入假雪球或游戏奖励。未做GPU像素、实际正常宿主及全量tsc/build，不能填正式门。
- 后续原窗户/酒馆桌杯/原云、住宅区、剩68纹理和真实玩法接线；地下既有交付不重做。

## 第十批：原天空漂移云与西部工业烟云
- 原 dbd2c6e01 town-sky-clouds.ts blob 345f31d6ea3e344261f94327879bb5c83ff87a12。原5组33白云+2组12烟云；current town-environment-host 仅恢复天空/雾/灯光，不存在同源云层正常宿主。original-town-clouds.ts 保留原随机种子、漂移、风偏、白茫压低、昼夜渐变、原lobeField透明边界/烟云ember，使用PC原生两动态mesh、GLSL/WGSL双shader源码，无第二天气源，无Three运行时场景。仅按原presence epoch更新；隐藏时不上传，重复epoch不重写buffer。
- b-original-town-clouds.test.ts + 原town-blockout-sky-clouds.test.ts 8/8；360个时间点64800顶点对照源Three实例矩阵，误差<1e-4m，原cover/altitude/nightBlend/ember及原色一致；NullGraphicsDevice实际两批、隐藏/重复无上传、卸载零残余buffer。未实测WebGL2/WebGPU shader编译或GPU像素，不声称已过视觉门。
- F7收件 b-original-town-clouds-host.patch，固定25e29a990三段上下文，和原钟楼、灯路、scenery补丁合流；仅正常旧镇域启用，不污染prepare或其他世界，无S/权限变更。
- 余窗户、酒馆桌杯、原屋内暖光、原其他活动，68纹理、原地下交通实游及全域验收。现役不扩建。

## 第十一批：原七栋建筑全部116扇可开启窗户
- b-capture-original-windows.mts 按dbd2c6e01核验12个原builder/地形blob，实际mountOriginalTownWalk+createWindowActivity输出7栋116窗、116个按原0.15m/0.9m逻辑保留的交互站位。原模型闭合动态矩阵、原材料色保留。
- original-town-windows.ts：6栋缺失V以每栋2批原生PC instancing恢复；地表酒馆已有308窗框+28玻璃实例，实际GLB所有矩阵核验后原地动态替换，保留原材质和实例RGB，不重复建模。按原动画8/s、0.39pi开角、reduced motion，局部窗扇变化才写对应矩阵和range buffer；卸载恢复原buffer，回访保留会话内开闭状态。原玩法是本地窗户状态，不伪造联机/生肖奖励。
- b-original-town-windows.test.ts+旧town-blockout-window.test.ts 5/5；16110个实例矩阵/颜色对照；实际GLB TRS校核；PC NullGraphicsDevice局部上传、静止零上传、阻断、恢复及回访通过。新增7个B线生产TS根聚焦typecheck 0错误；整仓tsc在35秒时限超时未通过全量验证。
- F7收件 b-original-town-windows-host.patch 25e29a990六个hunk逐行一致；原source V挂载生命周期，站位重新用正式certifiedPortalFoot认证，既有剧情/交通/铃场优先。当前不主动强制转向（原face动作保留返回目标供F7适配，避免破坏用户鼠标），无公共宿主修改。A分块后应由实际稳定建筑语义ID接入，不可写死旧总块。生肖鸡挂牌联动、普通入口实际开关及GPU画面尚未验收。
- 余68纹理、原桌杯与其他玩法、真实正常宿主及全域性能。保留地下成果。

## 第十二批：原首矿深作区八张纹理与4565件实体恢复
- 原3.6 town-c-first-mine-deep-works.ts实际被underground-domain-scene的canonical deepWorks调用。原120槽中 first-mine-deep-works 的8个像素SHA在正常mine-cut/workface/waterline/return候选中不匹配；当前mine-cut GLB仍有完整[-100,100]×[0,140]原壳体，不能据此认为原生活工作区存在。
- original-first-mine-deep-works-data.ts/.art.ts：逐原builder生成4565个坐标/尺寸/材质，8×16×16原RGBA逐byte一致，原BoxGeometry UV/normal/index逐值一致。仅挂载到实际 original-lower-return-mine-cut.scene 的固定源矩阵（验证误差.001），八批PC实例V，292160B矩阵、8192B纹理。不加第二套地面或碰撞，不替换原S；原layout spec全部9个原设施碰撞已存在，9个原站位在frontier认证掩码内。原八张图的像素SHA与历史audit完全匹配。待正常宿主/像素实测，不把这8计作正式门verified。
- b-original-first-mine-deep-works.test.ts 3/3（所有4565矩阵、8原纹理、壳体pin、9设施/S原approach、PC NullGraphicsDevice挂载回访释放）；b-original-first-mine-deep-works-host.patch固定25e29a990三段原文校核，F7审合。保留地下新城、第二井和剧情权限成果。
- 后续剩余纹理分类：原Q1自然地貌的旧C3装饰阵列6项被3.6本身淘汰（不能复活成重复障碍）；Q1 crater floor-worklight 6项仅顶点色烘焙，需独立贴图保真；宫殿扇区同名重复、原升降笼两状态和forge仅capture元数据变化可用更强原源证据核实；晶洞原4批仍需恢复正常V/S。完整78项门尚未通过。

## 第十三批：原陨石坑底灯具近场纹理及12处原命名真实光源
- b-survey-crater-floor-materials.mts 原道路builder、现行split及Q1三个LOD0固定SHA逐三角形匹配：0:-1 1260、-1:0 840、0:0 420，共2520个三角形全部唯一匹配，三块各有一个连续区间。原六张16px RGBA、UV、法线恢复，12原命名光源坐标误差<.1mm，保留原强度/范围/颜色及昼夜。其余未命名光源不冒领恢复。
- original-crater-floor-worklights.ts：只在实际已验证近场pin与真实owner挂载时分离绘制，地形前后段共享原V缓冲与引用计数，原始地形mesh不修改，不重上传源缓冲；新增灯具几何2520×3×32=241920B和6144B纹理。远LOD保留原烘焙视觉；每帧最多一新lease，稳定帧不建新缓冲。原S与权限完全不变。并非全图帧率优化或全部原灯材质恢复。
- b-original-crater-floor-worklights.test.ts 3/3，实际三个固定GLB坐标和索引、所有UV、源buffer复用、撤销回访、稳定100帧零额外buffer、日夜12光源及owner卸载通过。聚焦生产TS 0诊断，NullGraphicsDevice不是实际GPU证据。F7收件 b-original-crater-floor-worklights-host.patch 固定25e29a990，合入实际普通宿主后仍需昼夜GPU及长帧实测，原地貌及其他灯具未完整验证。
## 第十四批：B线统一收件及原恢复内容实机GPU
- b-original-content-unified-host.patch **替代七份B线原独立host补丁**（含七盏灯路、钟楼/邮局、80灯/广场、云、窗、首矿深作区、坑底灯具；旧U线deep/river/ferry仍独立）。25e29a990固定主干16段102增1删，逐旧文apply与原真实依赖25文件内存overlay，b-verify-unified-content-host.mts TypeScript零诊断。公共宿主不改；保留原铃场/交通/剧情优先，避免窗户与灯路抢占；A拆分新契约须F7重接稳定语义ID。
- b-original-content-gpu.test.mjs 实际RTX4060 D3D11 WebGL2 1920×1080：白云/烟云两draw分别1300733/250746像素变化；广场1081416变化像素、883件/80灯/七灯/99个S，8秒1918帧239.65FPS，P95 4.5ms/P99 4.7ms/max21ms，零>25ms，卸载新增GPU buffer/texture=0。仅独立恢复内容（无整图地形/网络/正式宿主），不等于3.6同画质A/B或全局性能。真实shader与gl.getError通过。WebGPU未测。
状态：继续施工；正式版未过门，不建议晋升。
