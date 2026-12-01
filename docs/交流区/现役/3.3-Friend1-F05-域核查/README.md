# F-F05 分域真实候选核查（A 四落区 / D 浮庭星 GA21）

- 日期：2026-11-30
- 来源：以下均为只读快照，未改其源码、未整枝合并
  - Goal-A：`1374827c`（`select#domain` 驱动四落区）
  - Goal-B：`21e68d3f`（浮庭星 GA21 真实地形 + 岛群）
- 运行环境：本机 Chrome（系统版）/Playwright；A 为 1280×720，D 用其验证器自带口径 760×500。

## A 四落区（`select#domain` + 真实 change 事件）

- 验证脚本：`tools/verify-goal-a-domain-select.mjs --base http://localhost:5240 --out .evidence/engine-perf/ff05-a-domains`
- 判据：`selectOption` 触发真实 `change` → `loadDomain()` 调 `domainHost.prepare()` → `#field-status` 不再显示“落区未切换”后，再采样 90 帧 rAF 并截图。A 预览未暴露 renderer，故这里**不报 draws/tris**，只报域就绪时间与页面 rAF 节奏，不冒充 GPU 性能结论。

| 落区 | 就绪 | rAF p50 / p95 / max（ms） | 截图 |
| --- | --- | --- | --- |
| alien-red-landing | 832 ms | 16.7 / 17 / 17.3 | alien-red-landing.png |
| alien-red-quarry | 840 ms | 16.7 / 16.9 / 17.3 | alien-red-quarry.png |
| alien-signal-relay | 865 ms | 16.6 / 17.1 / 17.5 | alien-signal-relay.png |
| alien-signal-observatory | 811 ms | 16.7 / 16.9 / 17.4 | alien-signal-observatory.png |

JSON：`a-domains/ff05-a-domains.json`；四条均 `ok=true`，无页面错误。

## D 浮庭星 GA21

- `node tools/verify-goal-b-floating-garden-browser.mjs <out> --ga21`：result **passed**，`source=21e68d3f7e358c12a0fa4478a8836d78b4d580e2`，room=dome，7 个检查点（入口/温室入口/温室内部/通道/晶体根系花园/返回），walked 1128.15 m、rejected=0、errors=[]。
- `... --ga21 --isles`：result **passed**，room=isles，11 个检查点（入口/楼梯 0.25–1/岛顶/滑翔唇/滑翔中/落地/返回），walked 1048.94 m、rejected=0、滑翔 horizontalMetres 5.499/131.924、errors=[]。
- 产物：`d-ga21/`、`d-ga21-isles/`（JPG + result.json）。

## 结论与边界

- A 四域与 D 浮庭 GA21/岛群均可在各自真实候选页进入、切换、行走，无 JS 错误/资产 404；这证明“域入口可用”，**不证明玩家机位性能**。
- 本线未修改 A/D 任何文件；`git worktree` 以 detached 只读方式使用。
- 剩余域（地下矿区/晶洞/泵房/勇士城、天空之城、未央号、云海、前山/后山）尚未做同等“真实入口 + 移动”核查；天空正式 presence 'sky' 仍由总控负责，本轮不碰。

## 回退

无产品代码改动，无需回退；删除本目录与 `.evidence/engine-perf/ff05-*` 产物即可。

## 未验

- 未采集 A/D 候选的 program/draw/tris（其页面未暴露 renderer），未做配对帧时；
- 未做昼夜/天气/手机；
- 未把本线性能候选（F-F01/F-F02/F-F06）接入 A/D 候选页，跨域复用仍需总控给正式宿主接口。

## D 27104b43��2026-12-01 ���飩
- ֻ�� worktree \.worktrees/d-27104b43\��node_modules junction����\
ode tools/verify-goal-b-floating-garden-browser.mjs <dir> --ga21\ PASS��room=dome��7 checks��walked 1127.69m��rejected 0��errors []��
- \--ga21 --isles\ PASS��room=isles���� stair-0.25/0.5/0.75/1��island-top��glide��return��rejected 0��errors []������� \d-27104b43/\��JPG + result.json/result-isles.json������֤�����������̬���ã�����һ�λ֡ʱ��
