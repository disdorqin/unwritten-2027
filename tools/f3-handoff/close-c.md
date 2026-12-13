# 4.0 最终收官 C 线交接（地下全域 / 装备生产 / 玩法闭环）

执行令：`docs/交流区/现役/4.0-CD最终闭环执行令.md`（提交 `6b03f6e0c41f13ab6e2fd97784cf5c676b5b2ab6`）。
基线：`e745d90ee29f1ec6396cfb807a67fdb39855079a`。分支 `codex/v4-close-c-depth`，工作树 `.worktrees/close-c`。
唯一集成目标 `town-blockout-integration`（Solar 串行合入）；本线只推自有分支，不部署。
Node v22.23.4 / PlayCanvas 2.24.3 / 锁文件 SHA `a529eb4f3b70…`（复用 window-c 已验证 node_modules junction，未改锁、未提交依赖）。

## 第一汇合：装备生产接口盘点（解阻 D 线，2026-12-13）

**结论先行**：装备生产链在冻结基线里代码齐备、专测全绿、正式 Presence（J-A02）已端到端接线。D 线可依赖现有接口，无需等 C 补公共接点。下列为逐项实测的签名、消费者、拒绝条件与接点状态。

### 1. 库存与装备持久化（owner：Solar 单写，C 只读消费）
`src/presence/underground-inventory-store.ts` → `createUndergroundInventoryStore(dir)`，单一 `underground-inventory-v1.json` 原子 rename，与匿名访客账本同一单写锁。

| 函数签名 | 消费者 | 拒绝条件 / 幂等 |
| --- | --- | --- |
| `grantPickaxeOnce(id): 'granted'\|'already-granted'\|'rejected'` | 营地旧镐交互 | 32-hex principal；已授予返回 already |
| `commitMiningAndInventory(id, mining, reward?): boolean` | 采矿运行时 | reward.kind ∈ {fragment,core}、mineral 合法、amount≥1；原子写 |
| `commitForge(forge, change, priorRevision, materialLedger=false): boolean` | `mounted-forge-runtime` | station revision CAS（`forge.revision===prior+1`）；profile 校验；`boosterOwned` 不可逆；需 collect 收据 `f2/<id>/<rev>`；materialLedger 走公共冰库存 |
| `claimNavigationCore(id, guard): boolean` | `mounted-vault-navigation-runtime` | 需 `state.vault`（守卫真实开门）；收据 `vault-nav/<id>/<encounterId>` 绑定 encounter；重复领取幂等 |
| `commitVaultOpened(id): 'opened'\|'already-open'\|'rejected'` | 原守卫 `confirmYielded` 回调（非网络动作） | 仅守卫 yielded + doorwayClear 后由世界权威调用；一次 |
| `equipmentReceipt(id, part): {receiptId,part,accepted:true}\|undefined` | D 星港 `goal-b-flight-inventory-host.ts` | 已装配则不再返回收据（防复制） |
| `commitAssembly(id, expectedRev, assembly, receiptIds, guard): boolean` | D 星港装配 | revision CAS；单件装配恰一张匹配收据；ignited 需先装齐 3 件且零收据；guard 二次校验 |
| `loadout(id) / fuelSeconds(id) / readAssembly(id)` | D 飞行运行时 / HUD | principal 校验 |

### 2. 生产运行时（owner：C 域，运行于 server 进程）
- `createMountedForgeRuntime({inventory, policy:{recipe,heating,ring,materialLedger}, now, supportsInteraction})` → `MountedUndergroundRuntime`。forgeId=`warrior-forge`；action 接受 `parseForgeIntent`/`parseMaterialStockIntent`；域 `underground/warrior-city`；默认 recipe `iceCrystalShards:2, stardustOre:2`，加热 8000ms（min .25/max .9/initial .62/heatPerStoke .26/decay .075/orePerStoke 1/refund down）。拒绝：phase 不符、材料不足、非本人 batch、重复请求（收据重放返回 replayed 而非二次消费）。
- `createBoosterForge(options)`：状态机 `install-core`(需 12 星座石全镶)→`place`(扣材料)→`stoke`(加热，可续燃/过热退款)→`collect`(得 booster)→`fuel`(星尘换燃料)；全程 revision + 收据防重放。
- `createUndergroundWarriorForge<Result>`：U-4 脚点/插座边界，三插槽同域有限点、可达校验；仅转发给 F-2 权威。
- `createInventoryBoundVaultGuardian` + `createMountedVaultCombatRuntime`：U-5 三阶段守卫（镐关节→雪球破甲→石/冰双核心），`requireDualCore:true`；伤害几何由实战宿主判定；只有 `confirmYielded(doorwayClear)` 触发 `commitVaultOpened`；任何网络 action 都不能开门。
- `createMountedVaultNavigationRuntime({inventory, supportsInteraction})`： palace 域内独立真实拾取交互；守卫完成**不授物**，必须另走拾取点 + `parseVaultNavigationIntent`。

### 3. 公共接点状态（第一汇合关键交付）
正式启动链 `tools/start-j-a02-v4-slice.ts` → `startPresence` → `src/presence/start.ts`：
- `start.ts:150` 创建 `undergroundInventory`；`:152` 构造 forgePolicy；`:153` 注入 cablePolicy（含 undergroundInventory/returnShaft/firstShaft/interlayer）；`:197` `composeMountedUndergroundRuntimes(..., undergroundForgeRuntime, undergroundVaultRuntime, undergroundCombatRuntime, ...)` 组装进 `options.undergroundRuntime`；`:189` `mountedFlight` 注入同一 inventory。
- `mounted-presence-cable-policy.ts:121` 用 `createMountedPresenceUnderground({..., inventory, forgePolicy})` 产出 forge/vault/guardian runtime；`:475` 汇总返回。
- `goal-b-flight-inventory-host.ts:19` `createGoalBInventoryFlightHost(inventory, tx)` 消费装备收据完成星港装配与飞行授权。
- **结论：装备生产→星港消费全链在同一 inventory store 上闭合，公共接点已接通，无需新增补丁。** 若 D 线在天空/星球侧仍报缺装备，问题在消费端调用或实游进度，不在生产端接线。

### 4. 首轮证据
- 装备生产 server 专测 `22/22`：booster-forge / gc03-forge-inventory / gc03-ice-material-stock / underground-warrior-forge / underground-inventory-store / gd-mounted-flight-ws / underground-reconnect-ws。
- 宝库导航专测 `5/5`：town-gc03-vault-navigation / mounted-vault / mounted-guardian / mounted-mine-combat-tick。
- 双 tsc（client + server）基线 0 错误。

## 第二笔：C 基线首井自然实走（PASS，2026-12-13）

命令：`node tests/browser/d-a01-run-isolated.mjs --friend-mine --west-crater-floor --west-staged-roundtrip`（受管 scratch，独立 guest ledger，headless Chrome WebGL2 硬件）。
结果：**1 passed（7.9m）**。同一新访客从 town E223/N180/H12 普通键鼠出发，四次权威转域：`town(0)→west(1)→underground/mine(2)→west(3)→town(4)`；首井坑底 H−91.2 落地、绞盘上笼、返回井乘降全部收到 receipt。596 段行走，起点/返镇同一 principal，阻挡 0、HTTP 错误 0、脚本错误 0；末次 4096 帧 p50/p95/p99/max=4.2/4.3/8.3/299.8ms（含长尾，非全域 KPI）。

- 去敏回执 `.evidence/close-c/baseline-first-mine.json` SHA-256 `39be2ffb1f6424c658e4bc0007086e04e0063bf59fd1febddd16d6171f691b1b`（596 段 legs 明细已裁去，保留转域/回执/帧数据/首井阶段）。
- 返程井上口实帧 `.evidence/close-c/return-shaft-land.png` SHA-256 `bbc9de4c4e937f67a14bf5352d81c15842ea9ac632c2aa5f3a79ee165f95a76d`：矿洞木升降笼、暖灯、岩壁纹理清晰，"E·乘坐升降笼"提示可见。
- 首井落地实帧 `.evidence/close-c/first-shaft-land.png` SHA-256 `827c7df816e577dd1abb43b9712b3389b35d379194d575debf96b042f9626be8`：**落地正对近墙/暗空，水面与轨道不可辨**，与审计报告 `dff43d07e` 记录一致。属执行令 §2.1 要核的"转头三帧矿壁/水面/轨道/灯具"视觉项——**回交 Solar**，C 不改主控碰撞或相机朝向。
- 受管 run `run-4b3ca8c9a3224fcfa7152be5c7760bf9`：测试 exit 0，但工具因 `--evidence evidence` 相对路径未匹配到证据标记 `EVIDENCE_MISSING_OR_UNSAFE`（证据实际齐全、已手工提取到项目目录）；scratch 现为 retained，`finish` 与 `--recover-missing-marker` 均返回 `EVIDENCE_MANIFEST_MISMATCH`（工具 fail-closed 保护，未绕过、未全盘删除）。记录归属为本线 baseline，待 Solar 核销或工具所有者处理。

## 第三笔：第二井升降往返（PASS，2026-12-13）

命令：`node tests/browser/d-a01-run-isolated.mjs --second-shaft-ride`。结果：**1 passed（59.7s）**。`underground/mine`(H−91) 上笼→`underground/mine-2`(H−140)→返 `underground/mine`(H−91)，tripId 1/2 各收到真实 lift receipt 与 `world-domain-transfer-result`（rev 2/3，kind=accepted）；笼体几何真实升降 eye −89.4→−138.4→−89.4，灯具随乘降开关；0 错误。这是通往 warrior-city 的必经段。

- 去敏回执 `.evidence/close-c/second-shaft-ride.json` SHA-256 `942be7099bb6a9dd22820beb4845c217c5778844bb27e42f41f4182de09c6eb6`（wire UUID 明细已裁去）。
- 下降中实帧 `.evidence/close-c/second-shaft-mid-2.png` SHA-256 `9589dda53a78a2e2032ebe934cc4e2f362731939ffdd816faeb755717a7662b5`：木笼体、井壁纹理、"黑河升降笼·运输中"进度条清晰；HUD backend=webgl2 / NVIDIA RTX 4060 Laptop GPU / chunks 99 mounted 99 failed 0。
- **范围标注**：该用例起点是受控 operator checkpoint（fixture "saved upper operator; no trip or inventory seeded"），**非从 town 自然到达**；只证明 mine↔mine-2 升降 receipt 与几何，不证明 corridor→warrior-city→palace 自然贯通。
- 受管 run `run-44e798f2289e4745b34b2b0422eebbff` 同基线：测试 exit 0，工具报 `EVIDENCE_MISSING_OR_UNSAFE`（相对证据路径未匹配）→ retained，finish 受 fail-closed 保护未强删；证据已手工提取到项目目录。

## 第四笔：装备生产闭环核验 + 地下逐域清单（2026-12-13）

### 装备闭环（§2.3）——服务端全链已覆盖，无需重复造测试
逐项核验现有测试对执行令要求的实现（非新增重复测试，遵守最小改动）：
- `gc03-forge-inventory.test.ts`（22 处链环节）：矿核→`commitForge` 造 booster（扣 2 冰晶+2 星尘）、加热/重连 replay、`claimSummitWing`、`commitVaultOpened`→`claimNavigationCore`（守卫完成不授物、需独立 claim + guard）、三件 `commitAssembly` 消费（收据一次性、防其他 principal 挪用、ignite 需装齐 3 件）、重启后 `loadout().aircraftAssembled=true`。
- `gd-mounted-flight-ws.test.ts`：真实 WS 装配 ignite→飞行→滚动重启→持久化恢复（含 poll/WS 双通道）。
- `gc03-flight-ledger.test.ts`：燃料/快照/落地原子持久、拒绝 replay 与错误 owner。
- 浏览器交互 UI 接点 `original-deep-interaction.ts`：锻炉 5 插座（安装十二星石/放料/鼓风/领取/补燃料）、守卫 3 阶段（镐关节/雪球破甲/石冰双核心）、导航芯领取、晶门返程开关，均有真实 "E·" intent + mounted 实体校验。该批仅核验上述模块及接口，公共客户端自然通关尚未闭合（见第十一笔晶洞缺口修复）。
- 装备专测本轮实跑：server 7 文件 22/22 + vault 5/5 + 走廊/武士城/深度门 15/15 全绿；双 tsc 0 错误。

### 地下逐域清单（§2.1-2.2）——模块与运行时齐备
- 执行令点名的 5 个 world 模块全部存在：original-lower-return-intake / original-second-mine-gallery / original-depth-portals / original-warrior-city / original-warrior-forge-art。
- `mounted-presence-underground.ts` 组装 7 个运行时（首井/游戏性/锻造/守卫战斗/矿战/晶洞/泵渡），域覆盖 mine / crystal / mine-2 / warrior-city / palace + 深度链接。
- 静态 V/S 契约专测：第二井站+铁矿廊 187.6m 往返 0 阻挡（1877 采样）；武士城 483m / 4126 帧 / 0 阻挡 / 5 锻炉插座 / 8 可见资产 / 原子 V/S 闭合。

### 公共接线补丁状态（§1 单写者）——零补丁
逐行核验 `tools/start-j-a02-v4-slice.ts` → `src/presence/start.ts:150/152/153/189/197` → `mounted-presence-cable-policy.ts:121/475` → `goal-b-flight-inventory-host.ts:19`：装备生产到星港消费在同一 inventory store 上闭合，**公共接点已接通，无需 C 交接线补丁**。本线不产 `close-c-host.patch`（无可补丁内容），不碰 Solar 单写文件。隔离宿主实测已通过 runner 完成（首井/第二井真帧）。

### 未验 / 交 Solar（不冒充完成）
1. **corridor→warrior-city→palace 普通访客自然贯通**：现仅有受控检查点/隔离 CPU fixture 证据，无浏览器级自然实走（无现成 seed、无 E2E spec）。属执行令定义的跨线联调项，需 RC 后同一访客实游，不在本线造种子证据。
2. **首井落地视觉**：正对近墙/暗空，水面轨道不可辨（见第三笔），回交 Solar 核首帧工作集与主光，C 不改主控碰撞/相机。
3. **装备链浏览器 E2E**（矿内取材→锻炉→守卫→导航→地面装配的完整键鼠回执）：依赖上项走廊自然贯通，列为 RC 联调。
4. 受管 run `run-4b3ca8c9…` 与 `run-44e798f2…` 因工具证据清单校验 fail-closed 处 retained，证据已提取到项目目录，待工具所有者/Solar 核销，未强删。

首井/第二井单项通过不等于本线完成；合流后 RC 复验见任务 #30。

## 第五笔：2026-12-13 用户最终收官令接任
C 单写公共客户端、地表、地下及客户端资源路由；D 单写服务器公共文件；Solar 仅审核。沿用 close-c 工作树，合入 4d9d9674c 与 ef13e8674，合流 1db941201 无冲突。旧 window-c/v4-final-underground-play 保全，不迁移在飞未提交文件。站台 TS2339 用真实 ready 判别修复，双 tsc 通过；原侧车道 dock.collision.json 工作树 CRLF 导致 SHA 不符（1589 vs 1588B），增加目录字节固定属性，恢复 Git 原始 LF 字节，保持 V/S SHA 完全不变。mounted-mountain-authority 真 Node 复测 1/1：两阶段现场维修、base/middle/summit 站台脚点及服务时钟乘降、191 双向样本、22 历史拒步通过；不是浏览器连续行走。mounted-mountain-route 6/6 先前已通过。用户新令要求将未验项目直接闭合，旧回交 Solar 条款不再适用。

## 第六笔：首井真实廊道朝向修复（2026-12-13）

复用 `loadOriginalLowerReturn` 已认证的矿廊路线：首次服务端接受 first-shaft 转域才将初始朝向转向原廊道；不改落地坐标、资源、S、回执、普通跨域或重连朝向。`firstFallGalleryHeading` 由原路径与水床坐标推导，Node 真实资源专测断言航向与原廊道一致；无可用路径保持服务器原朝向。`d-friend-first-mine.ts` 新增自然抵达后 yaw、域/revision、脚点不变检查，并通过真实鼠标输入留三方向实帧。普通出生→落井→返镇 E2E 尚须复跑，不将本轮静态几何通过记作视觉通过。

本轮双 tsc（客户端及服务端）均退出 0；真实专项 `node --import tsx --test tests/world-v4/original-lower-return-intake.test.ts tests/world-v4/original-first-bed-intake.test.ts tests/world-v4/mounted-mountain-authority.test.ts` 3/3 PASS（退出 0，返井 84.0087m/678 帧、无阻步）；git diff --check PASS。保留站台/碰撞修复及已合审计，服务器无修改。后续使用受管独立正式 runner `--friend-mine --west-crater-floor --west-staged-roundtrip` 验证实帧，再串接首井→第二井→暗河→武士城→宝库自然入口；同一 RC 复跑。

## 第七笔：普通访客首井→第二井→返镇验收脚本

复用原始 V/S 调查算法至 tests/world-v4/original-mine-route-survey.ts，不新建地图、不注入角色位置。压缩路线仅合并同向段，保留转折。原始资源专项重跑 PASS：42805 个可达格点、6 条往返、1170.833m、0 阻挡，第二井入口距原权威脚点 0.046669m；客户端 tsc、git diff --check 均 PASS。新增 runner 参数 --friend-mine-deep，与 --friend-mine --west-crater-floor --west-staged-roundtrip 同用，普通访客以键鼠走过首井至第二井，检查真实 lift 回执、两次乘降、原路返回与 6 次连续转域（rev1..6）。本项浏览器全程尚未运行；不把离线行走专测算作自然实游通过。

## 第八笔：公共客户端无损热点优化（2026-12-13）

SupportIndex 通行门改用 64m 空间网格，单次最多覆盖 256 格，超大门及异常范围回退原线性遍历；保留原严格垂直/水平边界、域/房/层、独立 S 豁免、同 ID 更新和注册顺序。DomainLoader 一次空间查询、按字段等价比较 scope，保持垂直优先与歧义 fail closed。地形已稳定的 owner 列表不再因重复流送回执失效，实际 owner 变更、LOD 移动与卸载仍生效。没有修改模型、画质、步进阈值、公共服务端。
实测 112 门/5208 查询逐项一致；同一数据 5 轮各 50000 次中位 69.033→30.899ms（2.234×，局部 CPU 操作）。前代优化复测真实城镇 36341 碰撞体诊断 2373×、坑底 20357 三角 71.8×，非本批新增、非端到端加速。31/31 物理、行走、支撑回归 + 10/10 scope/地形/门户专项、client tsc、diff check PASS。当前 D 远端 cdca3fa2b 无客户端增量；不写服务器。基线 d705e3012 已正式构建并启动无 seed 深井浏览器，尚未签完整实游或百倍全局性能。后续同画质同路线比较。

### 9. 积雪 GPU 上传减量与地表继承复验
- 锁定 PlayCanvas 2.24.3：非交错归一化 UINT8 RGBA COLOR 流采用 `VertexBuffer.unlock(offset,length)`，只更新颜色区间；不符合布局则保留原 `setColors32/update` 路径。4225 顶点实测缓冲区 118300 → 16900 字节（7 倍上传减量），四种积雪程度完整顶点缓冲逐字节等价，几何、索引及包围盒不变。6/6 专项、client tsc、diff check 均通过；仅为字节减量，未宣称实际 GPU 帧耗时 7 倍。
- 3.6 地表、森林、镜湖、岗亭、酒馆及后山资源配对专项 19/19 通过；静态复查不能替代全域自然实游。遗留原始 registry 五项 cloud-terrace-art、wing-rack、interior-dressing、carry-formation、flight-site 仍需逐项核对真实 owner/消费路径，不能一律视为缺模型。
- 自然实游使用优化前固定构建 d705e3012：十段西坑自然接近、坑底、首井绞盘均无阻挡；按真实昼夜等待开启，已取得首井乘坐升降笼交互。未将中间状态当作完整第二井或装备链 PASS。
- 已 fetch D cdca3fa2b，尚无应由 C 接入的客户端补丁；不修改 D 服务端、不部署。

### 10. 首井自然实游及深井测试修复
- 管理运行 run-9b6e77d7b49d4831b86c8487babea700，d705e3012 固定包：真实西坑入场、原定夜间开启、首井 board/receipt/land、落地朝向左右前复验全部实际完成；domain underground/mine rev2，(-119,189,-91.1999969482)，blocked=0，HTTP/JS error=0。完整 run FAIL：Playwright ESM 转换链缺 JSON import attribute，发生在加载后续深井路径调查时，不能记第二井 PASS。证据已按 managed receipt 收集、scratch 已清理。
- 深井 survey 移至独立 tsx 子进程，在自然实游开始前运行；仅传递 72 个验证后键鼠目标点，不修改服务器/玩家状态。Playwright --list 1/1、实际子进程预检 72 点、原 1170.8m 路线调查复验通过。完整自然第二井/返程仍须重新实跑；不改变生产 JSON 加载方式。

### 11. 晶洞公共宿主与猴石原始接线（2026-12-13）
- 重新核实正式 vertical-slice-main：原晶洞模块虽然存在，但未纳入 admittedDomains、lazy intake、原门口双向 transfer 与静态资源 allowlist。按原资产/权威恢复，不新增地图。旧 window-c 的门洞 WIP 逐项比对基线后仅回收八个指定文件（原树不动）；矿壁 50646 顶点共享原 VB，仅移除原门洞 20 三角/14㎡，额外索引 101172B。矿口 stage 跟随原门实体、原 V/S 及服务端快照，关闭/半开不新增通行。晶洞已知域用于重连握手；通过实际源脚点、当前 revision 私有 crossing 与目标 staging 才发送转域。
- 资源路由精确闭包 260→267（66,903,177B，原 5 GLTF、support 与 mine-gate），不允许任意路径；verify-v4-package 同步。晶门与晶洞等 10/10、修复 TS 后门洞 2/2、首井/返井原 V/S 2/2（84.0087m/678 帧）、晶洞 1676 采样/1762 帧/219.412m/0 阻挡/5627 实例，双 tsc 与 diff check PASS。commit 9b66b6b1d 已推送。
- 猴石采用原晶簇座、真实站位/原点、当前私有 atOrigin；共鸣窗口及物品 revision 由既有服务器决定。专用 authoredArt 白名单仅允许 crystal monkey pickup，仍须 host 的实体 lease 与支撑校验，其他 authoredArt 默认拒绝，不能本地授物。专项与晶洞复验 7/7、client tsc PASS。commit 01b98d2da。
- 本轮无普通访客自然晶洞/猴石通关证据；受管工具 status 仍见两个 active_or_uncertain 预留（8GiB、768MiB），遵照共享 GPU/重构建串行规则，不强占或清理其他运行。此前首井实游只到首井，第二井完整普通路线待同 RC 再跑；山域、其余星石/地表资源、全装备链、长帧及毫秒级全图性能待实际复验。当前 D 远端 6a1f45d84 无待接客户端补丁；C 未改 D 公共 authority/server/start/ledger、未部署。专用 west 静态资源入口由 C 增补。前文模块齐备不能理解为全线完成。

### 12. C/D 合流、梦境/未央号正式客户端消费与固定候选复验（2026-12-13）
- 精确合并 D `3a1b53ebe` 至 C（`1d050678a`），无冲突；D 公共服务端原提交保留。`d1fbc7c00` 接入三位原梦境居民、当前域/revision 私有对话票据、逐句确认/取消/失焦/断线清理及十个原未央号舱室按域惰性 intake。台词仍为候选，客户端不推进权威 mask。未央号三层复用唯一甲板支撑，无第二地面。`f247a6a87` 修复 D 清单 NodeNext JSON attribute/扩展名。双端 tsc、梦境/舱室联合 6/6（61576 个采样点零差异）通过。
- 受管普通访客固定构建 `f247a6a8760a9aac33637f6a6ca18720fc9e0ebd`，1732 模块，Vite 7.33s；真实 HTTP 验包 173 项（core45），run `run-0c1f8064e3544fb0acd3cc9ec673075a`，`.evidence/managed-temp/run-0c1f8064e3544fb0acd3cc9ec673075a/result.json`，package SHA256 `afb39d078d6f5668e22ed9b640d8df3089d8eaad65c07966c1cc3d9f05006bf1`。无 seed，十段西坑接近、原盘山下降至 H−24.22、绞盘站位到达，west rev1，阻挡/HTTP/JS 错误均 0。真实 WebGL2 4096 帧西坑边缘窗口 p50/p95/p99/max=4.2/4.3/8.4/308.2ms，CPU update p95 1.2ms、GPU p95 2.174ms；局部窗口不是全图 KPI，长尾仍未闭合。
- 自然实游 FAIL：`d-friend-first-mine.ts:127` 真实按 E 后 18s 未打开井口，最终 offer 不再显示；未确定是夜间窗口、客户端连续样本或其他动态条件。未改夜间/授权/碰撞规则，不重放旧证据为通过。first-mine.json SHA256 `fd9df1fff91158f76034437b6a719fb96dac2e34b34e8cde7bec05856396a692`，受管 scratch 已正常清理（退出 1）。该轮未到首井/第二井，旧固定版本的自然首井或种子第二井只保留原证据范围。
- 追加修复公共跨域 intake：复用同一在飞 Promise（原 busy 分支返回 undefined，目标 preparation 可误判资源未就绪）；保留退避/唯一安装，未央号 fetch 接入 AbortSignal。mounted-mountain-route 6/6，绞盘/真实 WS/未央号支撑专项 16/16，diff check PASS。此追加源码未用于前述固定构建自然测试，须区分 SHA。
- 尚不能签最终收工：合流候选真实深井整链、晶洞猴石、暗河渡船/战士城/宝库、地表五项缺失归属及山域普通通关、全图长帧/移动端、宇宙完整出发与返航未获统一 RC 自然证据。百倍端到端未证明；D 既有 server P95 106.6983ms 仍高于 100ms 目标。保留候选分支，不部署，不合主干。

本轮已读 Muse 新文件：无新增。
