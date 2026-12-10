# Beta 首屏门（测试工具不改变被冻结的游戏树）

先由总控批准**含启动恢复的全新完整 SHA**。独立引用只跟随已审快照，不能把历史 ref 当新审批。e8d108d4 和公网失败的 f611bf8c 均不是此次重发依据。先引入本测试工具，游戏镜像仍从批准 SHA 构建。

**最快隔离预览，不碰现网3.6：** 在批准的隔离 Docker context 上用专属项目、不接官方代理或正式账本。先按 exact-container-gate.sh 验标签与同一镜像ID。设置已经本机缓存的镜像及真实档位，切勿拉取可变 tag，样例命令：
```sh
: "${TOWN_RELEASE:?approved full SHA}" "${UW4_CANDIDATE_IMAGE:?sha256 image ID}" "${UW4_CADDY_IMAGE:?sha256 image ID}" "${PRESENCE_TIERS:?reviewed tiers}"
f=tools/q2-release-qa/compose.v4-rehearsal.yaml
docker compose -p unwritten-v4-rehearsal -f "$f" config --quiet
docker compose -p unwritten-v4-rehearsal -f "$f" up -d --no-build --pull never --wait
```
本入口仅 `https://localhost:18443`；独立 tmpfs 账本足以验证同次运行的刷新/重连，**不能证明重启保档**。浏览器/Node须在隔离测试环境显式信任本次测试 Caddy CA 的**公开证书**，绝不复制CA私钥、不忽略TLS错误。远程审核者可经已有授权隧道映射同一回环端口；此时**不是公网网络质量验收**。没有新批准 SHA、独立 hostname/端口授权、TLS 信任或预览账本时不启动。日后唯一可用于真实公网验收的入口，是已有授权且与官方3.6分离的HTTPS预览origin，配独立代理/测试证书及账本，并经权限负责人确认。此流程不改 DNS 或3.6入口。

**轻量首屏资产门：** 用 Git 精确字节生成，不从服务器自身抄校验和：
```sh
node tools/q2-release-qa/beta-first-screen.mjs "$SOURCE_REPO" "$TOWN_RELEASE" "$PREVIEW_ORIGIN"
```
完整 GET 主注册表、办公室 envelope/registry/S/V，以及镇内全部初始街区/core/landmark资产每个LOD和碰撞侧文件；不接受 HEAD、200 HTML兜底、重定向以及等长内容损坏。动态新增其他初始域须扩展清单；不能把此门冒充全地图。

**真实浏览器门：** 对专用空账本，浏览器本次健康检查使用普通访问路径和真实输入；不发物资/绕过门。测试进程需有项目依赖和已安装的 Chromium，请在已分配的 GPU/浏览器队列中运行，不用 npx 请勿下载新依赖：
```sh
UW4_BROWSER_EVIDENCE_DIR="$DURABLE_BROWSER_DIR" UW4_REVIEWED_PREVIEW_ORIGIN="$PREVIEW_ORIGIN" UW4_REVIEWED_PREVIEW_SHA="$TOWN_RELEASE" UW4_PREVIEW_DISPOSABLE_LEDGER=confirmed \
 node node_modules/@playwright/test/cli.js test tests/browser/f6-beta-preview.spec.ts --workers=1
```
两臂验证正常冷启、三个首屏请求首次失败后恢复；核对两个 SHA 标志、两块场景实体真正挂载、脚下碰撞、实际桌面点击/锁鼠/转向和可通行方向WASD、刷新同访客且服务器恢复移动后的脚位。保存前后截屏和测量结果；审核者还须看图，不能把天空背景判成地面。两臂都通过才签；测试不替代正式公网延迟、手机、持久卷重启及3.x回退门。

**可选的守锁事务（尚未部署、没有自启动）：** `bash tools/q2-release-qa/beta-reviewed-transaction.sh <独立批准SHA> /绝对路径/已审核运维适配器 /绝对路径/0700专属状态目录`。
必须与老3.x轮询器共用**同一个现有锁文件**（TOWN_PREVIEW_LOCK_FILE）；保持独立Beta命名账本与已审核快照。
适配器的每个阶段收到 `阶段名、候选SHA、本次私有证据目录`。capture-live/verify-baseline 保存并核验原入口、镜像、卷/备份及旧轮询协同；stage-isolated/verify-staged 只能触及隔离候选，具体要执行上面V/S及浏览器门。
持锁重验同一批准引用后才能 switch；verify-public 必须为实际4.0页面、TLS/双标/浏览器及存档。任一步切流后失败则 preserve-beta（先保存Beta进度）、rollback、verify-restored。
一旦回滚未证实或进程在切换中退出，pending 保留并拒绝自动再试；人工核验双份数据、真实路由与旧版可用性后才能解决。此协调器**不附生产适配器**，不会自行配置DNS/反向代理，模拟7例通过不表示生产回滚成功。

**中断取证（新版优先命令）：** 准备一条只属于本次运行、位于受信持久挂载且尚不存在的 JSONL 路径；标准输出同步传给独立主机/控制窗保存，不能假设执行器重连后其临时盘仍然存在：
```sh
node tools/q2-release-qa/beta-first-screen-journal.mjs "$SOURCE_REPO" "$TOWN_RELEASE" "$PREVIEW_ORIGIN" "$DURABLE_NEW_JSONL"
node tools/q2-release-qa/beta-first-screen-journal.mjs "$SOURCE_REPO" "$TOWN_RELEASE" --assess "$DURABLE_NEW_JSONL"
```
运行先写 begin，清单生成单列 manifestMs。每项分别记录请求、HTTP状态/MIME/等首包时间、每4 MiB接收进度、最终字节/实际SHA及总耗时；每条都 fsync 并镜像到 stdout，不记录凭据。可经两个不同的可信存储保存，不把日志发给无关服务。中断后 assess 显示最后路径与完成数；缺 complete、截尾、混运行/混SHA及缺失资源不得签。另开一个全新路径重验全部项目，不能从旧统计跳过项。

浏览器证据要求 `$DURABLE_BROWSER_DIR` 为已存在、仅审核者可读、位于执行器外的持久挂载。每个新运行按独立UUID立刻落盘并向标准输出镜像地面/鼠标转向/WASD移动/同访客重新连接阶段；截屏单独写入并校验 SHA。缺任一臂最后的 pass 均不得签收。该门从不打印 Cookie 值。
