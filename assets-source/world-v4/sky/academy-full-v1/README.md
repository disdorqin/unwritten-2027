# S05 — full observation academy and library, offline candidate

Replaces the prior *cutaway-only* academy landmark in residential-island-v1, not the original sky city or old observatory. No new accepted entry, orbital gate, runtime, game authority, or release.

## Source and actual construction
- IRCSS MIT b49b3c1dca15a57f3696e23c6f3ba8badf1fa6a3, Demo-MagicSchoolV2.blend / BuildingB-sides.003 / GenerateChurchBuildingB. The prior source had BackBuildingType=Nothing and Spawn Door=false; the new exporter evaluates the exact source graph with WholeBuilding and Spawn Door=true. Original raw regenerated GLB SHA in index.json, retained in the local authoring cache; source license included here.
- Complete same-source exterior, wall, roof and central doorway. The measured original door quad is 2.5m wide, 4.5666m high; precisely one central quad removed, both side panels retained. Two independently hinged physical wooden leaves fit the existing opening, original body and new interior share one measured frame. The prior incomplete shell is not mounted alongside this one.
- Actual footprint 24.49 × 33.20m, height 30.00m. New candidate placement E224 N111 H750, yaw π, measured fit between existing dwellings and perimeter. Ground archive/reading deck and upper reading/armillary deck at local 0.10m and 9.65m; 48 real stone risers, 0.198958m rise and 0.34m tread, guarded actual stairwell, mid landing and structure. Upper source roof/attic not accessible, no phantom upper floor. Physical floor/support polygons, original low-height wall triangles and rail/door collision separated from visuals.
- 5 original L12 CC0 library furniture generators (80e0952f6f2b52dcf292c7fbd32fc2be85f9eb01), actual bookcase/scrollrack/book geometry and original UV, project palette atlas (not original packed texture). Shared prior L12 tables and benches. Original source notices preserved in three-source-v1. Armillary is actual authored geometry, not an interactive clue or a functioning telescope.
- 56 components, 56 actual deck support polygons, 48 real stair treads, 2 room candidates and entrance/stair portals. Near shell 129,693 triangles / 12,762,420 bytes, cleaned distant shell 26,670 triangles / 3,496,596 bytes (79.4% fewer tris). Distant LOD visual only; no switch to approximate collision. No runtime cache/FPS claim.

## Reproduce and verify
```
python tools/asset-pipeline/import-source/sky-space-magic-school.py --academy-full
python tools/asset-pipeline/import-source/sky-space-vki.py --library
python tools/asset-pipeline/import-source/sky-space-academy.py
python tools/asset-pipeline/import-source/sky-space-residential-island.py
python tests/world-v4/sky/verify-academy.py --record
python tests/world-v4/sky/verify-residential-island.py
python tests/world-v4/sky/verify-functional-islands.py
node --import tsx tests/world-v4/sky/verify-manifest.mjs assets-source/world-v4/sky/residential-island-v1/*.chunk.json assets-source/world-v4/sky/functional-islands-v1/*.chunk.json
```
7 route chains with actual geometry, 2691 support rays / 8010 clearance rays, 42 nearby mesh instances, 12 closed-leaf ray blockers. Opened leaves are actually transformed (not removed for the test). 14/14 chunk schema checks; prior residential 625 probes and functional annex 5886 support/8613 clearance probes still pass. Total new annex 536 instances across 14 chunks; original eight dwellings retained. This is offline geometric evidence, not a full continuous controller, material/lighting, door motion, GPU, mobile or multiplayer acceptance.

Remaining: native procedural material bake and visual art review, authorized host mapping of exact support triangles and rails, actual input/door authority/room transitions, and original main island legal connection. Do not treat the inaccessible top roof as walkable. No change to old canonical star gate.
