# C 4.0 offline review candidate — 2026-12-04
Current content head ae604dc1a; registered .worktrees/window-c/v4-underground; base 53992122f. A schema test reference d4eea5d49. Root's latest AB stable collection order assigns the real old-world G1/G2 joint host to successor Codex in B worktree; C remains P0 offline only. This supersedes earlier handoff snapshots, not the old gameplay authority.

## Current selection (do not load all revisions together)
Use native-assembly/mine-camp-return-connected/assembly.json for the mine, finished camp, real six-metre passage and return-cage waiting chamber. Its four furnished houses are the same verified finished prototypes from mine-camp-finished. Use native-fusion/crystal-hall, cave-falls and river-transfer as separate candidate rooms; global old/new placement and crystal/river connections are not certified. Use native-assembly/depth-minus140-to-minus165 and depth-minus165-to-minus190 for offline transit module review only; these contain shallow steps, not the old analytic slope. Use native-assembly/warrior-city-connected/assembly.json for six homes, three services, wall ring and two pinned D donor thresholds; dwarf-column-hall is a separate entrance-hall candidate. Use native-assembly/palace-guard-connected/assembly.json for the two actually joined halls, including sealed core. D donor geometry source and support adapter dependency is explicit. Capacity fixtures under native-capacity are NOT additional production districts. All local positions require G2 placement; no new domain, transfer, keys, quest rewards, cage/ferry support or permission granted.

## Received commits
35d71b5a2: actual return station, guard/vault/core, double-stair wall; closed barriers and shaft void tested.
3b0e62ef3: 13 material/detail variants, actual glazed openings, original furnishings and finished camp. Three new VKI texture sets, eleven sets / 33 shared PNGs; texture cache 11/11.
b55bad213: 134m and 120m depth corridors, 400 shallow treads, 6,150 samples and 2,448 actual tread/headroom rays. Geometry deviates up to 0.125m from old analytic slope; not approved substitution.
9199bee3e: 19 main-room 1024 UV2 Cycles lightmaps, independent immutable shell geometry; old corridor 512 bake also retained. 19/19 cache hits after correcting Blender long-name truncation by stable assetId/instanceId. Preview camera fill excluded from bake. Market preview was interrupted; no claim of market final visual acceptance.
80a7d5709: initial exact static room material merge and meshopt.
6aaa8e8e2: real city union, six full two-storey houses and three services, double-stair wall and two D house thresholds; 15,355 path samples, 34,680 triangle rays, 1,080 stairs, 204 donor threshold rays; D interiors retain earlier independent stairs evidence, not a newly proven complete full-city D interior tour.
f6de0770b: real 9-chunk mine-camp-return assembly (5,894 samples, 44,070 rays) and 3-chunk palace-guard assembly (6,172 samples, 46,110 rays); central sealed gate geometry unchanged; both old and new candidate permissions untouched.
f273b5351: 32/64/128 actual repeated full dwelling fixture: 36/72/144 chunks, 280/560/1120 model instances, 69,504/139,008/278,016 placed triangles. Actual 8-house prototype geometry, 10,930 path samples, 36,000 triangle rays, 864 stair rays, 390 pair-of-cells seam rays, 52 seam samples; every larger cell references identical validated geometry and translation; not an independent live walk of each house. Fixed first two cells 140 instances and 4,171,228 unique on-disk resource bytes (GLBs+PNG+sidecars), not measured network/GPU. Manifest bytes do grow with size, actual entry manifest delivery needs A planner.
ae604dc1a: refreshed 53 exact room HLOD groups, 1,721 -> 359 primitives, all 243,850 source triangles retained. Meshopt 32,957,364 -> 12,711,532 file bytes, 2,035 independent buffer-view byte comparisons, uncompressed default remains. 42 cache hits/11 misses for new scenes. 7/39 native LOD candidates simplified 5,242 -> 5,062 triangles, sampled maximum local surface deviation 0.02360m; other 32 retain original; no default switch. These are not frame-time measurements.

## U01–U16 disposition
|Package|Export/import offline geometry|Remaining before formal acceptance|
|---|---|---|
|U01 camp|4 furnished buildings and real routes|old pickaxe/horse anchor overlay, actual open/close, actual live controller|
|U02 mine|33m native mine, 29 source rail pieces, 2 surveyed workfaces|real cart loop operation/turnout continuity, original ore and white-list|
|U03 crystal|bridge, native clusters, pool, return ring|monkey/gate and old/new physical connection|
|U04 shaft|actual void, cage and closed gate, connected station|original recall/ride/return authoritative transport|
|U05 river|banks, ferry geometry, dry bridge, native waterfall|old water state and actual moving vessel/dock boarding|
|U06 pump|room and 3 local maintenance sites|original pump/valve/water-state events|
|U07 depot|actual loading carts, racks, rail|live mine transport and interaction|
|U08 depth|two full-length locally tested shallow-step module assemblies|preserve exact old slope/anchors; canonical S and G2 seams|
|U09–12 city|3 terraces, 6 full homes, 3 services, double stairs, connected D thresholds|dwarf entrance and old forge/rooster/palace connection; D support canonical adapter; planned 12–24 mixed buildings not a completed production expansion|
|U13–15 palace|processional halls, side chambers, guard ring, solid locked core, return routes|old dog/boss/vault/ship authority, surveyed old placement; no story bypass|
|U16|offline subregion proofs, no shared runtime edit|full four-layer entry/return, real dual-player states, five cycles and PC/mobile performance|

## Hard blockers and remaining asset limitations
- Current A domain-loader resolves sidecar by assetId/instanceId but does not transform it by instance ENH placement and only requests sidecars when supportRequired=true. As a result independent blocker-only/rotated/translated assets cannot be considered correct support in actual host. Canonical local placement-support unions in assemblies are review data, not silently consumed by runtime. A/B successor must add correct transform, blocker ingestion and unique canonical identities; do not convert visual bounds into fake floor.
- UV2 bakes and HLOD are separate alternatives. Current HLOD uses original near mesh attributes and does NOT include the room-specific baked UV2/atlas signature. A must bind correct lightmaps and choose compatible batching rather than enabling both on the same asset blindly. Some newer linked variants lack their own matched bake, and not all secondary rooms/props have baked lighting.
- KTX2/Basis encoder not found on local PATH or existing project node_modules; no unsupported executable installed. Keep verified PNGs. Actual runtime texture dedup, decoder acceptance, GPU upload/residency, water animation shader, lightmap decode and same-view quality comparison not yet done.
- Actual 320x260 / 400x320 / 360x300 / 280x240m production extents are design candidates, NOT completed world size. The connected offline subregions are smaller, and not all old/new layer seams surveyed. No invented full-depth connection.
- Compile cache verified for textures, room bakes and HLOD; raw native source conversion/shell compile not fully incrementally cached. LOD candidates have modest reduction and retain vertex payload; no claim of lower download or FPS from simplification alone.
- No public engine or server files changed; no integration/release merge; no deployment. Formal mounted/traversable/authority/verified states remain unproven, no live first-person or device FPS claims. C source/export/import offline review candidate only; not final acceptance or G2.

## Reproduction
See HANDOFF.md for earlier pinned sources and original build steps.
python tools/asset-pipeline/import-source/underground-round3.py station vault wall
python tools/asset-pipeline/import-source/underground-round3-audit.py
python tools/asset-pipeline/import-source/underground-finish.py
python tools/asset-pipeline/import-source/underground-mine-camp-link.py --finished
python tools/asset-pipeline/import-source/underground-depth-link.py
python tools/asset-pipeline/import-source/underground-room-bakes.py
python tools/asset-pipeline/import-source/underground-city-assembly.py
python tools/asset-pipeline/import-source/underground-return-assembly.py
python tools/asset-pipeline/import-source/underground-capacity.py
node tools/asset-pipeline/import-source/underground-native-lod.mjs
python tools/asset-pipeline/import-source/underground-native-lod-audit.py
python tools/asset-pipeline/import-source/underground-hlod.py
node tools/asset-pipeline/import-source/underground-meshopt.mjs
node --test tests/world-v4/underground/native-fusion.test.cjs tests/world-v4/underground/offline-contract.test.cjs tests/world-v4/underground/hlod.test.mjs
Latest 60/60 tests pass on actual C worktree. All prior tracked outputs and untracked evidence preserved.
