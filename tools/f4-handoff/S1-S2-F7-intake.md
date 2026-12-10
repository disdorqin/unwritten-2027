# F4 S1/S2 收件：原梦境门禁到 Presence 的最小接线

基线：`dd5c1a8a64afe9beeaa6f3c8ccc42e89237c15f5`。S 分支只交付 S-owned host/API/test；`src/presence/start.ts` 由 F7 单写。

- 已安装：`createMountedPresenceSky().setDreamActive(active)`、`dreamActive()`、`dreamVisitFor(id, owner, acceptedFoot)`。新 host 默认关闭，关闭时不调用几何探测；真实站台脚点才返回既有 visit bit。dispose 强制熄灭。
- 已回归：`tests/world-v4/space/f4-sky-dream-visit-host.test.ts`；服务器 ledger、CAS、resident dialogue、orbital read、星港/电梯/X01候选定向测试 10 项通过。
- F7 最小接线表达式（实际导入及类型按 F7 当前 start.ts 排版）：

```ts
const skyDreamVisit = cablePolicy?.sky?.dreamVisitFor;
// createPresenceServer({ ..., ...(skyDreamVisit ? { skyDreamVisit } : {}) })
```

`sky` 的结构类型为 `ReturnType<typeof createMountedPresenceSky>`，服务端已有 `Options.skyDreamVisit` 消费点。
- **仍未授权启动**：上面的接线不会激活 dream。只有总控提供原有全服一次性事件 owner，并在真实事件启闭时调用 `setDreamActive` 才会产生步行收据。不得以客户端状态或测试开关触发。
- 当前 `createSkyDreamDialogue` 仍是纯服务模块；真实居民交互、服务端最终台词送达回执和播放端场景状态尚未接进生产宿主。未连入普通游玩纵切片，不视为 S1 完成。

## S2 X01 / F7 必需的第二个宿主入口

- `src/presence/server.ts` 已消费 `Options.mountedSpaceMission`；同一 server loop 50ms 调用 tick，要求 `blocksMotion()` 来自真实 accepted mission journal。
- 目前 `src/presence/start.ts` 没有把 runtime 从 `cablePolicy` 传入；`goal-b-transport-installation.ts` 当前只安装原雪翼及未央号电梯。
- D22 `tools/asset-pipeline/import-source/sky-space-core/mounted-space-mission-runtime.ts` 是 adapter，不是生产 owner。它要求真实 `read(principal)` / 原子 `commit(prior,next,eventFacts)` / `hullClear`，不得使用 `bindAcceptedSpaceMission` 测试夹具的 `offline-candidate` permit，也不能凭客户端启动 mission。
- 可合并的 F7 结构：`MountedCablePolicy.mountedSpaceMission?: MountedSpaceMissionRuntime`，构造时由原 D22 durable host 提供；`start.ts` 只加 `...(cablePolicy?.mountedSpaceMission ? {mountedSpaceMission:cablePolicy.mountedSpaceMission} : {})`。没有 D22 真实 owner 时不挂载，服务端维持拒绝。
- 该接线目前不存在真实 owner/ship selection、depart persistence、正式战斗场景 admission 或 re-dock 的玩家闭环。故 S2 尚未达到登舰—出港—驾驶—落地—战斗—回航实游验收。

## S3 当前预检

- `tools/f4-handoff/x02-large-ramp-preflight.mjs` 已经在保留 D 资源上重新跑通：expedition/transport-engineering 两种原舷梯各 594 样点；`candidateOnly:true, mountAllowed:false, terrainNotTested:true`。
- `tests/world-v4/space/d19-authored-full-voyage.test.ts` 的同图 X01–X06 六处独立往返均 PASS（总 13,116 segment checks，0 reducer rejection）；证据明确为同一图每次 tick0、point-only、`candidateOnly:true, mountAllowed:false`，不是游戏落地。
- 同次 `d18-selected-terrain-bridge.test.ts` 5 个场景失败，断言是 live `../window-c` 与 C 固定 SHA `c8531bf1c1537cbef12c19dbd521e3327c1fca2d` 有差异（“C changed selected provider since review”）。这些属于 C 的活跃树，本线保持只读；不得重置或把旧 SHA 伪装成当前地形。
- 在 C provider 重新固定并独立审核、F7给出真实 selected terrain/域 owner lease、正式X01同一owner的舰体/着陆/舷梯双向净空/重连/返航均接入之前，S3仍是离线条件候选，不启用任何 `mountAllowed`。

精确最小接线补丁：`sky-dream-start-wiring.dd5c1a8.patch`；`git apply --cached --check` 对本分支 HEAD 所含的 dd5c1a8 公共基线验证通过。该补丁仅把现有 host visit callback 传到已有 Presence option；不会自行打开 dream。由于 Windows worktree autocrlf，F7 应用时使用其当前 index 检查/应用。
