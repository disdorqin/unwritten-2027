# C 4.0 underground offline delivery — 2026-12-04
Registered worktree: .worktrees/window-c; branch v4-underground. Base 53992122f72afcbb0922f275f969bb5f4e229fbf. A read-only contract d4eea5d496f38441581e8b7d57a69713932eae84. Old final-joint-integration at 2a6fbb293 retained; do not mount or publish any of these local candidates before total-control G2 placement and seam review.

## Completed offline work packages
- C-P01 1b473d57e: 33m enclosed mine M1 (seven authored regions), two-storey dormitory with 18 physical stair treads, preserved old anchor inventory in legacy-protection.md.
- C-P02 c898aa8e5: four-building 52x27m miner campus (dormitory, canteen, tool house, infirmary); Cave Falls donor plan with dry bridge; crystal pool hall and bridge; river transfer with pump room, rail depot, separately authored boat and dry bypass.
- C-P03 251d0fd38: source Dwarf Hall plan scaled to 2.4m grid, enclosed column hall/bridge/treasury/vestibule/foundry/closed gate; 66x48m three-terrace warrior city (six instances of two-storey residence, forge/tavern/market prototypes, 36 outdoor stair risers), 28x40m palace colonnade and lateral return galleries. C originals are intentional reusable geometry prototypes, not claims of original VKI mesh exports.
- C-P03 cross-branch reuse c4ed9639f: D commit 347130b692850a2eddbf96604f6b12193d0b8faf, 40x24m stone annex and two actual source dwellings 220/246, 15 donor asset IDs. References only, no donor binary copied. All 15 referenced LOD0 SHA256 verified; actual triangle rays at the new threshold and stairs: 204+216 passes, no failures. Added stone threshold slab after detecting a real source-to-street support gap. Reuse D's source metadata and notices; retain donor state binding only as reference, no new authority.

## Build and check (offline only)
Run in this worktree, Python with numpy/PIL/trimesh/rtree, Node dependencies. Fetch donor ref when needed; A reference must be locally available.
- python tools/asset-pipeline/import-source/underground-build.py p01
- python tools/asset-pipeline/import-source/underground-expansion.py p02
- python tools/asset-pipeline/import-source/underground-halls.py p03
- git fetch origin v4-sky-space
- python tools/asset-pipeline/import-source/underground-d-interop.py
- python tools/asset-pipeline/import-source/underground-offline-audit.py
- node --test tests/world-v4/underground/offline-contract.test.cjs

17 C packs / 98 asset regions / 148 unique actual GLBs reimported. LOD0 44,482 triangles / 4,761,792 bytes; LOD1 30,382 triangles. These are unique pack-level sums excluding D donors and repeated instance expansion, NOT resident scene or GPU budgets. 15,856 individual path samples, 3,156 campus assembled samples and 10,312 warrior-city assembled samples; all sampled paths passed independent support and blocker checks. Individual paths additionally pass overhead slab clearance audit. 17/17 pinned A schema/collision-reader tests. PNG previews are CPU geometry inspections, not game screenshots. See offline-audit.json and per-pack recipe.json, partition.sidecar.json, plan-preview.png, near-preview.png; assembled-near-preview.png for the two complexes. Shared 4 texture files; local deterministic vertex ambient/tint, no UV2 lightmap or true global illumination. Per-room material grouping, LOD0/1 with unchanged support, content-hash keys and cache hits; no measured FPS, HLOD, KTX2, streaming budget or resident memory evidence.

## Ownership / placement gates
- Every candidate uses a local ENH metre frame. Actual GLB coordinates E,H,-N; support sidecars are independent authored raw XYZ boxes. Schema v1 candidate transforms are NOT game positions. Per-pack portal/anchor records are local surveys only. City/campus placements are explicit independent prototype references in partition.extra.layoutPlacements; not combined production manifests.
- Existing four underground layers, crystal domain, plot, star stones, old shaft, permissions, return transit, U17 and ferry runtime unchanged. Exact legacy anchors in legacy-protection.md. Do not mount until surveyed old/new volume alignment, continuous entry-and-return, domain bounds, physical support, protected anchor clearance, dynamic state bindings and G2 review pass. Annex proposed east connection requires an actual wall aperture and seam support; it is not already connected to the old city.
- C source vendor directory preserves pinned MedievalVillageKit CC0 files and NOTICE. Original mine/dwarf/falls Blender meshes are not yet exported into C packs; we adapted actual layout/parameter data. D imported real Town/IRCSS/VKI assets; reuse their IDs and fixed revisions rather than duplicating the shared converter or files. Final textures, actual source cave mesh conversion, model detailing and expanded world placement still need work.
- No modifications to A/B engine, existing runtime, old domain registry, source server, main or town-release. No deployment. Preserve untracked legacy evidence and generated superseded objects; never reset or remove them.
