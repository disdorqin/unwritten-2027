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

### 待续（本线后续提交）
地下逐域清单与实游、装备生产闭环自然回执（同一访客前后差异/revision/重连/双客户端不增发）、西向首井基线实走、公共接线隔离实测。首井单项通过不等于本线完成。

本轮已读 Muse 新文件：无新增。
