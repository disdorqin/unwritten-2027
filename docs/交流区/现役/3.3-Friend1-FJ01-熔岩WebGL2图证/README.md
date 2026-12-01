# Friend1 F-J01 熔岩珠 Three vColor RGB/RGBA 真实 WebGL2 图证

- 产物主体：`town-c2-crater-molten-beads.ts`（精确接纳总控 `62512d22`：`#if USE_COLOR/USE_COLOR_ALPHA` 统一取 `vColor.rgb`，cache key 升 `c2-molten-beads-near-read-15-v3`）。
- 验证：`node tools/verify-c2-molten-beads-webgl.mjs`（独立 headless，Playwright 系统 Chrome，`--use-angle=d3d11`，不自起用户桌面、不用 Pointer Lock）。
- 渲染器（实测）：`ANGLE (AMD, AMD Radeon 780M Graphics (0x00001900) Direct3D11 vs_5_0 ps_5_0, D3D11)`，WebGL 2.0。
- Three：`0.180.0`（本树 package）。
- 结果：11/11 gate PASS，`pass: true`；控制台错误 0、页面错误 0，未屏蔽任何 shader/GL 错误。

## 证据

- `ff01-molten-near.png`：近读 5.58m（<15m），640/640 实例色，3 draws / 38,776 tris，暖冷珠与焦土可见，cache `...15-v3`。
- `ff01-molten-far.png`：24.12m（>15m）时 `beadMesh.visible=false`，门控生效。
- `ff01-molten-rgba.png`：强制 RGBA 实例路径（`color` attribute itemSize 4 + `vertexColors`），program +1、编译错误 0，暖色实例染成 `255,186,108`（不是黑色/丢色）。
- `ff01-molten-webgl-evidence.json`：完整 gate、像素、renderer、errors、截图清单（SHA 为本提交前的 `2c62c40d`，修复来自 `62512d22`）。

## 边界与回退

- 本验证为独立 stub 地面（`heightAt=0`、坑口校验点 `plan.east-20`），不等于正式坑道路面；真机/生产坑口由总控在接纳修复后按 T1 再测原入口。
- RGBA 路径由三项真实条件强制：`color` 属性 itemSize=4、`vertexColors=true`、实际 InstancedMesh 渲染；不是伪造 define。
- 回退：修复为总控批准的强制兼容修复，回退即 `git revert` 本提交；不引入新开关，不改变 640 实例、15m 近读、暖冷色与灯光。

## 复现

```powershell
node tools/verify-c2-molten-beads-webgl.mjs
```

脚本自起 vite（127.0.0.1:5235）并在结束时关闭；证据同时写入 `.evidence/engine-perf/fj01-molten-webgl/result.json`。
