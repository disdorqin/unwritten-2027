# UW-WP v2 源身份恢复
原v1 companion保持逐字节及pin不变，D已接收。生成命令 node tools/asset-pipeline/import-source/underground-compile-partition.mjs --v2。
仅从冻结四组source.placements的完整chunkId/短ID/instance/pack、source.replacedVariants以及真实房室名和世界点距离恢复唯一关系。旧return-cage-station→r4-return-station-rear-linked为源明确替代；9栋重复原型按实际放置ID而非pack识别。严格保持不变的旧121记录及195房室。新增30条（14跨块、16同块），2跨域仍不参与预取，不修改权限、S、旧registry/envelope。
P01 v2: /models/world-v4/underground/runtime/c-p01-closed.partition-v2.json SHA256 912818706f4503f0b19615cca4c42156a5408839a168d1cd97ff9d4cbe3ad196 /24586B /22房室19portal12未解析。
Full v2: /models/world-v4/underground/runtime/c-full-closed-r2.partition-v2.json SHA256 b814d3070db308e7c276fde097d0a139904e74dbfad69f013f5ecc26a265b077 /196475B /195房室151portal37未解析。
剩37：缺房室（porch、seam、stairs、retained-walkway）、历史连接别名及D donor/封闭cage/gate。未构造不存在的房室或授权跨域；仅物理预取记录。不能宣称全域门户可通。
验证：world-partition.test.ts 3/3，14新跨块邻接逐一从真实源房室内点查询，旧pin hash、旧记录、跨域隔离、原子非法清单拒绝；tsc PASS。真实Chrome run-1448740a9a8945fe85ec6a800bc226c5 94块3533实例9017 S，首件5108帧584.23m零异常、全部回收、scratch_removed=true；NullGraphicsDevice无GPU声明。D最新73a194999，Friend1-Q1 9c2b8bced，Friend1-Q2 a12732045（未新Q2源码）。供D自行按批准scope切换新pin。
