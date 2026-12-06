# Q2 原本机历史实测字段审查
2026-12-05原独立GPU harness证据摘录，源为原window-q2/artifacts/q2-gpu-harness/evidence.json（本机留存，非新朋友实测；截图及原输出仍保存在原工作树）。实际renderer=ANGLE NVIDIA GeForce RTX 4060 Laptop GPU D3D11，WebGL2，software=false，KHR可用；shaderChunksVersion=null，versionMatchesLock=false；固定声明GLSL/WGSL不可作为实测能力。

|资产|原draws|原几何三角计数|原coldFirstFrameCpuMs|fetchParseMs|instantiateMs|原错误bytes字段（render数）|单program LINK_STATUS|
|---|---:|---:|---:|---:|---:|---:|---|
|tavern|248|26148|186.60000002384186|144.70000004768372|12.099999964237213|96|true|
|forest-isles|874|3160788|280.30000001192093|104|57|69|true|
|shared-tavern-public|16|90290|120.5|35.69999998807907|0.5|16|true|
|c-baked-dormitory-uv2|8|660|133.19999998807907|53.90000003576279|0.19999998807907104|1|true|

保留原始口径，不把CPU字段当真实全链路首帧或全游戏FPS；原bytes为renders.length，非资源字节，需修；四资产共用设备/测试进程，需新跑真正隔离冷/热对照。原截图没有上传。