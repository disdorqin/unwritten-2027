# Kenney Space Station Kit 1.0 — Goal-A 原始设备网格

- 来源：https://kenney.nl/assets/space-station-kit
- 作者：Kenney；原包日期 2024-04-10；CC0，见原包 License.txt。
- 2026-11-30 从官方页面的 download-link 机制取得正式 ZIP。原包保存在原 window-c 工作树 .evidence/goal-assets/goal-a/kenney-space-station/kenney_space-station-kit.zip；不提交整包。
- manifest.json 保存原 ZIP、每个原 GLB、原 512px atlas 的 SHA256、顶点及索引数量。四个 JSON 保存原 GLB binary/accessors/bufferViews/primitive，不重新拓扑；atlas.json 为原 PNG RGBA 像素无损 RLE 编码。运行 tools/import-goal-a-kenney-station.py 可从原 ZIP 重复提取。无未经许可的截图或第三方模型。
- 实际消费者：alien-world/geometry/kenney-station-kit.ts + red-gravel-pois.ts。降落站三台终端替换原屏幕方块；动力站终端与备件罐落在原工作面。统一尺寸比例与轻量颜色适配，不替换原任务控制器、碰撞与地形。
- 每个 POI 独立持有共享几何、单材质与 atlas；同一原型只构建一次。由原 POI dispose 去重释放，Friend1 可按 sourceResource/prototypeId/renderClass S1 接入，保留原高精网格。
