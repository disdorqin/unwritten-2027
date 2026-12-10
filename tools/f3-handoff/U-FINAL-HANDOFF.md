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

状态：继续施工；正式版未过门，不建议晋升。
