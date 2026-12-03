# 未写镇 RTX 复测入口

用于检查同一候选提交的“视角点灯筛选开 / 关”。这是定位实验，不改线上，不代表已通过全图或发布验收。

## 用法

需 Node.js 22.20+、npm、tar，以及真实 RTX 4060 的 Chrome。两个脚本放在同一目录：

- `node town-rtx-preview.mjs <40位提交SHA> play`：解包和构建到系统临时目录，启动只供这台电脑访问的真实挂载联机预览。复制终端的 `READY` 地址到正常 Chrome 或 Edge，结束后按 Ctrl+C。不会检出或更改已有项目分支、存档或浏览器资料。
- `node town-rtx-preview.mjs <40位提交SHA> lights`：在同一隔离预览上自动跑同画质的 A/B/B/A、RTX 硬件检查和广场 / 坑口冷、热两圈；输出 JSON。默认均衡档，环境变量 `TOWN_RTX_QUALITY` 可指定 `fine` 或 `smooth`，一次跑两组必须用同一档。
- 如已有批准的 HTTPS 预览，脚本可在已安装 Playwright 的项目中直接运行：`node town-rtx-light-ab.cjs <预览源地址> <40位提交SHA>`。外部地址必须同时通过 `/releasez` 和 `/healthz`，正式网页入口的嵌入版本也必须一致。回环运行器直接校验自己的 `/healthz` 和入口嵌入版本。

检查每组是否完成真实联机、灯光实验是否生效、首次可操作时间、冷首转 P95 / 最长帧和热转。保持相同分辨率 / 画质 / 天气。不要把程序链接次数、软件渲染、固定相机或某一次热转当实玩帧时间。若点灯实验达到 PC P95≤50ms、最长≤200ms，仍需独立核对夜景、热态帧率、可操作时间和普通玩家移动，再考虑启用。真正上线前在普通浏览器最终走一次出生点、平地连续两跳以及带移动的跳跃。

## codeload 不可达时（仅 fba9c45）

把 `town-rtx-pinned-source.mjs` 同时放在运行器旁。在同一个 PowerShell 进程设置
`$env:TOWN_RTX_SOURCE_GIT='D:\computer learning\game_exe\kuanian'`，使用完整
`fba9c45b5baba646c06b272b7e9f446e15eaae90` 运行上面的 `play` 或 `lights`。
现有仓库只提供已在本机的基础 Git 对象，不切换分支、不运行 fetch、不改原索引。
运行器只从固定 GitHub 提交读取 3 个文件，逐个验证长度和 Git blob 哈希。
最终完整 Git 树匹配才会在系统临时目录生成构建输入归档；任何一步失败都不会继续构建。
退出后用 `Remove-Item Env:TOWN_RTX_SOURCE_GIT` 恢复此终端默认下载方式。
