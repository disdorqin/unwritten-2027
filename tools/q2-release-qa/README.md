# Q2 发布预检工具（tools/q2-release-qa）

隔离环境下的**构建、资源完整性、健康检查、静态缓存/压缩、入口切换与回滚预检**工具。
全部为**只读分析 + 隔离临时产物**，不含任何部署动作。

## 边界（硬约束）

- 不部署线上、不连接生产域名、不接触真实存档。
- 不修改仓库内任何已存在文件（不改 `package.json`、`vite.config.*`、`Dockerfile`、`docker-compose*`、server 代码）。
- 不执行任何 git 写操作；`rollback-precheck` 只允许 `rev-parse / cat-file / diff / merge-base / ls-tree / show / status`，其它子命令直接抛错。
- 健康检查只连回环地址；传入非回环 host 会在建连前抛错。
- 不跑浏览器 / GPU / Playwright。
- 产物只写到系统临时目录或仓库已 gitignore 的 `artifacts/`；其它仓库内路径会被拒绝。

## 运行方式

需要仓库已安装依赖（`node_modules` 存在）。全部脚本用 tsx 直接跑：

```
node --import tsx tools/q2-release-qa/<脚本>.ts [参数]
```

### 1. `build-isolated.ts` — 隔离构建预检

```
node --import tsx tools/q2-release-qa/build-isolated.ts [--out <隔离目录>] [--isolate-source | --from-git <ref>] [--skip a,b] [--keep-going] [--json <报告>]
```

- 依次执行与 `npm run build` 等价的三步：`tsc --noEmit` → `vite build` → `tsc -p tsconfig.server.json`。
- 产物写到 `<隔离目录>/dist/client` 与 `<隔离目录>/dist/server`（与生产布局一致，便于后续起服务）。
- 默认隔离目录：`%TEMP%/q2-release-qa/<时间戳>-<短SHA>`；`--out` 可指定，仓库内只允许 `artifacts/` 之下。
- `--isolate-source`：把 `src/ public/ tests/ tools/ docs/ assets-source/` 与配置文件复制到隔离目录、`node_modules` 用目录联接（junction）挂过去，在隔离目录内构建，仓库零写入。
- `--from-git <ref>`：用只读 `git archive` + 系统 `tar` 把某个**已提交 ref** 的构建输入解到隔离目录再构建；工作树里其它线未提交的在飞文件不会进入快照（需要本机有 `tar`）。
- `--no-extra`：两种暂存模式都默认带上 `docs/` 与 `assets-source/`（`tests/`、`tools/voxel-tavern/**` 会从这两棵树 import JSON，缺了会 TS2307）；该开关跳过这两棵大树（体积数百 MB），此时类型检查步骤预期失败。
- 报告含每步退出码、耗时、产物清单（相对路径 + 字节数 + sha256）、以及仓库 `dist/`、`node_modules/.vite-temp` 构建前后指纹（用于证明未污染仓库）。
- 失败时打印失败步骤名、退出码与输出尾部（不吞错）；退出码 1 = 构建失败，2 = 参数/隔离路径错误。

### 2. `verify-package.ts` — 候选资源完整性

```
node --import tsx tools/q2-release-qa/verify-package.ts --root <目录> [--expected <manifest.json>] [--write-manifest <文件>] [--require a,b] [--entry-prefix client] [--max-file-mb 64] [--json <报告>] [--allow-content-leaks]
```

- 递归生成清单：每个文件的相对路径、字节数、sha256；统计文件数与总体积。
- 必需入口默认取自 `vite.config.ts` 的 `rollupOptions.input`（只读解析），也可用 `--require` 追加；`--root` 指向整个 `dist` 时用 `--entry-prefix client` 说明入口所在子目录。
- 检查项：必需文件缺失、清单外多余文件、hash/字节不一致、超限大文件（单文件硬限 + js/css/map 软限）、可疑文件（`.env*`、`.pem/.key/.p12/.pfx`、`node_modules/`、`.git/` 等）、清单中的绝对路径条目、文本产物里的构建机绝对路径泄漏（`C:\...`、`file://`、`/Users/...`、`/app/...`）。
- `--expected` 给出期望清单时逐项比对；`--write-manifest` 可先导出基线清单。
- `--allow-content-leaks` 把内容泄漏降级为不致命（仅用于已知噪声）。

### 3. `healthcheck.ts` — 本地隔离健康检查

```
node --import tsx tools/q2-release-qa/healthcheck.ts --root <隔离目录> --spawn [--port n] [--timeout-ms 5000] [--retries 20] [--interval-ms 250] [--entries a.html,b.html] [--api /p:200,/q:404|200] [--ws] [--json <报告>]
node --import tsx tools/q2-release-qa/healthcheck.ts --base-url http://127.0.0.1:<端口> [...]
```

- `--spawn`：以隔离目录为 cwd 启动 `dist/server/server/index.js`，`DATA_DIR` 指向隔离目录内的 `data-qa-healthcheck/`（**不读写真实存档**），端口默认取空闲端口，探测结束后 SIGTERM/SIGKILL 收尾。隔离目录若没有 `node_modules`，会用目录联接把仓库的 `node_modules` 链进去（ESM 解析看不到临时目录的上级依赖；只建链接，不写仓库）。
- 探针：`/healthz`（200 + JSON + `ok:true` + `no-store` 观察）、`/`、各 HTML 入口、从入口 HTML 抽出的 `/assets/*` 引用、未知路径的 SPA 回退（仅记录）、`--api` 指定的关键路由返回码。
- `--ws`：对 `ws://127.0.0.1:<端口>/ws` 做一次真实升级探测（仅本地隔离进程）。
- 非回环 host 直接报错；`--base-url` 也会被校验。
- 注意：server 代码监听 `0.0.0.0`（本工具无法改），但本工具只向 `127.0.0.1` 发请求。

### 4. `static-policy-check.ts` — 静态缓存与压缩预检

```
node --import tsx tools/q2-release-qa/static-policy-check.ts --root <dist/client> [--server src/server/index.ts] [--caddy tools/Caddyfile] [--json <报告>]
```

- 逐文件分类：HTML 入口 / 内容哈希 bundle / 无哈希静态 / source map / 预压缩副件，并给出建议 `Cache-Control`（长缓存 immutable、入口 `no-cache, must-revalidate`、map `no-store`、无哈希短缓存 + 重验证）。
- 压缩可行性：按扩展名判断 gzip/brotli 是否值得，统计可压缩字节数。
- 只读解析 `src/server/index.ts` 的静态服务参数与 `tools/Caddyfile` 的 `encode` / `reverse_proxy`，输出发现项（blocker / warning / info）。
- **只分析与建议，不改任何部署配置**；存在 blocker 级发现时退出码为 1。

### 5. `rollback-precheck.ts` — 生产入口切换与回滚预检

```
node --import tsx tools/q2-release-qa/rollback-precheck.ts --candidate <ref> --target <ref> [--candidate-package <目录>] [--target-package <目录>] [--json <报告>]
```

- 只读解析两个 ref 是否在本地可解析、对象类型是否为 commit、target 是否为 candidate 的祖先。
- 检查两端是否都具备必需构建输入（`package.json`、`package-lock.json`、`tsconfig*.json`、`vite.config.ts`、`index.html`、`src/server/index.ts`）。
- 汇总 `target..candidate` 的差异：按区域计数、关键文件清单、依赖锁是否变化。
- 判定不可逆信号：`data/`、`.jsonl`、`.sql`、`migrations/` 视为数据/迁移变更（阻断）；协议/传输、持久化格式、依赖、部署配置、构建配置视为需人工确认（caution/note）。
- 可选传入两端已构建包目录，做包完整性判定；`--entry-prefix client` 说明入口所在子目录（当包根是整个 `dist` 时）。
- 结论：`feasible` / `feasible-with-caution` / `blocked`（blocked 时退出码 1）。**只预检，不执行切换，不动任何 ref。**

## 单元测试

```
node --import tsx --test tests/world-v4/q2/release-qa.test.ts
```

只测纯逻辑（清单比对、泄漏/超限判定、缓存策略判定、回滚判定、探针判定、参数解析、隔离路径守卫、git 只读白名单）。
不跑构建、不起服务器、不连网络；`verifyPackage` / `analyseStaticPolicy` 的用例只在系统临时目录里造几个字节的夹具文件。

## 没有验证的内容（如实声明）

- 没有在 Docker 里构建或运行：本机 `docker` 命令不可用，容器镜像、`npm ci --omit=dev` 裁剪后的运行形态、`HEALTHCHECK` 指令均**未验证**。
- 没有验证真实部署链路：Caddy 边缘行为、证书、域名、compose 卷、线上存档均未接触。
- 没有验证浏览器/GPU 侧行为：只做了 HTTP 探针与（可选的）本地 WebSocket 升级探测。
- 没有验证线上容量、协议兼容性与跨版本回滚的真实数据后果；`rollback-precheck` 只给信号与结论，不替代人工评审。
- 静态缓存建议未在任何环境生效；是否采纳由部署负责人决定。
- `--isolate-source` 模式依赖 Windows 目录联接（junction），未在其它平台验证。

### 存档备份校验（只读）
先停写并确认写入进程退出，按运维方案将整个存档目录复制到独立备份，再执行
`node tools/q2-release-qa/verify-stopped-ledger-copy.mjs <停写源目录> <备份目录>`。
递归比对所有文件（含嵌套存档和空目录），拒绝锁、软链接、共享硬链接、空源与不完整副本。
上线前校验 3.x 快照；需回滚时，先另存并校验当前 4.x 进度，不覆盖任一快照。
成功只证明两份停写存档内容相同，不代表旧程序能读取新版存档，亦不替代用副本实际登录恢复。

### 4.0 双容器预演（与 3.x 发布轮询器隔离）
`compose.v4-rehearsal.yaml` 仅给已授权的隔离 Docker 主机使用；它不是生产 Compose 的覆盖文件。
必须先核对隔离 context，指定本机缓存的两个镜像 ID（`UW4_CANDIDATE_IMAGE`、`UW4_CADDY_IMAGE`，均为 `sha256:<64 hex>`），
并核对候选镜像 `org.opencontainers.image.revision` 为 `TOWN_RELEASE` 完整 SHA。设置拟上线的真实 `PRESENCE_TIERS`，不能凭空填模拟值。
运行 `docker compose -f tools/q2-release-qa/compose.v4-rehearsal.yaml config --quiet`，再以同一文件 `up -d --no-build --pull never --wait`。
仅本机可从 `https://localhost:18443/` 进入。用单独信任的测试 CA 检查根页实际为 4.0、`/releasez` 与 `/healthz` 同 SHA、Cookie/缓存与 WS/POLL。
不挂生产卷、不接正式入口；临时账本与测试 CA 会随容器销毁。测试结束仅对该独立 Compose 文件 `down`。
旧的 `compose.town-mounted-release.yaml` 仍生成 3.x 双镜像，旧轮询成功和单个 healthz 均不能作为 4.0 上线凭证。

F6 同泵实测（2026-12-10）：在独立、可丢弃的 d542aae7005 工作树上
`git apply tools/q2-release-qa/patches/f6-frequency-ab.patch`（补丁从 F6 分支取，不应用到发布树）。
按 10、15、20 顺序，分别指定 `D_A05_WS_HZ`；各臂使用 `D_A05_PUMP_MS=20 D_A05_CANDIDATE_MOTION=on D_A05_LOAD_64_MS=60000`，
为每臂指定独立的 `DEVSPACE_MANAGED_TEMP`，运行 `node --import tsx --test tests/server/d-a05-real-connection-load.test.ts`。
未达到 64 人全时段门的臂须记录失败，不从短时/空房结果补出延时。
