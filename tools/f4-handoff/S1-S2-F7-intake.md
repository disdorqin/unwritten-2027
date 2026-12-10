# F4 S1/S2 收件：原梦境门禁到 Presence 的最小接线

施工分支：`v4-final-space-play`，当前 S HEAD `a3fa1c543515759f797b65a820d27e75dd81eac0`。2026-12-10 最新 fetch 核验集成分支 `9591fa21d6a68c6f5a70bd5a92abb2b90099a661`，其交接记录已收 S `e3a95185f` 与 F7 `189adcb70` 的 dream callback，不包含 S 后续 handoff/mission-port 补丁提交 `be4fe10a6` / `a3fa1c543`。S 分支只交付 S-owned host/API/test；`src/presence/start.ts`、`mounted-cable-policy.ts` 及客户端公共宿主由 F7 单写。

- 已安装：`createMountedPresenceSky().setDreamActive(active)`、`dreamActive()`、`dreamVisitFor(id, owner, acceptedFoot)`。新 host 默认关闭，关闭时不调用几何探测；真实站台脚点才返回既有 visit bit。dispose 强制熄灭。
- 已回归：`tests/world-v4/space/f4-sky-dream-visit-host.test.ts`；服务器 ledger、CAS、resident dialogue、orbital read、星港/电梯/X01候选定向测试 10 项通过。
- F7 已于 `189adcb7004d0ccb620f476ae60d31aaac98dbb4` 安装 dream visit callback：`mounted-presence-cable-policy.ts` 提供 `skyDreamVisit: sky.dreamVisitFor`，`mounted-cable-policy.ts` 增加类型，`start.ts` 传入 `createPresenceServer`。故此前“callback尚未安装”状态已解除；但仅安装接口，不等于 dream 激活或对话任务完成。

此前精确接线表达式（仅作审计记录，勿重复提交）：

```ts
const skyDreamVisit = cablePolicy?.sky?.dreamVisitFor;
// createPresenceServer({ ..., ...(skyDreamVisit ? { skyDreamVisit } : {}) })
```

`sky` 的结构类型为 `ReturnType<typeof createMountedPresenceSky>`，服务端已有 `Options.skyDreamVisit` 消费点。
- **仍未授权启动**：当前 F7 接线仅把回调送至 server，实际 `setDreamActive` 尚无原有全服一次性事件 owner 调用点。只有总控提供此 owner 并在真实事件启闭时驱动它，才产生步行收据；不得以客户端状态或测试开关触发。
- 当前 `createSkyDreamDialogue` 仍是纯服务模块；搜索确认生产宿主未消费该模块。真实居民交互、服务端最终台词送达回执、居民/剧情播放端场景状态及轨道门对同一权威事件的正式消费尚未接入普通游玩纵切片；S1仍未完成。
- U 最新远端 `v4-final-underground-play` (`013295da6`) handoff 明确：本轮尚未取得任何自然助推器、导航芯或矿核持久回执。现有 S 星港起飞测试只证明回收旧收据时的局部规则，不得当作此轮跨线真实收据验收。

## S2 X01 / F7 必需的第二个宿主入口

- `src/presence/server.ts` 已消费 `Options.mountedSpaceMission`；同一 server loop 50ms 调用 tick，要求 `blocksMotion()` 来自真实 accepted mission journal。最新 F7 接线在 `src/presence/start.ts` 尚未向 `createPresenceServer` 转发该 runtime，`MountedCablePolicy` 也没有此字段。
- D22 `tools/asset-pipeline/import-source/sky-space-core/mounted-space-mission-runtime.ts` 是 adapter，不是生产 owner。它要求真实 `read(principal)` / 原子 `commit(prior,next,eventFacts)` / `hullClear`，不得使用 `bindAcceptedSpaceMission` 测试夹具的 `offline-candidate` permit，也不能凭客户端启动 mission。
- F7 最小接线补丁：`mounted-space-mission-start-wiring.189adcb.patch`，只加 `MountedCablePolicy.mountedSpaceMission?: MountedSpaceMissionRuntime` 和向既有 `createPresenceServer` 转发。此补丁仅打通端口，不创建 mission，不授权或伪造 departure；必须由原 D22 durable host 持供真实 accepted departure journal runtime。无真实 owner 时不挂载，服务端维持拒绝。
- 该补丁已作语法/统计检查（`git apply --numstat`：两个文件分别新增 2 行、1 行），并人工核对最新 F7 基线 `189adcb70` 所需上下文；尚未在公共工作树应用，也未做挂载回归，需 F7 串行接收后测试。
- 该接线目前不存在真实 owner/ship selection、depart persistence、正式战斗场景 admission 或 re-dock 的玩家闭环。故 S2 尚未达到登舰—出港—驾驶—落地—战斗—回航实游验收。

## S3 当前预检

- `tools/f4-handoff/x02-large-ramp-preflight.mjs` 已经在保留 D 资源上重新跑通：expedition/transport-engineering 两种原舷梯各 594 样点；`candidateOnly:true, mountAllowed:false, terrainNotTested:true`。
- `tests/world-v4/space/d19-authored-full-voyage.test.ts` 的同图 X01–X06 六处独立往返均 PASS（总 13,116 segment checks，0 reducer rejection）；证据明确为同一图每次 tick0、point-only、`candidateOnly:true, mountAllowed:false`，不是游戏落地。
- C 当前活跃 SHA 已更新为 `d9d414a99ff5a163c4503da708d50c51596e7d09`，且有多个未跟踪文件；本线保持只读。2026-12-10 在 C 树只读重跑 `node --import tsx --test tests/world-v4/space-terrain-lab/browser-worker-selection.test.ts` 未进入断言，因 `@inertialref/shared` workspace 包缺失 (`ERR_MODULE_NOT_FOUND`)。旧桥接固定 SHA `c8531bf1c1537cbef12c19dbd521e3327c1fca2d` 仍不可代表当前 provider；须由 C 线修正 pinned review 并补齐该仓库依赖/回归，不能由 S 线改其活动树。
- 在 C provider 重新固定并独立审核、F7给出真实 selected terrain/域 owner lease、正式X01同一owner的舰体/着陆/舷梯双向净空/重连/返航均接入之前，S3仍是离线条件候选，不启用任何 `mountAllowed`。

历史精确最小接线补丁：`sky-dream-start-wiring.dd5c1a8.patch`（按 dd5c1a8 基线构造，已由 F7 的 189adcb 等价实现取代；不要重复应用）。当时仅验证 callback 接线，不会自行打开 dream。Windows worktree autocrlf 下须按目标 index 检查补丁。
