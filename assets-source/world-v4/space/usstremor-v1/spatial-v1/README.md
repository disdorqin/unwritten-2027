# USS Tremor — offline spatial and machine-deck package (D-P03)

Source: pinned author USS Tremor BSP and converted CC BY 4.0 assets, see ../index.json and the existing attribution record. Source coordinates only; no canonical Weiyang placement, server routing, live entry, permissions or engine changes.

- V: original BSP visibility, 1817 clusters / 4314 leaves / 4279 nodes; 9970 converted static source faces map to 40 cells. Packed 9085-byte source-cluster-to-visual-cell bitset, independently reconstructed from the original BSP. Advisory visibility only; include shared and dynamic dependencies.
- S: 6170 original static convex brushes indexed into 95 cells. Exact plane queries, never visual AABB as support. 18 separately modelled doors retain translated solid brushes, including invisible source blockers. Cargo lift records geometry and four source waypoints only; not certified for passengers.
- P: actual GLB geometry/download sizes, lightmap IDs, source bounds and neighbor/support-cell prewarm candidates in index.json. No measured runtime cache budget or FPS.
- N: unbound until A/B and integration authority accept canonical placement.

## Machine deck

The raw source clip top at -12.21875m is about 0.370–0.375m below the actual metal floor. Do not treat routes.json as proof of visible-floor support. visible-floor-report.json retains the negative raw probe (428/428 missing or offset when probed from clip +25cm).

machine-deck-support.json extracts 995 vertices and 1668 actual upward-facing metal floor triangles from hashed source GLBs. The candidate rule requires both the source clip footprint and actual triangle support; original brush obstacles remain. No new flat platform, artificial route or deletion of clip geometry.

machine-deck-routes.json records three corrected paths: machine-entry to machine-west (18m), machine-west to machine-east (18.75m), machine-west to machine-north (27m). Total 63.75m (sum of branches, not a closed loop); 428 center samples, 1284 lateral/center support probes, 3825 physical mesh clearance rays, zero failures. Conservative source-brush capsule margin 0.28m radius / 1.8m height, doors at candidate open pose; no live character-controller or door motion acceptance.

Airlock to plant corridor and plant corridor to hangar remain unverified after search. No claim of complete station walkability, old five-cabin replacement, real passenger lift, integration, hardware performance or gameplay.

## Reproduce

From repo root, with the pinned author DPK in the existing .evidence/v4-sources cache and project Python geometry dependencies available:

```
python tools/asset-pipeline/import-source/sky-space-tremor-spatial.py
python tools/asset-pipeline/import-source/sky-space-tremor-deck.py
python tests/world-v4/space/verify-tremor.py
python tests/world-v4/space/verify-tremor-spatial.py
```

The independent verifier preserves the expected negative raw probe and separately compares all corrected foot samples against both the extracted support triangles and actual visible GLBs. Revalidate with the canonical runtime and authoritative door/lift behavior before accepting placement.
