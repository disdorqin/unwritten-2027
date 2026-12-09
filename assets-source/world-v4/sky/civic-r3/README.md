# R3 civic body completion
Actual D-authored crystal garden 44x36m with planted crystal beds, seating and basins, 26x24m repair hangar with roof, real work bays and open entrance, cloud watchtower with 20 treads / 3.6m raised deck, 7.4x6.6m academy entrance courtyard. No second mother tree, original observatory or star gate; original core unchanged. Use with main-island-r2, residential-island-main-link-v2, functional-islands-v1 and core-link-r3. Terrain owns outdoor support; tower has independent top/step support; authoring obstacles and real meshes retained. Reuse both LODs and shared original terrain. Plan preview is schematic, not a first-person screenshot. Source: project-authored; earlier donor licenses unchanged.
Actual combined source/new near and far geometry, four routes: 8133 support/head pairs and 24363 sweep rays per LOD, all pass. Five frozen-schema chunks pass. No runtime movement, actual flight or permission verification. Final lighting, ornament and canonical state bindings are R4/R5/R6 tasks.
Reproduce:
- python tools/asset-pipeline/import-source/sky-space-civic-r3.py
- python tests/world-v4/sky/verify-civic-r3.py
- node --import tsx tests/world-v4/sky/verify-manifest.mjs assets-source/world-v4/sky/civic-r3/*.chunk.json
