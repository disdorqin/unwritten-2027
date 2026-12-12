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
