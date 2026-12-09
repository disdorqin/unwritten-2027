# R3 east legacy-to-main sky link candidate
Additive bridge at E43,N-5,H750, 52.08m horizontal extent, 3.2m width, 12 x .18m steps up/down; 2.16m deck top, 1.84m underside, raised over both original rim guards. Old paved ring at E24,N0 → E40,N0 → E40,N-5 → E42,N-5 physically surveyed with unchanged legacy full model. East exit E95.08,N-5 to new ring E101,N-5. Main terrain and old core unchanged. Do not modify original south landing lane or the unique star gate. Select together with main-island-r2 and selected annex variants. Add only after host supports combined old/new independent support; old step() itself does not accept a new bridge. Old flight collision/landing envelope and art review remain required. No runtime or permission changes.
Reproduce:
- python tools/asset-pipeline/import-source/sky-space-core-link-r3.py
- node --import tsx tests/world-v4/sky/verify-core-link-r3.mjs
- python tests/world-v4/sky/verify-core-link-r3.py
- node --import tsx tests/world-v4/sky/verify-manifest.mjs assets-source/world-v4/sky/core-link-r3/*.chunk.json
PASS old source model route + 456 raised clearance probes, both exported LODs 1533 floor/head pairs each, 180 new main exit probes, original old rail remains blocker at floor level. This is an additive physical interface, not live continuous controller evidence.
