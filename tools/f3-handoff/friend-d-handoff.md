# 4.0 D 线接任与验收

2026-12-12，开发锚 `95b3a3fc570628d934d41ee8eb628228017fb1a1`，分支 `codex/v4-friend-d-new-domains`。依据 Solar 接任手册 `c542827cf`。已核对原 C、D 两线均为开发锚祖先。朋友电脑沿用 D 盘现有仓库及获准复用的干净核查树 `.worktrees/d-27104b43`，旧提交留在 origin/lane-d。候选 SHA 见推送回执。只交 Solar 串行审合，未改部署、公共权限、晶洞门或重套地下补丁。
本轮已读 Muse 新文件：无新增。

## D1 西向入口至首井

正式本地 v4-slice，Node 24.19.0，PlayCanvas 2.24.3，Chrome 无头 WebGL2，1280×800。每次使用新临时目录和空访客账本。按远程手册 §3 设好四个临时目录变量后，在该进程复跑以下命令。

```powershell
$env:UW4_FRIEND_MINE='1'
node tests/browser/d-a01-run-isolated.mjs --west-crater-floor --west-staged-roundtrip
```

复用原 west 分段寻路、坑沿步道、105 点螺旋道，键鼠操作并等真实夜窗。目标序列为 town 0 → west 1 → underground/mine 2 → west 3 → town 4。只读取 Presence 回执，禁止模拟脚点写入、准备模式或预置存档。D 专测要求转域回复、两趟计时、同一访客、落脚、拒步计数与 HTTP/脚本错误分别通过。

| 原件 | SHA-256 |
| --- | --- |
| original-first-shaft-r1/manifest.json | `9473ea4028a9e0e2cbdd7e46a7d62fe6688cf68881b05a82139cf5f8a434e396` |
| original-first-shaft-r1/support-r1.json | `efa799edbafc0899787cad87e47c64457711cd59de2fbde18494f4f896d6ce34` |
| original-return-r1/manifest.json | `ea468e1f3a29922e0ae76f16868bf1d4158cb85eafcd9fe75a84140063c506a9` |
| c-original-return-room-policy-r1.json | `6b609fc68c0ebffd8e23349134c9f1094d6024d5370ccf69b2ad2a6bf8c16ce8` |

同一新访客在坑底直走曾撞障碍，改为按现场支撑查询规划绕行，短距离用步行微调，保留原判定和到点误差。复跑从 E−135.80/N193.48 经 E−133.80/N188.98、E−128.30/N184.98、E−125.80/N182.48 走到绞盘。原夜窗长按 E 开盖，E−120.06/N182.65 上笼，收到 first-shaft 后确认入矿。水床 E−119/N189/H−91.2，沿原岸廊步行至 E−123.92/N178.60/H−89.37，收到 return-shaft 后确认回 west。各乘笼按原 25 秒计时。全段至坑底回程零拒步。暗河、第二井、武士城和宝库未走。

**画面待查**。落地瞬间水床画面大面积暗空，回程可见绞盘和灯具但坑壁偏黑，不能由通行签字推定视觉通过。需 Solar 核首帧工作集与照明，D 后续核稳定帧。
- [水床落地](first-shaft-land.png) SHA-256 `4394cf0fa3d5f94b373e11c838e5855c6b809cccf8e31eb302681eef816f300b`
- [回程井上口](return-shaft-land.png) SHA-256 `259a5214c6a049f2b4c82a348055f8cfc68d54a1cebffc38e52007ba7059e91a`

[脱敏转域和落地记录](friend-d-roundtrip.json) Git SHA-256 `4e6bf9325059c4ee8a644c11b196b6502f40a95cdc0b2579f2ed77db1c63c2b6`。7.0 分钟自然实走通过，WebSocket 返回 west 1、underground/mine 2、west 3、town 4，同一访客返镇 E8/N159，全程零拒步、HTTP 和脚本错误均为零。返镇末次采样帧间隔 p50/p95/p99/最长为 16.7/17.2/17.5/133.3 ms，硬件 WebGL2，GPU 型号未取得。未做全图性能验收。

## D2 天空城、未央号

正式本地 Presence 的 HTTP 五件均为 200，实收原字节与内置 pin 全部相符。按 §3 的新 scratch 运行 `node tests/browser/d-a01-run-isolated.mjs --friend-sky-resources`。只用 request，不依赖存档。入口和返程门分别为 `original-s1-to-docking` 和 `original-docking-to-s1`，从天空塔 E0/N34.65/H763.8 到未央 E256/N295.2/H0，半径 1.2 m。

| 原件 | 字节 | SHA-256 |
| --- | ---: | --- |
| original-core-r1/support.json | 39958 | b284f9bb63b03c0d9c37984ea71075b1b09bfdb2cab89d7da92ae369414ab9d5 |
| original-core-r1/original-core.glb | 8319756 | 437d2ba81b8d35bdca719eeaed7abf9986b79f3167daab98e4f19f870e380d9b |
| original-ring-v1/lower.glb | 254164 | 2e24951f097bec7f1bcefad3752bf1e5b0a1ee024325006be21292d47d80ea59 |
| middle.glb | 254536 | bfdce0cb494bf212a1f73ea8c9f0ae9db79d125756282fbc7f2546b115c95ad5 |
| upper.glb | 253724 | e1a09078949e3dd4bd640bd145fe39bdb812deb27dee4d399f9c282b891579a6 |

- 在同一 SupportIndex 注册三层 original-weiyang-ring 后，旧版在停靠点 H−6/0/6 查询均为 null，另两层各自拒步。只让步高范围内的甲板裁定，越界、控制台和电梯井继续拒步。修后 LocalWalkSim 每层从 N295.2 走到 N261.2 再返回，零拒步。CPU 支撑与门验证，没有在普通访客视角绘制或使用电梯。
- 复跑 `node --import tsx --test --test-concurrency=1 tests/world-v4/u-original-depth-portals.test.ts tests/world-v4/space/f4-original-weiyang-ring.test.ts tests/world-v4/space/f4-original-orbital-door.test.ts tests/world-v4/space/d12-facility-door-motion.test.ts`，7/7。
- **交 Solar**。正式 tools/start-j-a02-v4-slice.ts 的 createGoalBMountedPolicy 只传 context。goal-b-expedition-service.ts 的 story?.orbital 未提供，goal-b-mounted-orbital-gate.ts 两个方向会在站位检查前返回 locked。vertical-slice-main.ts 的 allowLegacyTransport 仅处理已有 controls 和 flight 装配/点火/起飞，未见新 sky-wing 或 weiyang-elevator 乘用授权。属源码核查，未在已授权站位实发请求。待补真实进度与读口后，从普通访客走星港、入城、S1 双向和返镇。
- 旧天空提取器首次在 sky-city-district 拒绝 88dc44d6…，查明 72a56dc54 将三处居民坐标抽到共享文件。离线提取时从该真实声明还原旧声明，沿用 3.6 原摘要 910bdfd723115f0a6153be84c2816f741f4f34e5bcbc053708f51faa9a72c526，未替换 pin。复跑 `node --import tsx --test tests/world-v4/original-sky-core-policy.test.ts` 3/3。天空塔、宿舍和观测厅 CPU 步行 196.88 米，1638 帧，零拒步。双端 tsc 通过。

## D3 星球大冒险

- `node --import tsx --test tests/world-v4/space/d-friend-resource-audit.test.ts` 2/2。正式本地 HTTP 200，Worker 49609 B `71f44fc5aeb6dc5fa2d2a4c7477337dc06ed3ff046daaedd1a6973e4842b4ae3`，WASM 50954 B `1a80d26b7ae27793e2692f07c12b6c3edc187d666c0e686695ed41ba2b7689f6`。核 Worker 内嵌摘要与 WASM 有效性。review-d6-pre 原候选 X01–06 的 384 地形块、六处着陆台、设施与轨道模型，403 份原始支撑或说明文件、797 份视觉资源和依赖命中。轨道代理只作视觉。没有给候选授予挂载权限。
- D12 铰链原摘要 `636ddf7b3f1f244fdb4b437eaeed4db6c5022a4fcdc2cfe1df73c16ebf115ad2` 通过。D18+ 另案。没有 ../window-c，`git diff c8531bf1c 95b3a3fc5 -- tools/asset-pipeline/import-source/space-terrain-lab` 可见 cosmos-core.ts 改成构建注入摘要并保留旧回退，另增 runtime-exports.ts。请 Solar 核定固定 provider 输入。没有改版本守卫。
- Windows 实盘 cosmos-selection.generated.js 42040 B、D19 threshold-ramps.gltf 3583 B、threshold-ramps.support.json 1359 B。仅撤销 CRLF 后逐字节等于基线 Git blob，分别为 42039、3478、1272 B，命中 mainSha256 和 D19 variant 两个原 pin。给 Solar 的 `tools/f4-handoff/friend-d-lf.95b3a3fc5.patch` 已过 git apply --check，仅指定上述三个路径 LF，未改公共文件或摘要。
- **交 Solar**。正式入口未见 mountedSpaceMission 提供方及 allowSpaceMissionControl 授权。缺同一访客的雪翼、锻造助推器、宝库导航芯自然领取与装配回执。保持关闭，未执行星球起飞、着陆、地表行走、返航与重连。
- `node --import tsx --test --test-concurrency=1 tests/world-v4/underground/cosmos-pc-runtime.test.mjs tests/world-v4/space/d19-original-station-envelope.test.ts` 两项通过。仅真实线程、NullDevice 网格事务及原站体 CPU 净空。
