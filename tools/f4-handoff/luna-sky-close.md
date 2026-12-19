# Luna Sky Close handoff

## Current status

- Branch: `codex/luna-sky-close`; starting base: `origin/codex/daot-rc` / reviewed SHA `6e61149f107e45536e184a7557d123ec235ea1f6`.
- Scope: original academy, residential annex and east-link consumption inside the formal 4.0 sky domain. Dot retains the preview/runtime configuration, common Docker/image, main-island/starport/return wiring and deployment. This branch has not changed those shared files.
- **WIP; not [READY].** No Docker image or current-candidate browser screenshot has been accepted yet. No integration or deployment.

## Confirmed root cause and resource closure

- `tools/start-j-a02-v4-slice.ts` only constructs `skyNeighborhood` when both `!preparationOnly` and `UW4_ORIGINAL_SKY_NEIGHBOURHOOD==='on'`. The status endpoint otherwise returns `enabled:false`; the client lazily imports `originalSkyAnnexNeighbourhoodSelection()` only after that endpoint says true. This is an explicit, safe default-off gate, not a missing client hook.
- The candidate Dockerfile already has matching COPY coverage for `src/server`, `src/shared`, the sky client bundle, both `mount-pins-r1.json` manifests, academy compiled support sidecars, annex support sidecars and `public/models/`. `tools/Dockerfile.v4-candidate.dockerignore` explicitly re-includes the same academy/annex manifest and support directories. Source review suggests the needed paths are in the build context; **this is not proof about a built image**.
- Independently enumerated the closed intake and checked every source file against the manifests: 154 unique V/S routes, 46,388,369 declared bytes, exact byte lengths and SHA-256 for all 154; zero missing/mismatched files. This is source-tree evidence only.
- A targeted in-memory HTTP run of the actual `createOriginalSkyAcademyStatic(..., true)` router served all 154 GET+HEAD routes with exact content type, size and ETag/hash. The local suites passed 8/8 (`original-sky-neighborhood`, `original-sky-academy-intake`, `original-sky-east-link`). They verify closed-door/void preservation, no portals, owned support and bidirectional source-space movement. Full `tsc --noEmit` passed.
- The route test `tests/browser/d-sky-restored.spec.ts` now adds a real-host check for all 154 URIs using HEAD and the expected ETag/content length. The static server hashes each file before returning 200, so a pass demonstrates that it read and validated every listed asset before continuing to campus walk/reload/return. TypeScript passed after this edit; the browser case itself remains unrun.

## Dot's narrow integration patch

The only confirmed shared configuration gap is the candidate's disabled runtime flag. For the isolated 4.0 candidate only, set:

```text
UW4_ORIGINAL_SKY_NEIGHBOURHOOD=on
```

Do not put this into the 3.6 process, preparation-only host, or unrelated preview. No asset COPY edit is proposed yet: current patterns appear to include the complete source closure, but Dot must build the exact candidate image and verify the same 154 routes from inside it before enabling the switch in the selected preview. If image validation finds an omitted path, send the precise missing path and add only that COPY/ignore exception.

For an immutable candidate image bound to a direct isolated host port, the source-owned image probe is `node tools/verify-sky-neighborhood-http.mjs http://127.0.0.1:<port> --enabled`; repeat against the same image with the flag omitted and `--disabled`. It compares GET bodies against the pinned SHA/length/MIME/ETag for all 154 routes when enabled, and requires false readiness plus 404 for every feature-owned support sidecar when disabled. The browser case additionally proves that disabled ordinary sky play does not register or request any of those 154 routes.

## Candidate browser repro

After managed scratch admission is available, from this worktree:

```powershell
python -B "D:/computer learning/vibe_coding/codex_mcp/tools/managed_temp.py" run `
  --request-id luna-sky-neighborhood-20261219 `
  --evidence evidence/d-sky-restored.json `
  --evidence evidence/sky-academy-original-approach.png `
  --timeout 300 -- `
  node tests/browser/d-a01-run-isolated.mjs --sky-neighborhood
```

The isolated runner enables the feature flag only for that process, creates a real ordinary guest at the already-authenticated eastern apron, then the browser spec verifies all 154 host routes and now deliberately visits all four residential tile chunks (`0-0`, `0-1`, `1-0`, `1-1`) with ordinary collision movement. It records per-tile mount/draw evidence and screenshots, then continues into the academy, checks the closed-door collider, reloads from the persisted foot, and walks back. Its flag-off branch also asserts `/__uw4/sky-neighborhood-ready` is false, no residential/academy chunks register, and none of the 154 neighborhood routes are requested. It does not fake the starport flight; the final continuous ordinary-player flight→east-link route must be joined with Dot's accepted arrival evidence, then replayed on the same candidate SHA.

## Remaining acceptance

1. Build the actual candidate Docker image and prove Node imports both JSON manifests, all 154 verified asset routes return from the image, and the status endpoint is true only with the explicit flag. Verify flag-off returns false while original sky remains available; missing/corrupt pin must fail closed.
2. Run the above exact-source formal browser test on ordinary authenticated guest; save screenshots/trace under `.evidence/daot/<SHA>/luna-sky-close/<run>/`.
3. Review entry/campus/residential interior/exterior, all four terrain cells, floor/door collision, original closed doors, lighting/materials/LOD release and reverse walk. The existing test probes academy and annex group, but does not yet prove a new named expansion island or an interaction/minigame; resolve that against the approved manifest and scope rather than inventing access.
4. Dot must provide the accepted legal starport arrival; join on that same visitor and SHA for the full route, persistence/reconnect and return. Record actual HTTP, position/revision, screenshot and frame-time evidence.

## Current local verification / blocker

- `node --import tsx --test tests/world-v4/sky/original-sky-neighborhood.test.ts tests/world-v4/sky/original-sky-academy-intake.test.ts tests/world-v4/sky/original-sky-east-link.test.ts`: **8/8 pass**.
- `node node_modules/typescript/bin/tsc --noEmit`: **pass**.
- Targeted source suite: **8/8 pass**, including 154-route router behavior, closed doors, four terrain support, and 865 bidirectional geometry samples. `tsc --noEmit` and `git diff --check` pass after expanding browser coverage to all four residential chunks and the flag-off/no-early-fetch invariant. The browser assertions themselves still require an admitted run.
- New candidate image probe self-check against the actual source router: enabled mode validated **154/154 GET bodies** (content length, MIME, ETag and body SHA); a separate disabled-mode stub validated false readiness and **77/77 support-sidecar 404s**. This verifies the probe logic and source router contract only, not a Docker image.
- Browser run requested through `managed_temp.py` with evidence requirements; admission refused it with `TOTAL_SCRATCH_BUDGET`. Do not clear or alter other lanes' reservations. Retry once admission allows it; do not substitute a source-only test for image proof.
- Local Docker daemon is unavailable (`docker image ls` and `docker ps` fail to connect to `dockerDesktopLinuxEngine`). No local OCI image exists to inspect; Dot must use the authorized remote/candidate builder or provide an isolated Docker engine before the image gate can run.
