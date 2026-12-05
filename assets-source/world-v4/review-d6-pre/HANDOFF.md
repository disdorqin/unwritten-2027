# D6-pre → 总控 / AB / C

**最新最终收件：先读 [D-FINAL-HANDOFF.md](D-FINAL-HANDOFF.md) 与 [D-FINAL-RECEIPT.json](D-FINAL-RECEIPT.json)。正式收工门仍 HOLD。** 以下为历史 R6 入口：[R6-HANDOFF.md](R6-HANDOFF.md)。 四批独立交付均已推送，175 份真实源数据与两项离线首件已备齐；联合准入仍 HOLD。下文保留 D6-pre 原回执历史口径。
以同目录 REVIEW.md 为本轮唯一回执。原 D R5 22包704分片已冻结，选择仍在 review-d-r3/selection.json + integrity.json。只读审查，不直接导入游戏。固定AB 1f451eec5。D 分支 v4-sky-space，禁止直接 merge integration/release、开旧墙、改旧权限。

## 最新实测增量（优先阅读）
REVIEW.md 新版公共契约章节及五份 ab-*.json 回执为本次续建证据。D提交 ddf9b6c24 / 6c44e9df6 / 5cb30efb2 / 210a565f9 / dfe71d25a；AB代码固定75a6f8c7、fb73264e，93a883a3仅文档。公共编译704分片、806资产、2529放置通过；631个sidecar有至少一种公共契约实测（含明确纯视觉），175未进入样件，不能理解为631完整物理通过。
- AB优先修复共享定义owner/dependency冲突误接受；继续原网格/BSP/动态及实际房室流送、共享S的placement scope。
- C固定donor收件已确认，保留6门权威与扫掠验证，不覆盖C原版。
- 总控裁定旧域范围、旧返程、正式逐域准入。candidateOnly=true / mountAllowed=false，当前联合准入HOLD。
- 新测试命令见REVIEW.md，固定样件复验通过不等于实际游戏验收。

## 消费顺序
1. C：先取 c6-b02-fixed-donor.json + C6-B02.md（固定347130b6）。不复制模型、不用D R5八母版覆盖。
2. AB：registry-candidate.json 是审查外层，registryPayload 是离线chunk样件而非正式注册。sidecarIndex + resourceIndex、placementAliases、parentAlternatives 提供独立S/资源/命名空间/父子依赖。先处理B01/B02/B03；provider-fixtures-receipt.json 给精确坡与旧返程差异。禁止直接把 envelope 解包挂生产。
3. AB：room-streaming-candidate.json 的39组是31组精化，不叠挂历史房室。near/room工作集保原物理S，far互斥外壳+现有鼻锥+玻璃；禁止递归P使全舰内景提前载入。四舰同相机CPU对照 ship-previews/index.json。远景388180B仅V磁盘依赖，独立S不减少。
4. 总控/AB：activities-candidate.json 内旧6协议、12新语义及189动态均禁用；stationPortals保原封闭状态；六候选 landing/return 不替换原manifest。B04需总控批准，B06需R6另令。
5. 回验：公共稳定SHA后先跑原固定样件/新AB provider与合法入口，按真实host测试，不重复大规模建模。当前只承认离线证据，原旧G1/G2与双访客/手机门槛未降低。

## 复现（D 根）
python tools/asset-pipeline/import-source/sky-space-d6-donor.py
python tools/asset-pipeline/import-source/sky-space-d6-registry.py
node --import tsx tests/world-v4/sky/verify-d6-contract.mjs
python tools/asset-pipeline/import-source/sky-space-d6-rooms.py
python tools/asset-pipeline/import-source/sky-space-d6-activities.py
node --import tsx tests/world-v4/sky/verify-d6-activities.mjs
python tests/world-v4/space/verify-d6-provider-fixtures.py

其余真实几何回归见 REVIEW.md。所有上游参考只读、源资产未改。当前可停止D离线准备，等待新的AB稳定SHA或正式逐域授权，不重启模型建设。
