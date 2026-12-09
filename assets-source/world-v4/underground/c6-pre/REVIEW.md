# C 4.0 C6-pre — historical offline admission review

> 本页为 `d10b57491` 历史基线。当前审查以 [C6-FIX-REVIEW.md](C6-FIX-REVIEW.md) 为准；唯一 registry 已增量更新，99/99 离线测试通过，禁止正式挂载。

Status: C6-pre offline preparation delivered; R6 admission HOLD. Content commit ef5d2a8352bdcba6e7bbdf12479a0378aebb3577; accepted R5 b5e92b9d1a8af905833346916d2f83f711b8189b; AB reference f0aa740eabd77991d51b613e224a573737a2ae59. Worktree .worktrees/window-c, branch v4-underground. No shared core, live host, official registry, deployment or authority modifications. R5 body self-assessment remains 93/100; no new chunks or area.

## Only review entry

Read [registry-candidate.json](registry-candidate.json) as the single selected C6 envelope. candidateOnly=true, mountAllowed=false; nested registryPayload is for review, NOT direct live registration. Historical R5 [selection](../r5/delivery-index.json) is retained as input, not a second selectable manifest. [sidecar-index.json](sidecar-index.json) locates adapted v2 support; [activities.json](activities.json) records proposed bindings; [minimal-entry.json](minimal-entry.json) is an isolated offline diagnostic, not a second entry or transfer grant. [support-route-probe.json](support-route-probe.json) reports actual AB query findings. All four old-wall closed alternatives remain selected; open connection alternatives remain uninstalled.

94 chunks, 3512 instances, 781 unique asset IDs, 1696 selected V/S dependencies (deduplicated, not a count of regenerated files), 955 floors, 7914 blockers, 8869 unique placement colliders. 1665 legacy nonuniform scales corrected from render order to ENH. 468 repeated asset references preserve shared prototype IDs. 156 empty and 468 blocker-only sidecars accepted explicitly; no truncated selected sidecar, schema warnings zero. Original R5 assets untouched. Exact old origin, proposed origin/extent, wire centimetre transforms and checkpoint re-encoding flags are candidates only. Global geometry and original domain-local data are separate from wire-local encoding. Original prototype local THREE support is transformed exactly once; no global translation baked back into prototypes. V/S/P/N indices, LOD refs, bytes, active-domain filtered worksets, original bakes and optimization references remain in the envelope. Bytes are on-disk dependency costs, not GPU residency or frame-rate.

| Existing domain | Selected chunks |
|---|---:|
| underground/mine | 25 |
| underground/crystal | 1 |
| underground/mine-2 | 14 |
| underground/warrior-city | 36 |
| underground/palace | 18 |

Four production regions still contain 26/14/36/18 chunks. The existing crystal domain is preserved; its two physical cross-domain seams are explicitly denied as transfers. Do not reinterpret crystal as mine to bypass the original gate. All extent/origin changes require R6 review; no new domain created. The four surveyed side connections are not installed. Exact 134m and 120m continuous analytic slopes retained, no horizontal tiles substituted.

D donor: pinned 347130b692850a2eddbf96604f6b12193d0b8faf. Fifteen donor asset IDs with actual pinned LOD hashes; no donor GLB copied into C. Both houses' already-placed 54 floor/tread and 51 wall boxes receive the outer city transform only, verified by AB v2; six separate door bindings remain unbound. Annex requires D asset delivery and independent support provider, not visual-AABB substitutes. D support is outside the 8869 C colliders and not inserted into the C flat-route probe.

25 proposed original activity classes, all 46 existing dynamic instance IDs and six D door leaves mapped, enabled=false / mountAllowed=false. Original shaft, lift, ferry, pump, crystal, tool/ore, combat, snow, forge/material, guardian, vault, star stone and key ownership preserved. Cart/turnout reducers do not imply a registered public event; absent or unapproved wire remains null. No new reward, event dispatch or permission. Core/ship and original plot gates remain locked. Decorative effects provide no grant.

## Targeted detail only

Three in-place static additions, 12 instances, no added floor, no increased selected bounds, no dynamic or authority change. Actual combined original/new mesh proofs: 34590 rays, 4657 route samples and 216 stair rays. Three matched CPU GLB comparisons (not in-game images):
- [warehouse](details/warehouse/comparison.png): rack and cargo detail.
- [upper wall](details/upper-wall/comparison.png): coping, relief, pilasters and sconces; retains two original stairs, not an expanded new ring.
- [ship](details/ship/comparison.png): rear nozzles and armor detail; no new accessible cabin or unlock, not a claim of complete replacement hull.

Keep prior 23 main UV2 room bakes and separate old corridor, Meshopt/shared models and valid static batching. No new lightmap is claimed; additive details do not replace old UV2 geometry.

## Verification

Exact AB Git blobs loaded from isolated C evidence directory; eight pinned source SHA256 values embedded in the registry. B worktree was changing; no uncommitted B version used and no B files modified. Public parser/SupportIndex used directly, not a C replacement physics engine. Isolated mine-camp link: 108 flat steps pass actual AB support/body checks. Full offline regression 92/92 PASS (83 previous + 9 new); five core output Git blob hashes identical after repeat compilation.

| Domain | Flat samples | Pass | Body blocked | Support missing |
|---|---:|---:|---:|---:|
| Mine | 11661 | 11659 | 2 | 0 |
| Crystal | 324 | 324 | 0 | 0 |
| Mine-2 | 13223 | 13221 | 0 | 2 |
| Warrior city | 12657 | 12349 | 308 | 0 |
| Palace | 13642 | 13642 | 0 | 0 |
| Total | 51507 | 51195 | 310 | 2 |

Actual AB body checks leave 312 unresolved samples. Main cause is static porch/stair edges (3.5cm raised porch reconciled on actual floor; adjacent higher floor still body-blocks), plus two river seam support misses. 504 nonflat segments excluded from flat sampling. Probe includes coordinates and collider IDs; this is not a claim of walkability or live gameplay. No closed door was removed to inflate pass counts.

Reproduce from C root, with pinned AB and D Git objects available:
```sh
node --import tsx tools/asset-pipeline/import-source/underground-c6-pre.mjs
node tools/asset-pipeline/import-source/underground-c6-activities.mjs
node --import tsx tools/asset-pipeline/import-source/underground-c6-probe.mjs
node --import tsx --test tests/world-v4/underground/*.test.*
```
Detail sources are already generated and committed. Rebuild only those packs if needed using underground-c6-detail.py and underground-c6-detail-previews.py.

## Blocking interfaces and next admission gates

1. AB pinned support is yaw-only constant-top boxes. Need an approved exact analytic/slope or mesh provider for both original ramps; no approximation or duplicate engine.
2. AB needs independent S-only donor provider and D's pinned binary dependencies plus approved door-state mapping. Do not double-transform house boxes.
3. Shared loader/compiler integration: current legacy compiler rejects shared IDs/root URI forms that pinned per-chunk reader accepts; blocked partial S and active-domain working set behavior require AB review. Review envelope must not be passed to loader as-is.
4. Approve original domain bounds/origin and checkpoint migration; retain crystal gate authority and denied seams until reconciled. Do not install any side wing or new registry independently.
5. AB movement controller must resolve the 310 blocked step contacts and two river seam support misses, then validate nonflat segments and actual entry/return.
6. Total-control R6 must authorize the per-activity bindings, protected original gate/quest state, single original transport authority and safe rollback. Cart/turnout, local doors, pump/ferry, lift and other dynamic motion not runtime-verified by C6-pre. No real multiplayer, first-person game, device performance or deployment evidence.

Stop at offline C6-pre review. Request total-control R6 only after review; no automatic activation.
