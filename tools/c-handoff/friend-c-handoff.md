# 朋友 C 地表交接

基线 `95b3a3fc570628d934d41ee8eb628228017fb1a1`，远程手册 `c542827cf`，只推 `codex/v4-friend-c-surface-parity`，提交 SHA 见推送回执。Solar 审核后接公共面，不部署。下列实测只在本树临时套对应补丁，分支没有修改公共宿主。Windows 请用 LF 原 blob 检出固定资源，尤其 west seam 的 manifest、strip.gltf 及碰撞 JSON。未改 pin。

## C1 前山林木

- 3.6 `dbd2c6e018a0fa989d333f3818a748050cdfc37b`，原铁路、支线、ownership 和 mountProductionRidge / mountRidgeForest，正式 rearConnectorCandidate=false。原 140 项 JSON SHA-256 `3dc7fbe7d73b7511a890a29def86a81725fdfc6985e4d8f36fbdfde473438d8e`。R2 支撑 `5d3cfc2dcde9c7f1b54c60326181cf4b157324f92f4922b95d332d9282974818`。剔除连接线避让 6、高程改变 13，索引见 placements 文件头。原位 121 项（76 松、21 旗松、10 灌木、14 岩石），SHA-256 `db48527bcc1db547247e5541f448e8653c45331a926474b61fb01af579d7161c`。保留逐件朝向、缩放、原型、变体、RGB 和 64 m 分块 90/114 m 迟滞。
- `original-front-forest-runtime.ts` 跟随已认证 front-r2 表面，N270 地形分块与原林木网格取交集。每个落点仅当前域一个 V、至多一个树干或岩核 S，不供地面，不改服务端。两域重叠、切 summit、返回、卸载与释放通过 PlayCanvas NullGraphicsDevice + 原 SupportIndex 专测。先在干净树跑 `node --import tsx tools/c-handoff/extract-front-forest.mts`、`node --import tsx --test tests/world-v4/c-p0-front-forest*.test.ts tests/world-v4/c-p0-surface-closure.test.ts tests/world-v4/c-friend-placements.test.ts tests/world-v4/c-friend-forest-leases.test.ts`（14/14，旧测试要求公共面尚未合入）。
- `git apply --check tools/c-handoff/friend-c-forest-host.patch` 已过。Solar 套同名补丁后，按手册为每次调用新建独立盘内 scratch，设置 DEVSPACE_MANAGED_TEMP/TEMP/TMP/TMPDIR，分别跑 `node tools/c-handoff/run-friend-c.mjs forest` 和 `node tools/c-handoff/run-friend-c.mjs forest-walk`。沿用正式 runner 的 Vite、v4-slice、真实回环 Presence 与 Chrome，仅选择专测。
- [证据](forest-proof.json) SHA-256 `88f2f2e03ad71595b7d7a70c89efd052cff307466c08428933015c9dc69474c6`，图和补丁 SHA 见文件。固定诊断镜头 E526 N410 H49，WebGL2 Radeon 780M，夜幕，1280×720，[有树](forest-on.png) / [关闭 V](forest-off.png) / 恢复，实际裁剪后 7→0→7，60 个阻挡体不变。631 帧 p50/p95/p99/最长 ms，显示 16.7/16.8/150.1/266.7，CPU 更新 1.7/9.5/16.4/27.2，提交 3/4.7/130.7/259.5，GPU 4.60/7.08/12.40/164.30。仅局部，含加载尖峰。
- 独立新访客鼠键实走，1280×800，从出生经 N267 至 [E496 N341](walk-near.png)，退至 N298 后[原路返回](walk-back.png)，同树 `original-front-forest:pine:499.79:419.18` 远→近→远→近，单一 S、0 阻挡。全程在 town，不算 N650 换域。此前向首站更深处试走，E499.177 N345.882 H26 向 E507 停住，距林木逾 70 m。宿主曾提示 prewarm draw set changed 和 awaiting-ground-support，未证明首站至后山自然贯通或持久化，交 Solar。未做独立 3.6 浏览器复拍。

本轮已读 Muse 新文件：无新增。

[跨区](forest-cross.json) SHA-256 `74ba3eb358b8a93f9dfac6dacabc3dfa46b96a5df8674dceea66660ab268e68c`。另一次联合 C1 + C2 箱炉候选，运行 `node tools/c-handoff/run-friend-c.mjs west`，普通访客同连接 town→west→town，rev 0→1→2，阻挡和 HTTP 错误均 0。林木活动组 24→0→24，目标树干 1→0→1。仅证明西域往返与林木随域退场、恢复。
