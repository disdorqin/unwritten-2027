# C-A 公共接任 / 2026-12-07
执行令：docs/交流区/现役/4.0-AB收工与CD双线新架构实际迁移执行令.md。
主干 316cf5bae / AB 合入 3a6d7fb70 / 本线 merge f884761e7；C-A01修复 7ec378658。历史冻结凭据不改。
## D 可实际消费的公共接口
- import {loadCandidateRegistry} from src/client/engine/world/candidate-registry.ts，传入固定 envelope URI/SHA256/selectionId；返回已核对 registry + envelope。必须由唯一 Host 明确选择，不能从不可信客户端/服务端位置回包自动开启。
- 首件 /models/world-v4/underground/runtime/c-p01-closed.envelope.json，SHA256 5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce，selectionId c-p01-closed，registry SHA256 5c9e5017071afccf70382e7899b77b94cf0c59217e0c525c858d7e350c514ce9。
- 全闭R2 /models/world-v4/underground/runtime/c-full-closed-r2.envelope.json，SHA256 9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8，selectionId c-full-closed-r2，registry SHA256 e10316ca4fea043773ab507e323c551c1fe22bfb9abcc6b78c1084837e731aa6。
- 两个 registry 互斥：不在同一 loader 中叠加。原 legacy registry 仍独立，不改旧源场景或旧入口。全闭R2为 indexed-review-only；没有授权旧墙切口，禁止把 inspectionAnchor 当成合法落点。
- loader.index(registry) 后 await loader.stageWorkset(chunkIds, signal)：现有 DomainLoader 和 ContainerRegistry 真正挂载，按块原子提交；准备中保护块免被流送驱逐；ready() 查询真实状态；query(foot) 必须有选中块、域内支撑、身体净空；commit(foot) 仅提交资源租约，非玩家权限；release() 未提交则只释放本租约新装块，提交后解除保护，随后由Host流送/exitDomain卸载。独立S字节长度/hash校验失败整块回滚；旧源工作集保护仍由D的DomainTransitionWorksets负责。
- 先九块闭合，再按D真实合法入口/回程实施开放互斥选件。严禁把本文件视为入口、存档或Presence授权。
## 实测（本轮受管 scratch 已清）
命令：python -B "D:/computer learning/vibe_coding/codex_mcp/tools/managed_temp.py" run --disposable -- node --import tsx --test tests/world-v4/underground/c-p01-runtime.test.mjs
受管 run-6ffa45e83dec43f7be822b881f913ef9 PASS scratch_removed=true。Chrome 实 HTTP / PlayCanvas 2.24.3 NullGraphicsDevice / 真容器和纹理解码、真实 Entity 与 SupportIndex。没有 GPU 帧率/正式 Host 证据。
P01 9/9，322根，67容器，207可走+820阻挡=1027；2.29MB编码V；599.5ms热机本地准备，路线2252+2856=5108帧、257.9653+326.2655=584.2308m，0 blocked；双frontier closed/safe=true；81次损坏S拒绝、错误envelope拒绝；退出所有V/S与引用0。首件实际160个HTTP资源。完整闭合R2分批≤6：
| 域 | chunks | instances | S | peak encoded V bytes | ms |
|---|---:|---:|---:|---:|---:|
| crystal | 1 | 31 | 72 | 190672 | 132 |
| mine | 25 | 1716 | 2602 | 1610504 | 2207.7 |
| mine-2 | 14 | 754 | 1645 | 1381084 | 1824.9 |
| palace | 18 | 392 | 1184 | 940468 | 2010.9 |
| warrior-city | 36 | 640 | 3514 | 1896564 | 4088.9 |
| Total | 94 | 3533 | 9017 | | |
失败0、实际累计HTTP资源1636、缺失0，退出V/S全部0。
## 下一项
D接入唯一Host和旧合法入口、返程、授权失败及原墙互斥接缝，不更改服务端文件。C继续房室索引、独立S预算、terrain Worker真实运行时、Q2实际渲染消费。全工程tsc现有C17实验/裁剪vendor报错仍需归拢；不能宣称全工程build通过。工作树复用B已锁版PlayCanvas 2.24.3的目录junction，不安装依赖。