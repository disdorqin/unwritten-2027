# D R3 总控交接卡
分支 v4-sky-space，原工作树 .worktrees/window-d，离线基线53992122f。总控从本次提交读取 REVIEW.md、selection.json、integrity.json；严格按照选用清单与每包README，不同时挂旧替代版。R3自评83.5/100，申请主体审核，非总控批准。不直接合并、不部署。

主要连续提交：
- cd90f2035 主岛与星港；4c37ef2d0 三星首批；d04428165 三星余区；89a6c8480 Tremor全源与十二辅助舱。
- b20bbcf4e 四类真实舰体与停靠、战区；55d5030c1 旧核心东高架桥。
- 0c29586b3 天空庭院/机库/学院庭院/观云塔。
- 729e4c027 六落区父块、3轨道代理与保护数据。
- 729d0655a 未央三层扩建翼及四舰实际远征港。
- 2a65b6478 十八栋放置住宅真实门叶及双向入口证据。
- 本次收件提交：边界元数据26处修复、651冻结契约全量核验、共用天空两态数据、完整选择及哈希台账、机库负例保全。

复核最短命令（工作树根）：
python tools/asset-pipeline/import-source/sky-space-review-r3.py
node --import tsx tests/world-v4/sky/verify-review-d-r3.mjs
python tests/world-v4/sky/verify-civic-r3.py
python tests/world-v4/sky/verify-placed-houses-r3.py
python tests/world-v4/space/verify-planet-proxies-r3.py
python tests/world-v4/space/verify-station-expedition-r3.py
按各包 README 复验原R2/R3样件；hangar-lift-r3 是显式失败负例，不是通过的回归项。不得挂载其GLB或用坐标传送代替。
旧五舱/母树/星台门/六旧域及正式服务器权限原样保留。A/B公共core、正式协议与集成发布由总控唯一负责。新增服务翼本身及远征港联合几何已通过，实际正典接驳仍未批准。请总控先确认物理旧锚和选择版本，后续仅在G2批准后消费。禁止从这些局部候选数据生成正式入口/权限。
