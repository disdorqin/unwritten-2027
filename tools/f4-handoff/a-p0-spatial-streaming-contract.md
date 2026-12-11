# A line — P0 spatial-streaming contract (first candidate)

Baseline: `25e29a990212db49a75430cbadde85664c4876ee` (`town-blockout-integration`).
Implementation branch: `v4-p0-streaming-recovery`.

## First cut shipped in A2

`compileLegacyWorld()` now partitions `town-core` by the original placed instance. The
runtime registry keeps the immutable authored source chunk files as the canonical
record, but each asset/placement is independently downloaded, decoded, validated,
and transactionally committed. `town-street` keeps only the original town-walk mesh;
its original street-props placement becomes `town-street-props`. No mesh, sidecar,
texture, material, transform, instance ID, source path, semantic ID, or dependency
was changed, removed, or regenerated. Chunk geometry bounds are calculated from the
eight corners of the original V bounds transformed by the original quaternion and
scale; they are not made-up grid boxes. The same original S sidecar and full source
instance remain with each placement, so original S cannot disappear at a partition
boundary.

Runtime chunk IDs for the currently generated registry:

| Chunk | Stable instance | Source placement / encoded V bytes |
|---|---|---|
| `town-street` | `uw.town.town-street.original-town-walk.01.i01` | primary birth/walk area / 26,885,880 |
| `town-street-props` | `uw.town.town-street.street-props.01.i01` | original street dressing / 19,932 |
| `town-core` | `uw.town.town-core.town-fill-north.01.i01` | northern terrace source / 407,492 |
| `town-core-tavern-captured` | `uw.town.town-core.tavern-captured.01.i01` | captured tavern V / 16,371,592 |
| `town-core-town-fill-*` | exact `town-fill-*` source instance | every remaining original terrain/landscape placement, each independently owned |

The full generated mapping and conservative transformed bounds are in
`assets-source/world-v4/legacy/legacy-world.registry.json`. Compile command:

```powershell
node --import tsx tools/asset-pipeline/export-legacy/compile-legacy-world.mjs
```

`tests/world-v4/town-spatial-partition.test.mjs` verifies a one-to-one instance ID
mapping, byte-for-byte JSON equality of the source asset definitions (therefore V/S
URIs, hashes, material family, semantics, dependencies and source revisions), and
all original transforms. The original source chunk manifests remain untouched.

## Adapter changes required from F7 (public `vertical-slice-main.ts` owner)

Apply these as one minimal main-adapter patch; A does not edit that shared file:

1. Remove `town-core` from `requireCompleteChunks`; keep `town-street` strict. The
   spawn point `[223,180]` is within the original walk asset bounds and its exact S
   owner is `town-street`; waiting for the 16.37 MB tavern is no longer needed to
   certify spawn.
2. Delete the block that appends every `town-street.*` canonical terrain source to
   `town-core`. Source ownership is now per-asset chunk and must follow the real
   source asset. Do not synthesize a `town-core` terrain lease for street S.
3. Build the ground visual's tile bounds as the union of all `terrainScopes` bounds,
   not just `terrainScopes.get('town-core')`: `town-core` is now the north-fill
   instance and does not spatially contain the birth point.
4. In the zodiac-site ownership check, derive the owner chunk from the returned
   canonical terrain ID and require `terrainLeases.has(ownerChunk)`. Do not keep the
   old `town-core` literal for the source ground at `[416.5,229]`.
5. Keep `streetRoot` lookup on `town-street`; it still owns the unchanged original
   walk instance. Preserve `zodiacOxSite` blocker ownership and semantic IDs; those
   are not terrain-owner aliases.
6. Pass `maxConcurrentChunkMounts: 2` to `DomainLoader`. The loader default remains
   one to preserve existing callers; this adapter opts into two independently staged
   V/S mount transactions. Asset container downloads/decodes continue using the
   existing finite shared `ContainerRegistry` cap (4), with the existing cache,
   deduplication, cancellation, refcount release and per-chunk atomic publication.

Exact gate predicate for the birth foot (`town` domain, `[223,180]`):

```ts
const hit = support.query({ east: point.east, north: point.north,
  heightH: point.height, maxDrop: 0.24, domainId: 'town' });
const prefix = 'legacy-town.canonical-terrain.v1:';
const ownerChunk = hit?.canonicalId.startsWith(prefix) ? hit.canonicalId.slice(prefix.length) : undefined;
const sourceCertified = !!ownerChunk && terrainLeases.has(ownerChunk);
```

The caller must additionally verify the expected stand-height tolerance and clear
body capsule. This predicate does not accept a visual-only chunk, unrelated support,
failed source S, or an unleased remote region.

## A1 measurement fields

The existing public cold-bandwidth scenario is extended rather than reimplemented:
same candidate, cold context, same CDP 4 Mbit/s / 60 ms limit and exact V/S readiness.

* GLB `PerformanceResourceTiming` remains request/transfer wall; overlapping
  requests are not summed as a false serial startup time.
* `post-response-container` is response end to PlayCanvas container admission. It
  includes decode, parse, decoded-footprint inspection and admission, not a pure
  decoder timer.
* `support-ready` isolates sidecar fetch/parse/transform wall; `tier-build-ready` is
  complete V/S/instance staging; `scene-commit` measures synchronous atomic scene+support
  publication. The real startup-view release time is recorded separately by the browser.
* Browser GL upload hooks report JavaScript-to-driver submission calls and CPU wall,
  **not** GPU-process completion. Current cold run selected WebGPU, so the follow-up
  instrumentation must also wrap queue `writeBuffer`/`writeTexture` before treating
  those counters as backend-complete.
* Startup gate release / support / input readiness is measured independently from
  asset bytes. Terrain certification requires a real S lease at the foot.

Baseline on the pre-partition source candidate: formal isolated `v4-slice.html`,
WebGPU, clean console/HTTP, both original chunks mounted, real WebSocket presence,
CDP 4 Mbit/s/60 ms cold entry passed in 36.5 s (`f7-p0-cold-public-bandwidth`).
This is a before datum only and does not establish the new partition's final 15 s
target or ordinary gameplay/boundary parity. Rerun with retained evidence after F7
applies the adapter patch.

## Remaining A3

Per-placement atomicity reduces failure blast radius but does not yet implement
bounded parallel chunk prefetch/build or GPU mount budgets. Preserve `ContainerRegistry`
deduplication, shared-consumer cancellation, refcounts, decoded-resource admission,
old-tier retention and `DomainLoader.atomicSwap`; implement bounded concurrency next.
`town-street` (26.89 MB raw V, one LOD) is still indivisible. Only split its GLB if
the instrumented birth budget demonstrates it remains the blocker; any split must
have an exact triangle/material/vertex-color/transform/semantic conservation check
and matched boundary S coverage.

Apply the adjacent minimal adapter patch from the target branch with git apply --unidiff-zero tools/f4-handoff/a-p0-streaming-adapter.patch; it modifies F7-owned ertical-slice-main.ts only and is preflighted against this baseline.

## A1 browser result (first measured partition candidate)

Measured through the isolated formal `v4-slice.html` host, cold Playwright context,
real WebSocket presence and WebGPU/ WebGL2 renderer; the adapter+exact registry pin
patch was applied only in this test checkout and restored immediately after each run.
No production/public server was modified.

| Mode | Renderer | Startup gate released | Birth walk V request | post-response container | S resolve/transform | full V/S tier stage | atomic scene commit | GPU submission CPU |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| CDP 4 Mbit/s, 60 ms | WebGPU | 22.78 s | 5.92 s, 2.626 MB encoded / 26.886 MB decoded | 131 ms | 1.566 s | 7.717 s | 10.8 ms | 50.8 ms, 1,387 calls |
| unshaped local test host | WebGL2 | 5.31 s | 267 ms | 14.8 ms | 14.8 ms | 387 ms | 5.1 ms | recorded in same run |

Under the limit, startup released after the original street V/S mounted while the
far town-fill work remained loading; the 16.37 MB tavern independently mounted and
did not gate the spawn. `W` moved the real simulated guest north by 4.97 m with
support still certified. No browser console or HTTP errors. The actual cold target
of <=15 s is **not met** (22.78 s); the gap from birth scene commit (~17.42 s) to
release (~22.78 s) is ~5.36 s and needs profiling/optimization, not hand-waving.
The normal-run result is 5.31 s; this is an isolated local host, not public-Internet
latency proof.

Retained artifact directories (JSON includes transfer/stage detail and hashes):

- 4 Mbit/s: `.evidence/managed-temp/run-37799317fe05438c8b5babb3aa226fde/`
- normal: `.evidence/managed-temp/run-b11b3ef7b4bb4b56a436b676101868d9/`
- initial cold screenshot: `.evidence/managed-temp/run-37799317fe05438c8b5babb3aa226fde/1-p0-cold-first-frame.png`

Both completed runs report `scratch_removed:true`; managed-temp receipts remain in
those directories.
