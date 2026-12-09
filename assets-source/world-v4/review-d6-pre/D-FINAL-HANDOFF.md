# D｜最终收件索引（正式收工门 HOLD）

固定功能源 431778b8231d3e4d465317bfeaf26a78ece9d502，AB实际观察 a3639b65cc99f73cad27e033fd4626e7da1c04f1，C ce5bbaa0582bb9775f828cc4fa2f643a7d1d7ff7，integration 53992122f72afcbb0922f275f969bb5f4e229fbf。本页只索引真实候选，非挂载授权。详见 [D-FINAL-RECEIPT.json](D-FINAL-RECEIPT.json) 的25份证据SHA、依赖和门槛状态；长期任务状态见 docs/交流区/现役/D-长期施工状态.md。

## 五个工包的唯一消费入口

|工包|入口|状态|
|---|---|---|
|D-P01|d06-stable-sky-package-receipt.json；D03/04/05|160分片1211放置219资产，首件112放置，旧星台保留；离线稳定|
|D-P02|d10-stable-station-base.json、groups/portals/core/boundary及四舰清单|62分片394放置131资产、39房室、19闭门户；离线稳定|
|D-P03|d13-stable-selection-base.json及其8份分段清单；d-final-ab-compiler-receipt.json|704/2537/813、2282资源；最新AB compiler 1452 LOD SHA/byteLength实际复验；冻结选择digest不变|
|D-P04|sky-space-core/PHYSICAL-EXPEDITION.md；D18/19证据与d-final-kit-candidate-x01..06.json|六真实点航程、24实体部署及闭合舰体末段通过；全球舰体、收放、正式权威未完成|
|D-P05|d22-mission-session-receipt.json；sky-space-core/combat.ts、mission-session.ts|原创20Hz战斗与幂等意图离线稳定；不授予真实奖励|

着陆kit额外5 GLB（27432B）、5独立S；不纳入D13冻结704分片。六域各4个互斥manifest，默认null，asset定义从d-final-ab-compiler-receipt.json的kitAssets解引用。X02远征/工程原零yaw拒绝不撤销，只允许180°修订候选。禁止把候选替代件合并为同一场景的24个实体。实际 landingPolicy: hull-required 需要完整运动见证，缺失直接失败；point route/capture不能用作整舰授权。terminalHullSegmentClear仅闭合近景舰体的30m末段、site-local线性与最短弧姿态插值；不含起落架运动和全局跨星碰撞。prepareHullLandingIntent仅源绑定意图，不能改变phase。原六区真实高度/旧返回E80/N64与唯一星台保留。

## 本轮最终实证

- 667dde555：24闭合舰体末段、16420积分段、505源文件hash、121拒绝；最小保守净空0.307m，最大横偏0.01031m。严格TS通过。该工包初次联合13/13，原回执误写14已纠正。
- 431778b82：最新AB编译器（固定1d4242742）真实消费D13和24个互斥kit。AB随后a3639b65c只追加北脊支撑与只读收件等，相关compiler/schema/support核心未变。全量冻结选集、LOD编码字节与资源digest保留。
- 最终受影响回归18/18，包含六区完整点航程（934279步，13116近地段）、末段舰体、意图554拒绝、原战斗/任务会话及参考系。两组kit原生S复验合计7128支撑/净空、4752扶栏拒绝、7128错域、0残留。无真实PC/手机FPS结论。

复现命令（D根，离线）：
node --import tsx tests/world-v4/space/verify-d-final-ab-compiler.mjs --verify-final
node --import tsx --test tests/world-v4/space/d19-hull-terminal-motion.test.ts tests/world-v4/space/d19-hull-landing-intent.test.ts
node --import tsx tests/world-v4/space/verify-d19-landing-kit-provider.mjs
node --import tsx tests/world-v4/space/verify-d19-x02-rotated-provider.mjs

## 不能宣称收工的实际门槛

D02/C06 两户旋转踏步控制器失败，AB未修对应walk-sim。D18/19全局地形上界尚未由C选定生成闭包证明，仍缺完整舰体飞行、真实gear收放、乘员/闭门/压力权威、环带合法路线及水/设施真实S联合。AB观察a3639b65c：A63/A64/A65/A74 WAIT_D_RECEIPT且待启动；A72/A73/A83 TODO。D23-27各项正式双访客、旧新坐标及真机性能没有批准与实际证据。D不能越权接写AB公共核心或签发真实权限。此页为可立即审核的离线收件索引，不是【本线收工候选】。保留旧冻结选择、旧权限/存档，禁止直接主干合并和部署。
