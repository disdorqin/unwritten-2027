# DR2-1 Sky main island and starport — offline body construction

Candidate main bounds E=-530..120 N=-250..250 at H750 (650x500m). Actual top area 296,977m² excluding the 86m protected old-core cylinder; actual tapered underside, rim barriers, near/far terrain tiles, independent top support. Starport candidate E=-730..-580 N=-112..40 (21,900m²), guarded bridge, 82x12m runway, maintenance shelter and two complete same-source service buildings. No old gate, original tree, seven houses, observatory, old landing route or permissions changed. Existing old core is not certified connected: do not install a bridge through the original flight approach by guessing.

Selection: mount main-island-r2 with **residential-island-main-link-v2 instead of residential-island-v1**, and existing functional-islands-v1. The variant opens the residential west rail at E128,N32 only with the new 8m bridge; old annex east/north ports unchanged. Never mount both residential versions. Existing full academy stays in the residential annex. New city uses all 8 complete donor two-level house assemblies, two additional service buildings, four open pavilions, original tree source instances and a 20-step observation terrace (not another orbital entrance). Original source donor interior, doors and stairs retained, not new independent interior proof. Actual main ring 1,822m; main→residential street 123m; main→port strip 268m. Surface/bridge proof only, not real player movement or flight. The preview is source-derived plan, not rendered gameplay.

97 main chunks, 556 instances; 99 new prototypes include separate terrain and two pavilion/terrace designs. Exact source-derived support sidecars and per-cell near/far bytes, dependencies and residency candidates; no measured streaming/FPS or gameplay. Materials first pass, no final baked lighting. Main and starport edge/rock color and detail subject to later art review. New observation terrace stair support separately verified, rail motion not relevant. Old core/actual original docking interface, full starport flight/hangar operation, state binding and final appearance remain unbound.

Run from root:
- python tools/asset-pipeline/import-source/sky-space-residential-island.py --main-link
- python tools/asset-pipeline/import-source/sky-space-main-r2.py
- python tests/world-v4/sky/verify-main-r2.py
- node --import tsx tests/world-v4/sky/verify-manifest.mjs assets-source/world-v4/sky/main-island-r2/*.chunk.json assets-source/world-v4/sky/residential-island-main-link-v2/*.chunk.json

Read-back checks: 103 actual terrain/bridge meshes, 14,625 floor and head probes, 63 terrace support probes; all pass. A frozen schema accepts 101/101 chunk manifests. No full continuous controller claim. Source attribution: inherited Town/IRCSS MIT, L12 CC0 and legacy EZ-tree MIT notices in original referenced packages; new terrain and shared pavilions are project authored.
