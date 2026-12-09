# 4.0 离线候选验包，不是上线指令

`tools/pull-deploy/pull-deploy.sh` 的 mounted 模式使用 `compose.town-mounted-release.yaml`。其 Caddy 将 `/` 重写为 **3.x** 的 `town-blockout.html`。即使同一 SHA 的旧包通过 `/healthz`，也不能证明普通入口已进入 4.0。不要用本说明改动现网。

新文件 `tools/Dockerfile.v4-candidate` 只把已存在的 4.0 普通入口、原 Node 权威和对应资源打成**本地隔离验收包**。不启用闭选资源/权限、不开公网端口、不挂玩家存档，也不接入 pull-deploy。这是验包，不是玩家实游、手机性能或生产容器放行。

在有 Docker 的验收机，从已提交的准确候选 SHA 构建并启动一次性容器。提供 Git 树，而非带本地缓存或未提交文件的目录；不访问旧容器或持久卷：

```sh
set -eu
sha=$(git rev-parse HEAD)
tag="unwritten-v4-qa:$sha"
git archive "$sha" | docker build --build-arg TOWN_RELEASE="$sha" -f tools/Dockerfile.v4-candidate -t "$tag" -
container=$(docker run -d --network none --read-only --tmpfs /tmp:rw,nosuid,nodev,mode=1777,size=256m "$tag")
trap 'docker rm -f "$container" >/dev/null' EXIT
i=0
until [ "$(docker inspect -f '{{.State.Health.Status}}' "$container")" = healthy ]; do
  i=$((i+1))
  if [ "$i" -ge 120 ] || [ "$(docker inspect -f '{{.State.Running}}' "$container")" != true ]; then
    docker logs --tail 30 "$container"; exit 1
  fi
  sleep 2
done
test "$(docker inspect -f '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$container")" = "$sha"
docker exec "$container" node tools/verify-v4-package.mjs --image
```

探针核对回环 SHA、根页与已构建的 v4-slice HTML 及其入口 JS 字节、正典地面注册表和两节原缆车的内容指纹。全程只发 GET/HEAD，不修改服务器状态。最新探针核对正常根入口及显式 v4-slice.html、内容哈希 JS、注册表、两节车厢的 HEAD 长度与 GET 字节；HTML/healthz 必须 no-store，哈希构建资产 immutable，未哈希模型及注册表 no-cache。错误路径必须 404/no-store；不匹配的条件请求须返回 200 正确字节（不声称已实现 ETag/304）。旧镇伪绿色、错页、错包、丢资源和错误缓存均不能通过。最新探针已通过本地 HTTP 夹具正反例，真实新 SHA 两代构建/容器复验仍待。也可对独立 J-A02 进程使用 `node tools/verify-v4-package.mjs http://127.0.0.1:PORT /绝对路径/dist/client 完整SHA`，从独立 Git 树核对资源。内外两种核对刻意区分。

**未解决：** 实际 Docker 镜像构建/启动及回滚仍需在带引擎的隔离验收机运行上述步骤；公网代理切换、TLS 与 Secure 游客 Cookie、存档备份/恢复、真实玩家和性能是各自的发布门。本机 J-A02 入口不等同于生产的 Secure Cookie 配置；不要把隔离进程直接暴露到公网。

**2026-12-09 云端验证记录（底本 39a227d4）：** 3.x 原 mounted 权威按 Dockerfile 的 COPY 文件隔离启动，返回相同 SHA 的 `town-preview …`。4.0 使用两份原依赖锁、Node 22.22.0 编译 v4-slice（1,567 个模块）；仅留下上表运行层的 8,946 个源码/资产文件、依赖与构建输出，清单无缺失也无额外文件。实际原宿主通过前后山/接缝几何认证，回环提供 `v4-slice ja02 …`，外部 Git 核对和包内核对分别通过同样的 6 项。在同版本 Node 上，预检对健康的旧代际、错误首页、旧 JS、返回 HTML 的注册表、缺失车厢均拒绝。此为文件闭包与进程实测，没有运行 Docker 引擎；覆盖两节上行车厢资源字节，不代表旁观、实乘、其他线路或全图通过。
