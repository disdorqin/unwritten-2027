# USS Tremor — offline spatial and machine-deck package (D-P03)

Source: pinned author USS Tremor BSP and converted CC BY 4.0 assets, see ../index.json and the existing attribution record. Source coordinates only; no canonical Weiyang placement, server routing, live entry, permissions or engine changes.

- V: original BSP visibility, 1817 clusters / 4314 leaves / 4279 nodes; 9970 converted static source faces map to 40 cells. Packed 9085-byte source-cluster-to-visual-cell bitset, independently reconstructed from the original BSP. Advisory visibility only; include shared and dynamic dependencies.
- S: 6170 original static convex brushes indexed into 95 cells. Exact plane queries, never visual AABB as support. 18 separately modelled doors retain translated solid brushes, including invisible source blockers. Cargo lift retains its actual four source waypoints. Offline swept passenger geometry and actual hinged docking plate assets are verified below; no runtime passenger acceptance.
- P: actual GLB geometry/download sizes, lightmap IDs, source bounds and neighbor/support-cell prewarm candidates in index.json. No measured runtime cache budget or FPS.
- N: unbound until A/B and integration authority accept canonical placement.

## Machine deck

The raw source clip top at -12.21875m is about 0.370–0.375m below the actual metal floor. Do not treat routes.json as proof of visible-floor support. visible-floor-report.json retains the negative raw probe (428/428 missing or offset when probed from clip +25cm).

machine-deck-support.json extracts 995 vertices and 1668 actual upward-facing metal floor triangles from hashed source GLBs. The candidate rule requires both the source clip footprint and actual triangle support; original brush obstacles remain. No new flat platform, artificial route or deletion of clip geometry.

machine-deck-routes.json records three corrected paths: machine-entry to machine-west (18m), machine-west to machine-east (18.75m), machine-west to machine-north (27m). Total 63.75m (sum of branches, not a closed loop); 428 center samples, 1284 lateral/center support probes, 3825 physical mesh clearance rays, zero failures. Conservative source-brush capsule margin 0.28m radius / 1.8m height, doors at candidate open pose; no live character-controller or door motion acceptance.

## Upper-deck connections

The original brush-only search and unmodified visible-floor multilevel search both failed. New actual-source analysis covers 299,557 triangles, 62,805 upward floor candidates and 111,763 brush-clear lattice nodes. Three large disconnected components contain the airlock, plant corridor and lower hangar. The source group-00 lower door leaves a +0.125m sill and -0.25m recess even in its translated open pose. The plant-bed perimeter has a +0.375m curb. Preserve these original solids.

The separately exported airlock-sill.glb overlaps the two original floors at H=0.155m. Its proposed hinge is E=-10.15,N=-10,H=.155, axis north, stowed rotation maps +E to +H. Requires fully-open group-00 stop before deployment and stow-before-motion, no support while stowed. Stowed bounding envelope clears every original group-00 door's complete movement envelope by >=0.5275m; hinge actuation and occupant checks remain unbound. The separate 1.4m-wide plant-entry-ramp.glb and landing at E=39.3..40.7, N=-30.75..-27.95 follow the original north-side terrain, without deleting original walls or collision. Exact support triangles retained independently.

With these three real GLBs, the 18.71456m airlock-central route and 95.30260m airlock-plant route are verified. Search lattice is not acceptance: 135 rejected edges were removed before finding the final route. Independent read-back of hashed original and adapted GLBs confirms both directions, 14,010 floor/head pairs, 25,182 sweep rays, all clear. 27 extra GLB top probes match support sidecars. Both unmodified negative evidence (upper-route-search.json) and adapted evidence (upper-route-adapted.json) are preserved. Lower hangar connectivity remains unverified; there is no complete station acceptance, old five-cabin replacement, runtime passenger lift, integration, hardware performance or gameplay claim.

## Original cargo lift and adapted docking plates

The original model-05 platform top is local +0.75m. Original four linked waypoints (lift6→7→8→9→6) form a 60.810155m loop: vertical descent and sloping cargo transit, not a new straight elevator. Original source speed 4.0625m/s. 121 local platform-top rays, 409 source poses at ≤0.15m intervals and 25 rider offsets within ±2m all pass conservative solid brush and actual mesh swept-ray tests. This is offline clearance, not executed game motion.

Raw boarding fails all 40 dock probes: bevel/gap between moving platform and fixed deck. Two physical, separately exported 1.30m long hinged metal plates now overlap the actual fixed floor and car top (6cm thick; upper width 2.8m, lower width 2.1m offset -0.5m). Lower +1m lateral path is intentionally not used because the source button blocker 6594 remains solid. Do not delete that obstacle. Actual closed-up plates stay at least 0.624m / 0.640m separated from the whole moving-car bounding envelope throughout the source path. The actuation itself is not yet tested; require car stationary, exact matching stop, occupancy-safe motion, both plates stowed before travel, and authoritative shaft barriers when no car is present.

Five 6m boarding lanes (three upper / two lower) pass 1815 visible support probes, 5400 real mesh clearance rays and source-brush clearance; maximum adjacent step 2.5cm. Plate GLB and independent support triangles verified at 162 additional points. The negative raw dock evidence and positive adapted evidence both remain in cargo-lift-probes.json, including actual hinge and mesh hashes. Canonical cargo lift runtime, actual boarding input and passenger lease, reconnect and failure return remain A/B integration gates. No transport or original permissions have changed.

## Reproduce

From repo root, with the pinned author DPK in the existing .evidence/v4-sources cache and project Python geometry dependencies available:

```
python tools/asset-pipeline/import-source/sky-space-tremor-spatial.py
python tools/asset-pipeline/import-source/sky-space-tremor-deck.py
python tests/world-v4/space/verify-tremor.py
python tests/world-v4/space/verify-tremor-spatial.py
python tools/asset-pipeline/import-source/sky-space-tremor-lift.py
python tests/world-v4/space/verify-tremor-lift.py
python tools/asset-pipeline/import-source/sky-space-tremor-upper-route.py
python tools/asset-pipeline/import-source/sky-space-tremor-upper-route.py --adapt
python tests/world-v4/space/verify-tremor-upper-route.py
```

The independent verifier preserves the expected negative raw probe and separately compares all corrected foot samples against both the extracted support triangles and actual visible GLBs. Revalidate with the canonical runtime and authoritative door/lift behavior before accepting placement.
