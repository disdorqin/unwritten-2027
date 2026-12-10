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

状态：继续施工；正式版未过门，不建议晋升。
