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
