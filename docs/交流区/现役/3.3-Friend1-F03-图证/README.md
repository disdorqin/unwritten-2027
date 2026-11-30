# F-F03 C2 地下酒馆逐实例烘焙图证（交总控审图）

- 日期：2026-11-30
- 来源分支：`lane-friend`
- 源码基线：`3f1bb4ee`（v2 烘焙：tone / inverse-square falloff / maxTint）+ 本证据提交中的 `orientation` 改动（以本目录所在提交的 `git log` 为准；`git show --stat <sha>` 可核对）
- 目的：按《3.3-Friend1四项阻塞裁定与定向续建令》裁定三，提交三组实时/烘焙同机位实际 PNG 与 JSON，供总控真实审图；**本候选未通过 25% 亮度门，不签收、不迁移、默认关闭**。

## 机位、曝光与相机状态（两组完全一致）

| 项 | 值 |
| --- | --- |
| 页面 | `tools/voxel-tavern/friend1-c2-tavern-bake-review.html`（1440×900，固定夜间） |
| 相机 | `PerspectiveCamera(68, 1, .06, 400)`，eye = foot.height + **1.65 m** |
| 曝光 | `renderer` 未设 toneMapping（NoToneMapping），toneMappingExposure 等效 **1.0** |
| 光照 | 场景 `AmbientLight(0xffffff, .34)` + `DirectionalLight(0xbcd0e8, .22)`，Fog `0x1c2027` 40–190 |
| 机位 | 门口 `(east 125, north 16.0, yaw 0)`；吧台 `(125, 20.4, 0)`；室内回望 `(127.2, 21.4, π)` |
| 实时臂 | A 模块原样：9 个 InstancedMesh + 2 盏 PointLight（power 6.5/5.5，distance 11，decay 2） |
| 烘焙臂 | 同几何同贴图；逐实例写入 `instanceColor`（Lambert 的 USE_INSTANCING_COLOR），2 盏实时 PointLight 隐藏 |

## 烘焙算法（v2）

逐实例中心建 0.30 m 占用栅格（56212 格），计算：

1. 接触 AO：邻域占用加权（radius 1.0、strength .32、4 采样）；
2. 两盏固定暖池：`ambient [.62,.63,.69]` + `power/max(d², 1e-4)` 反平方衰减（13.0 / 11.0，distance 11，decay 2），clamp tone，`maxTint 2.0`；
3. 朝向项 `orientation`：以实例世界 up 的 y 分量把顶面向亮、底面/顶棚压暗（不新增实时灯、不改曝光）；写入 `instanceColor`。

## 实测（JSON：`friend1-c2-tavern-bake-evidence.json`）

| 视图 | 实时平均亮度 | 烘焙平均亮度 | 亮度差 | 实时 p95 | 烘焙 p95 | draws / tris（两臂相同） | 烘焙耗时 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 门口 | 36.22 | 29.48 | **-18.6%** | 16.90 ms | 16.90 ms | 20 / 61260 | 18.3 ms |
| 吧台 | 36.85 | 25.88 | **-29.8%** | 16.90 ms | 16.90 ms | 19 / 61248 | 14.2 ms |
| 室内回望 | 30.75 | 27.64 | **-10.1%** | 17.00 ms | 17.00 ms | 28 / 78708 | 9.3 ms |

烘焙臂：`instanceColorMeshes=9`、`realLights=0`、`lightsRemoved=2`、`gridCells=56212`、平均 tint 0.692（min 0.502 / max 0.996）。几何与 draw call 与实时臂一致，**无帧收益**（p95 持平）。

## 门限结论（按裁定不得放宽）

- 验证脚本 `tools/verify-c2-tavern-bake.mjs` 的亮度门已回退到原来的 **25%**；
- 结果 `status: failed`：**吧台视图 -29.8% 超门**（门口 -18.6%、回望 -10.1% 过门）；
- 因此本 v2 烘焙**不通过美术验收**：吧台后墙偏暗、暖光池弱于实时版本。按裁定保留实时版本为正式表现，烘焙实现继续作为**可选模块（默认关闭，`?bake=1` 才启用）**，不再无限调参；是否继续做第三轮改善（局部暖光归一 / 表面朝向与遮挡 / lightmap 混合少量实时灯）请总控裁定。

## 复现命令

```bash
node tools/verify-c2-tavern-bake.mjs
# 产物：.evidence/engine-perf/ff03-{realtime,baked}-{0,1,2}-*.png 与 ff03-tavern-bake.json
```

## 回退方法

- 页面不传 `?bake`：直接走 A 模块实时版本；
- 代码回退：删除 `engine-perf/adapters/tavern-instance-bake.ts`、`friend1-c2-tavern-bake-review.*`、`tools/verify-c2-tavern-bake.mjs` 与 `tests/town-engine-perf-tavern-bake.test.ts` 即可，A 的 `town-c2-r30-tavern.ts` 与生产挂载点未改动。

## 未验清单

- 未进入真实玩家机位/正式地下宿主，只在独立评审页（同机位、同画质、同几何）验证；
- 只有本机 Chrome/ANGLE D3D11 一套设备；未做真机；
- 烘焙颜色跟随 A 模块几何/贴图；A 后续若改暖灯位置或材质，需重烘并复验；
- 未做运行时切换连续性（走位/拾取/交互）验证，因候选只改实例颜色与灯可见性；
- 未验证夜景以外的昼夜/天气状态（页面固定夜间）。
