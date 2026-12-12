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

## C2 原地表缺件

- [钟楼顶实帧](tower.png)确认蓝顶、金尖与原钟，clocktower 31 个绘制批次。原 root 1 的 GLB SHA-256 为 `78521f433afce73650d37b0d3a4a465c1d2b7a7eed58812bae5bd2f1baa1c192`。不重复挂载。镜湖 4585 个原冰面点已有 1 m 网格，[原雕塑岛](lake.png)也已绘制。
- `original-mirror-ice-edge.ts` 与 `friend-c-mirror-ice-edge-host.patch` 复用 mirror-lake-core 已有原图的挂载周期和地表工厂，补两端净缺 587 个 H10 支撑点，跳过旧地表、西走廊、伸出边缘的 39 个侧车点。域、权限和岛上已有资源不变。Node 原策略逐点通过。E50 N135/230 由无支撑变为原岛支撑，N185 仍为原西走廊。普通新访客 E48 N180→135.13→180.12，站高均为 10，未改脚点。北端只查采样及离线双向步进，未跑北端真人路径或刷新。
- `extract-guard-staging.mts` 从原 ZA29 提取两组常驻箱炉，每组 8 件、96 三角、原色与纹理，无新增 S。输出 `original-guard-staging.json` SHA-256 `37d49778c43824eb49c7d08e97d71c19a75f95236c2b402b846ace00cbc7ea46`。仅绑定已挂载、摘要相同的 LOD0。[坑沿](rim.png) za29-crater-staging E−68.5 N161.9 H10.777，original-west/q1-crater/0:0，`2d06f953ec82485f4c79911d6fcd73698fa1b7607b7ac2cb2e0cfee451565da7`。西域实帧 1 个 draw，回镇释放。坑沿画面偏暗，远处缺地块，留 Solar 核环境与驻留。后山门前 za29-mountain-staging E303.2 N664.85 H347 仍在 mountain，front-r2/mountain/d-r30-ridge-256-654，`d56da0c351fab6aa4267234185c99c3a0054dfdfa9b0ad141283f71c3ce74129`。后者只过离线匹配与生命周期，不算实帧。值勤角色、矿门和坑底玩法未接。
- Solar 在 C1 后依次套 `friend-c-guard-staging-host.patch`、`friend-c-mirror-ice-edge-host.patch`，另有可选 `friend-c-pinned-eol.patch` 保持 Windows 的西接缝和上层原件 LF，未改摘要。四份补丁分别在开发锚检查，并顺序试套过 `9134560c0` 两个公共文件的临时副本。未合入任何公共文件。
- 复跑 `node tools/c-handoff/run-friend-c.mjs west-ice`，沿用 C1 独立 scratch 规则。[去敏记录与图片摘要](surface-proof.json) SHA-256 `f4019cde640664019e5ee7fa5bb5577da46a13d0e6c479bd9076f24e1943ace2`。正式构建，Chrome WebGL2 780M 1280×800，三张图均为同一访客的诊断机位，实际西行只走到 E−9。首次返回遇 not-at-supported-west-seam，虽到 town rev 2，松键时 E3 越出接缝就绪区，原断言超时。仅缩短按键松开轮询间隔后全程通过，同访客 rev 0→1→2、阻挡 0、页面与 HTTP 错误 0。未证明快速跨域不会重现。3918 帧 p50/p95/p99/最长 ms，显示 16.7/17.1/17.5/200，CPU 更新 1.4/5.6/8.5/49，提交 2/4.4/6.1/190.8，GPU 2.76/5.68/7.11/180.74。
- 临时套入三份宿主补丁后双 tsc 通过。C1 旧宿主断言已改为同时验证独立补丁或实际合入后的唯一绑定，禁止直接构造第二套树。

## C3 4.0 地表逐件对账

前两批已推 `6633075fc32a41dda47cea5992808d557351cf92`、`9c33a79329ba02a3ec3af28b7fa2063b0a71ee82`。本批复跑 `node --import tsx --test tests/world-v4/c-friend-surface-intake.test.ts tests/world-v4/rear-art-pair.test.ts`。含 C1/C2 及旧地表专测合计 26/26 通过，撤下临时接线后再次跑 C3 和宿主边界 9/9，客户端与服务端双 tsc 通过。

- 原登记表 SHA-256 `67e6a9c94f40d7297f6a93bf1f3a670ec99b444aa0ea77c54cba8e614fe4bd55`。排除地下后 37 分片、42 个唯一实例，逐条核原文件、LOD 字节和摘要。正式选择另验镜湖/冰宫、铁路站唯一性、陨石坑 50 区、后山 104 地表分片与资源 pin。历史表中云台美术、翼架、坑内陈设、搬运队和星港场地五项仍标 unresolved S。坑内陈设走现役 Q1 分区，禁叠旧表。云台与翼架的旧局部变换、搬运队和飞行场地的动态归属，请 Solar 与 D 对照后再定，不把它们挂成空碰撞。
- 既有 Q1 后山四区经 `loadQ1RearArt` → `indexVerifiedVisualAlternatives`，在 summit 才取用。原位表 SHA-256 `fa2afdbdaee58d924ad0ee9cca284d4e83213591a2ff4e7120d4599b0f9f100f`，原型库 `c326e94fb6a3f61ce84a85a3c743e39b7de0eb29b9ea2a372e5640037f649bbf`。39,348 个稳定 ID、1,079 组逐件比对位置、四元数、尺度和近远归属。近 32,876、远 15,903，交集 9,431 只切档不叠画。39 份 GLB 摘要正确，11 类 33 份有实际落位，ice-tower 与 shrub-cluster 原始落位为 0。未见这套既有位点丢失，不重烘。仅验离线真实选择与供给，未从出生走到 summit 拍摄，也未验全量性能。
- 镜湖虎提示和星港暂存台、空架、装配架四件原始 GLB 的 pin 与状态节点可复核。交付物标注 mountAllowed=false，不能把空架和装配架叠挂，虎提示另有现役投影。离屏调色与林屋迁址仍为候选。未启用隐藏候选、旧登记表入口或抢写权威。
- 下一步由 Solar 串行收件，复测前山中段、N650 两域接缝、N668 后山南门及 summit 真实驻留。坑沿暗光与跨域松键时序保留复验。未更改已验街景、酒馆、灯塔，未部署。

本轮已读 Muse 新文件：无新增。
