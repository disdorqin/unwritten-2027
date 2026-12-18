# Luna Ceremony handoff

- Branch: `codex/luna-ceremony`; worktree: `.worktrees/luna-ceremony`.
- Base at start: `769d070e2cb431977ef690231bf20fde87b1f7fa` (`origin/codex/daot-rc`, B successor); 3.6 reference: `dbd2c6e018a0fa989d333f3818a748050cdfc37b`.
- Scope: Luna-owned ceremony module only. No edits to `vertical-slice-main.ts`, shared environment host, other worktrees, or deployment paths.
- Dot integrated the opening board/couplets and timeline into `origin/codex/daot-rc` at `92affb28459fb9f6c1369327ad9fce0306e3ca10`: deferred allocation after playable-town/epoch readiness, same `presence.townEnvironment.epochMs`, domain/visibility gates and deferred cleanup. Current Luna tip adds the original 3.6 chime audio path and exact bell position on top of that integration; those new lines are not yet in `origin/codex/daot-rc` and should be cherry-picked/reviewed by Dot.
- First package `ab997a9c2` was pushed immediately for Dot review. Luna merged reviewed RC `6e69a19ba` via ordinary merge `c1cebea910b5e4a43b8f2a009e0a18f6566db13c`; changed paths did not overlap. Current unpushed delta adds explicit visibility loss and Dec-30/Dec-31 first-minute boundaries; no force-push.

## First production increment

`src/client/engine/world/ceremony/host.ts` restores the original 3.6 opening board and all eight doorway banners (the two original couplet texts on both sides of the clocktower, post office, tavern and lantern workshop). It carries the exact source canvas dimensions, colors, fonts, plot-relative offsets and tavern model transform into owned PlayCanvas meshes/textures. Board wording follows the Beijing calendar: `还有 N 天` → `今日开镇` → `雪镇纪念`. All GPU resources and entities are disposed by `destroy()`.

The module contract is `createCeremonyHost({app,camera,root})`, `update({epochMs,domain,worldReady,visible,dt})`, `state()`, `onCue(listener)`, `destroy()`. The environment epoch is the only production clock; calendar offset is fixed at UTC+8. Timeline progresses during hidden/out-of-domain frames but cue delivery is suppressed, preventing duplicate/replayed presentation after resume or re-entry. Each client owns a director; no gameplay authority/event is synthesized. `createCeremonyTimeline()` lives in a testable internal module and is not re-exported by the runtime host.

Dot 6 minimal integration when ready: create once after town root/camera are available; on each frame pass the same `town-environment-bridge.snapshot().epochMs`, current domain/readiness/visibility and `dt`; consume phase/countdown and `onCue()` from the same frame. Register `destroy()` through the existing `host.deferCleanup`. The environment host remains sole owner of global light/snow; do not apply `state().dimLevel` or snow intensity again. No import/connection should be added to the public host by Luna. `onCue` is the cue boundary for scheduled chime/firework presentation; it is not itself an audio, broadcast, or reward action.

The cue callback now routes original 3.6 chime cues through `playTowerBell` (`small` hourly strikes, `tick` countdown, `grand` climax), using the original tower bell world position and camera distance. AudioContext is primed only by the first user gesture, and is closed/listeners removed on teardown. This port is covered by a cue-mapping/landmark test. Runtime fireworks parity remains outstanding: the old 3.6 `launchCeremony` is in the Three viewer and not imported here; `createPlazaFireworks` in PlayCanvas consumes validated Presence fireworks events, not the scheduled 3.6 ceremony score. Do not emit fake Presence events to start the midnight show. A scheduled fireworks renderer or precise Dot-owned cue integration is still needed.

## Verified so far

- `node --import tsx --test tests/world-v4/ceremony/host.test.ts`: latest managed run `run-45e64130ca3441628cf04570ae5b0989`, 6/6 pass (Beijing opening-day boundaries, original eight placements, two independent clients, late join, hidden-frame suppression, reconnect/re-entry dedupe, authority-loss baseline, phase boundaries, and original 3.6 bell cue mapping/position); `scratch_removed=true`, `cleanup_error=null`.
- `node node_modules/typescript/bin/tsc --noEmit`: full repository check passed after the private timeline extraction and camera entity type correction.
- Post-RC merge full `tsc --noEmit` also passed in `run-e696bb3c1ee24b9dbc003f3314c6c954` (30.0 s; `scratch_removed=true`, `cleanup_error=null`).
- Current full typecheck after the two-client browser fixture passed in `run-f5762bb605234152a5ba48568a3457f1` (28.6 s; `scratch_removed=true`, `cleanup_error=null`).
- Full typecheck after adding visibility-loss and date-edge assertions passed in `run-6f2b4e80d07f40a28b35d5e015942f03` (29.5 s; cleanup verified).
- Post-RC merge deterministic timeline tests passed 5/5 in `run-3abfdafdc709470482314ae5a3b762dd` (`scratch_removed=true`, `cleanup_error=null`).
- Bundled `host.ts` in memory with esbuild: 496,216 bytes; 0 `three` inputs and 0 `terrain.ts` inputs. This avoids pulling the legacy terrain renderer into the PlayCanvas ceremony module.
- Added `tests/world-v4/ceremony/host.browser.test.mjs` + `.browser.ts` for 390×844 isolated Chromium DOM, Canvas texture, timeline and lifecycle smoke using NullGraphicsDevice (not a GPU image/render quality claim). Managed run `run-7ca9f1239ff54ffb93a0168cee727bb8` passed 1/1; receipt is `.evidence/managed-temp/run-7ca9f1239ff54ffb93a0168cee727bb8/result.json`, `scratch_removed=true`, `cleanup_error=null`. Two earlier fixture assertions exposed a wrong Beijing Jan-1 boundary and mount-versus-label count; both are fixed.
- Expanded the Chromium fixture to two separate PlayCanvas Application instances sharing each injected authoritative timestamp, with one client hidden/out-of-domain at a countdown tick. Managed run `run-8b7c1dea7bc8484c8255e2b0fb2eeaed` passed 1/1; receipt `.evidence/managed-temp/run-8b7c1dea7bc8484c8255e2b0fb2eeaed/result.json`, cleanup verified. This is deterministic client-module simulation, not formal Presence/network or natural town-entry validation.
- Latest dual-client browser pass `run-ef0fb9e60e2b481d9ae6ad0f00af9b7f` additionally checked visibility=false, return-to-town and no replay; cleanup receipt is `.evidence/managed-temp/run-ef0fb9e60e2b481d9ae6ad0f00af9b7f/result.json`.
- Latest post-audio-edit full TypeScript check `run-a01d67c269ff47dda7bdd4e5fdd3a836` passed (`scratch_removed=true`, `cleanup_error=null`). Latest post-audio browser host pass `run-88d946b6448345e690f8b6bd8343661b` passed 1/1 (`scratch_removed=true`, `cleanup_error=null`); isolated NullGraphicsDevice browser smoke only, not GPU fidelity or Presence integration.
- UI adds a mobile-safe, pointer-transparent countdown and nine-second New Year banner; `onCue()` exposes the original director cues to the host-owned existing audio/fireworks paths. No fake Presence event, local reward, or second authority was introduced.
- No full RC/browser Presence integration or live GPU screenshot claimed yet. Isolated ceremony host DOM/canvas lifecycle test is green. Remaining: Dot 6 wiring to the shared snapshot and PlayCanvas audio/scheduled fireworks; real dual ordinary-client browser simulation against one isolated authoritative epoch; final natural-entry render. Keep rehearsal epoch private to isolated tests; no public clock switch.

## Resume

1. `git fetch origin`; inspect this branch and latest `origin/codex/daot-rc`; preserve both histories. Latest synced RC is `6e69a19ba`.
2. Finish scheduled firework renderer/cue parity without changing shared host; perform natural-town render and real two-client Presence validation when the Dot candidate permits it.
3. Commit small complete production batches and push only `codex/luna-ceremony` for Dot review; do not merge or deploy.
