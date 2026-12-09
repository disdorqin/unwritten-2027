# C-A02 UW-WP 真实地下分区接入 — 2026-12-07
- 保留已验收 closed-r2/P01 registry/envelope 字节，不改变原资源或服务端权限。新 companion 由 frozen registry-candidate 与原闭合聚合的 room overlay 生成；真实源房室局部盒经原装配矩阵变换，源 worldBounds 逐项复核。
- P01: 9 chunk /22 room /10 可解析 physical portal /16 未解析；c-p01-closed.partition.json SHA256 c910d77f104a1cea5d12364079d017e4de8933af013b823241e7dfd32a59561f。
- full closed: 94 chunk /195 oriented 3D room /121 可解析 physical portal /67 未解析；c-full-closed-r2.partition.json SHA256 a9d707ee1a374d95d28a15bea4f614112bf3352652803b69ae0edc7e7a11189a。重复 interior 房名按层及源序号区分。2 条跨域 physical portal 仅保留证据，绝不参与跨域预加载或传送。未解析端点不虚构、不准入。
- D 接入接口：在 index(verifiedRegistry) 后以 loadCandidatePartition({uri,sha256},envelope) 验证 companion，indexPartition(manifest)。getRoomsAt、getPartitionHints、partitionDiagnostics；不覆盖 getSpatialScopeAt 的正式作用域，也不把共享 S 错误按房室切割。
- 复用 AB grid index 和 planner：同域 3D 房室/附近 portal 为 dispatch 优先提示，当前玩家脚下保护优先；显式 domainFeet 缺域不再套用其它域坐标；已经完全成功提交的块立即撤销自身 traversal gate，未加载及外部 gate 保持 fail-closed。P/N 与 V/S 独立预算未在此包宣称完成。
- 验证：tsc PASS；runtime + world-partition 83/83；真实 Chrome 受管 run-974bcf169c81405e8182065e336b39d4 PASS / scratch_removed=true。真实首件先执行一次 streaming tick 再完成 workset，5108 帧 584.2308m 零阻挡；全量 94/3533/9017、195 room 中心逐一查询、109 instance clusters、1638 HTTP resources、失败0、退出 V/S/instance buffer 均0。NullGraphicsDevice 无 GPU 绘制性能声明。
- 仍需 D 唯一 Host 真实消费 companion，解决未解析门户源证据与原合法入口、房室切换及正式跨域；此包不是玩家权限准入或最终可玩证明。
