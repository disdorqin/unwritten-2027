# Luna Ceremony handoff

- Branch: `codex/luna-ceremony`; worktree: `.worktrees/luna-ceremony`.
- Base at start: `769d070e2cb431977ef690231bf20fde87b1f7fa` (`origin/codex/daot-rc`, B successor); 3.6 reference: `dbd2c6e018a0fa989d333f3818a748050cdfc37b`.
- Scope: Luna-owned ceremony module only. No edits to `vertical-slice-main.ts`, shared environment host, other worktrees, or deployment paths.
- First package `ab997a9c2` was pushed immediately for Dot review. Latest pushed WIP is `45de717dcbf3a45eaddb206c56d76782494bcd11` and adds the mobile countdown/banner, authority-gap baselining and full requested phase-boundary coverage. Both are ordinary commits on Luna's isolated branch; no force-push.

## First production increment

`src/client/engine/world/ceremony/host.ts` restores the original 3.6 opening board and all eight doorway banners (the two original couplet texts on both sides of the clocktower, post office, tavern and lantern workshop). It carries the exact source canvas dimensions, colors, fonts, plot-relative offsets and tavern model transform into owned PlayCanvas meshes/textures. Board wording follows the Beijing calendar: `还有 N 天` → `今日开镇` → `雪镇纪念`. All GPU resources and entities are disposed by `destroy()`.

The module contract is `createCeremonyHost({app,camera,root})`, `update({epochMs,domain,worldReady,visible,dt})`, `state()`, `onCue(listener)`, `destroy()`. The environment epoch is the only clock; calendar offset is fixed at UTC+8. Timeline progresses during hidden/out-of-domain frames but cue delivery is suppressed, preventing duplicate/replayed presentation after resume or re-entry. Each client owns a director; no gameplay authority/event is synthesized.

Dot 6 minimal integration when ready: create once after town root/camera are available; on each frame pass the same `town-environment-bridge.snapshot().epochMs`, current domain/readiness/visibility and `dt`; consume `state()` and `onCue()` from the same frame. Register `destroy()` through the existing `host.deferCleanup`. No import/connection should be added to the public host by Luna. `onCue` is the cue boundary for connecting existing clock/fireworks/audio systems; it is not itself an audio, broadcast, or reward action.

## Verified so far

- `node --import tsx --test tests/world-v4/ceremony/host.test.ts`: 5/5 pass (Beijing opening-day boundaries, original eight placements, two independent clients, late join, hidden-frame suppression, reconnect/re-entry dedupe, authority-loss baseline and all requested ceremony phase boundaries).
- `node node_modules/typescript/bin/tsc --noEmit`: full repository check passed after countdown/banner, authority-gap lifecycle and camera entity type correction.
- UI adds a mobile-safe, pointer-transparent countdown and nine-second New Year banner; `onCue()` exposes the original director cues to the host-owned existing audio/fireworks paths. No fake Presence event, local reward, or second authority was introduced.
- No browser/renderer integration or live Presence test claimed yet. Remaining: renderer smoke, Dot 6 wiring to existing audio/fireworks and network snapshot, and real dual ordinary-client browser simulation against one isolated authoritative epoch. Keep rehearsal epoch private to isolated tests; no public clock switch.

## Resume

1. `git fetch origin`; inspect this branch and latest `origin/codex/daot-rc`; preserve both histories.
2. Finish targeted render/browser validation and original cue/audio/firework parity without changing shared host.
3. Commit small complete production batches and push only `codex/luna-ceremony` for Dot review; do not merge or deploy.
