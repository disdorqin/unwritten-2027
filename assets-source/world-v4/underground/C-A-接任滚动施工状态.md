# C-A 接任滚动施工状态 — 2026-12-07

本线 v4-underground / .worktrees/window-c。接任源 316cf5bae（含 AB 3a6d7fb70），正常合并 f884761e；保全未跟踪资产，不重新安装。以下均指已验证范围，非收工宣告。

| 工包 | 状态与已落盘提交 | 剩余真实施工 |
|---|---|---|
| C-A01 | 7ec378658 修正旋转踏面接触与域作用域；D 两栋六门原资产完整往返。841e08633 精确三角面所有权、工作集空间作用域，81/81公共回归 | 新增独立S租约并发合并、逐消费者取消、跨域退出阻止迟到提交、冲突回滚仅撤本租约；84/84回归，tsc通过。D 正式Host实际动态状态、跨域入口/返程与作用域联验；已验证原几何不改 |
| C-A02 | 8c9b8df5d 真正DomainLoader工作集；c70d1e779 原Cosmos运行时适配器，真实Chrome补跑PASS | Cosmos真实IndexedDB派生缓存已接入（同AB 8MiB store，按Worker SHA/行星/region/res分键，坏数据再生成；真实Chrome 5块841490B/1MiB测试预算、重进相同meshHash零Worker、损坏重建、退出零V/S；run-d8366e63b72a4c768092ce974a6c21fd清理成功）；修复LRU并发touch复活旧行。UW-WP 已接入94块195真实旋转房室及121物理portal、67未解析保留阻塞；双域坐标隔离/3D优先级/提交门禁撤销，83/83与真实Chrome全量PASS。见C-A02-UW-WP-runtime.md。D adb5aa41d / 73a194999 已接收v1并验证两闭合选件。v2保留两份v1原hash；按冻结source.placements/replacedVariants精确恢复30条（151/188，37未解析），首件19条；14条跨块预取提示逐一验证，195房室不变；run-1448740a9a8945fe85ec6a800bc226c5真实Chrome PASS、scratch已回收。D可择新pin而无需替换已接收v1。V/S/P encoded workset预算实际准入完成（opt-in）：同物理资源去重、staging+旧tier共计、预测独立cap、保护源、回滚释放；run-54fc8a3cfe4948a49423db4d2944134f真实矿井175实例607 S、V1228300/S70723限额拒绝目标不损源，全部归零；81+2 tests/tsc PASS。见C-A02-workset-budget.md。真实WebGL2 device loss/restore修复：PC URL解码对象所有权隔离、晚回调清理、恢复epoch与退出防复活；run-ce46d61311354e76aa43ab590878ee35真实mine-m1恢复175V/607S/23容器/286draw完全同、57600像素精确，全部释放0；全量run-4a359d2b4be34100b399059178c4bc69 3浏览器测试+87公共/分区/预算tests PASS。见C-A02-device-recovery.md。剩37未解析门户、真实CPU/GPU/纹理/独立S与N调度、D Host恢复门禁/真实WebGPU与硬件、chart/annulus/POI接线 |
| C-A03 | 原AB渲染消费路径继承；Q2最新已知 a31ba12ac / a43185d7b | Q2实际实例化消费完成候选准入：94块109组672实例、优化子集1862→440提交单元、119168B矩阵buffer释放0；SwiftShader真实WebGL2 mine-m1三视角像素全同，绘制312→286/283→257/339→313，607 S不变。见C-A03-Q2-runtime-instancing.md；显式enableStaticInstancing默认false。HLOD实际首件haul-west：源13组身份复核通过，首件31成员/66→12 primitive/6940 tris，实际WorldError 0.000000939852m；DomainLoader prepareHlodGroup + Q2 SSE/near fallback，独立S不变；run-e106896e410e423f90c72c4f2db662f8真实WebGL三视角312→276/283→229/339→289，色差>8像素0、恢复原图逐像素同、拒绝/取消/退出清理通过。见C-A03-HLOD-first.md。P01 HLOD 13组/39视角实测，12组通过、返程连廊1组像素HOLD；9块同时12 parent/6原路线视角1919→807 draw（2视角小回升）、最大大色差0.08333%、1027 S不变、额外10468776B编码资源、退出归零。见C-A03-HLOD-P01-set.md，run-03c96a7121e341aa9978bc5c4c053624。剩全地下HLOD适用范围、与实例化互斥策略、lightmap、RUM及真实GPU/手机；非均匀法线由Q2处理 |
| C-A04 | 8c9b8df5d 首件及全闭合94区块；真实HTTP/GLB/PNG+V/S全部挂载释放。D 3d17148ec 已接收，dfb70aecf 已消费stageWorkset | 原合法入口及返程、原墙互斥开口、动态活动/权限、全域实际可走路线、D固定住宅正式接入，完整多人验收。全闭合选件不是全量可玩完工 |
| C-A05 | 尚未达到终验门槛 | 联合真实Host、实际GPU画面与性能、内存/设备恢复、全部旧玩法与回滚验收 |

最新Chrome受管证据 run-974bcf169c81405e8182065e336b39d4：94块、3533实例、9017碰撞体，首件9块322实例1027碰撞体，两路线5108帧、584.2308m零阻挡；退出V/S与容器引用归零。Cosmos 1→4→1→0，S最大偏差0.0599mm，P95队列1ms/超预算0。临时scratch已正常删除。没有GPU实测声明。

工作树决定：PlayCanvas 2.24.3从原B锁版依赖目录做本地junction复用；根tsconfig排除独立实验室tests/world-v4/space-terrain-lab，按原独立配置测试。主工程直接tsc通过，未宣称整个实验vendor类型检查或生产构建通过。保留原C长期任务池所有未闭合事项；继承AB长期任务池所有未完成项，不将表中局部验收代替任务池收工。未修改D独占Host、Network、Presence、Node或玩法文件；未写集成/发布分支、未部署、未迁移玩家存档。
