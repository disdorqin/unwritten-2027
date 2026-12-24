# 4.0 Beta 运维最小证据门（首次仅人工，不启用自动切换）
操作表和验收工具不改变 Beta 产品 SHA。独立发布引用只接收总控已审快照，绝不绑定开发分支。
1. 记录现网 3.x 入口/健康标记、旧镜像 ID、Compose 配置及卷；取得部署锁，并协调与核实旧轮询不会竞态。不能取得锁或不能保留旧镜像就停止。
2. 先从**独立审批记录**取得完整 SHA，再以 `node tools/q2-release-qa/approved-beta-ref.mjs <批准SHA>` 核对远端固定 Beta 引用。只构建这个输出的不可变 SHA，不能再解析可变分支头。查询失败或不同立即保留当前服务。这不是自动发布器；尚未验证锁/回滚/镜像/存储的后台无人值守切换须保持关闭。
3. 对固定 SHA 的真实镜像在隔离 Docker 主机运行 exact-container-gate.sh，记录镜像 ID；独立起服验包、通过双访客真实输入与断线重连。截图或读取真实首页，必须能看到“4.0 测试版”和测试存档可能不继承。不能把 3.x Compose、临时演练 Compose 当生产。
4. 停止旧写入者后复制整账本并校验、用备份另起临时实例验证可恢复。保留旧服务定义，给 Beta 单独的命名卷、原权限与正确持久路径。Beta 容器先 create，**不要 start**：
   `node tools/q2-release-qa/verify-beta-containers.mjs <旧容器全ID> <Beta容器全ID> <批准SHA> <已验镜像ID> created`。
   此门按同一隔离可信 Docker context 验证命名卷；若用共享、网络或 bind 后端会拒绝，不能擅自略过。如需沿用正式旧卷给旧服务，仅旧服务可写；禁止将新旧共挂一个数据源。
5. 仅在上述门通过后启动 Beta；以相同参数、最后一项 `ready` 核对容器健康。使用独立入口/端口验证 HTTPS/Cookie、WSS/POLL、普通访客进入与重连、实际HTML与关键 HTTP/MIME/SHA；/healthz、/releasez、镜像修订必须一致。实际公网切换后重新验收，未通过立即保留或恢复旧入口。
6. 回滚先保全当次 Beta 新进度及 Beta 卷，恢复原入口、已验证旧镜像及旧专用账本；确认两版无共写，实测已有身份与位置。不得拿3.x备份覆盖Beta卷，也不得宣称Beta进度可被3.x读取。工具不执行这些操作。

## 8443 独立验证版预演（不改 443）
以下配置和离线检查只用于**预演**。它没有公网监听，不运行现网 Compose，也不复制正式存档；不应作为自动切换器。

- 冻结总控明确批准的最终完整 SHA，保留当前 443 的 3.6 与现有 8443 的旧预览。记录两入口实际健康标记、代理归属、完整容器/镜像 ID、持久卷名称和挂载类型。查明旧自动发布锁和入口由哪套代理管理，保持 443 不动；若同一代理同时承载两入口，绝不停止共用代理。
- 用精确最终 SHA 的隔离 OCI 镜像（记录 digest、OS/architecture、image size）、最终开关和游戏验收记录。已验旧 SHA 不可替代新 SHA 或新开关；仅有 fixture、HTTP 健康或源级检查不得宣称自然玩法全通。未完区保守关闭仅可作为用户明确接受的预览范围。
- 先在已获授权服务器只读核对 Docker Root Dir 所在文件系统的可用空间及 inode、镜像已存在性、目标 CPU 架构、两个旧专用卷备份所需空间、独立预览增长和回滚余量。不能用镜像层可能共用来虚构空间，不得 prune、覆写或清理旧镜像/用户卷。若新完整镜像不在服务器，按至少完整新镜像大小 + 接收/解包临时空间 + 两套旧存档独立备份空间 + 运行余量保守验收门；压缩传输文件不是解包后的空间需求。上次服务器 786MiB 余量只是旧记录，c13e 隔离镜像实际大小 2,382,602,008 B（新最终镜像需重测），未验证扩容前不得尝试导入/构建。
- 若目标环境有 Compose，使用下方源配置**先渲染并审查**。本配置固定绑定 127.0.0.1:18443 → 容器 TLS 8443，仅允许独立命名项目、独立证书卷、独立可写预览账本和隔离 guest cookie；候选功能默认 off。不得把 18443 改成公开 8443 后直接使用。配置验证不等同实际容器检查。

```sh
set -o pipefail
# 从独立审批记录和最终隔离容器镜像验收回执取得完整精确值。
# TOWN_RELEASE=40-hex；UW4_CANDIDATE_IMAGE / UW4_CADDY_IMAGE=sha256:64-hex。
# PRESENCE_TIERS=该最终候选实际验证过的配置；功能开关只采用明确批准值。
docker compose -f tools/q2-release-qa/compose.v4-staged-preview.yaml config --format json \
  | node tools/q2-release-qa/verify-staged-preview-config.mjs "$TOWN_RELEASE" "$UW4_CANDIDATE_IMAGE" "$UW4_CADDY_IMAGE"
```

- 预演实际起服前，先执行独立 Compose 的 `create --no-build --pull never`（不得 start）；核对新容器完整 ID、实际镜像及 revision、所有真实挂载、独立命名本地卷和旧 443/8443 卷无同名/alias，使用既有 `verify-beta-containers.mjs` 门禁（无法确定老预览挂载时停止）。确认只写预览账本后才启动预演。核对 localhost TLS（用预演自己的 CA，不改系统信任、不把忽略证书错误作为验收）、/healthz 和 /releasez、guest cookie 真实隔离、普通同客 WSS/POLL 与重连、全量关键资源来源和新改区域真实输入。
- 最终切换 8443 需依据实际代理拓扑另审：若旧 8443 独立代理，先保全旧配置/容器/镜像/卷并验证可回退；若共用代理，只审批针对旧 8443 路由的原子配置变更、先 validate。绝不触碰 443 或旧专用卷。真实公网 8443 复测 HTTPS 标记、权限、资源及用户路径，通过才宣布上线；不通过保留/恢复旧 8443 路由及旧对应账本，新预览进度另行完整保全。443 切换前后健康标记与旧容器都须不变。
- 本机 Docker Desktop 的 `docker compose` 插件不可用时，可复用已安装的 `docker-compose` 独立可执行程序，只运行相同的 `config --format json` 门。该渲染及 fixture 测试仍不是实际容器/TLS/公网验收。未安装 Caddy 镜像时不要为重复试验自行拉取、安装工具、消耗付费额度或在用户服务器尝试。
