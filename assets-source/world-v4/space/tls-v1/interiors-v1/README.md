# D-P04 TLS interior assembly candidates

Offline assets derived from the pinned MIT TLS source recorded in ../index.json and ../NOTICE.md. No engine, A/B files, old domains, hull attachment, flight or game-state changes.

## Actual construction

- Source ship: four corridor modules, six habitat modules, two source bulkheads, original cockpit body/glazing and cabin props. Eleven point eight five metres of interior route, from within the aft compartment to the side of the actual pilot seat. The original aft frame contains a 0.415 m sill: the failed attempt to cross it is deliberately not certified as boarding. Source exterior and interior datums are still independent.
- Research, industrial and habitat: three distinct local facility layouts reusing eight real habitat bays each and source props. Four newly authored reusable GLBs (entry frame, separate leaf, guarded 2.9 m landing, rear endcap). The closed leaf is physically present; the open test uses the actual leaf rotated outward 90 degrees, not hidden geometry. No pressure sealing, exterior terrain placement, dynamic hinge motion, access authority or planet registration is claimed.
- Independent low-structural support triangle sidecars preserve source low threshold facets. They are ray-candidate geometry, not a declaration that every face is walkable. All serialized support samples match the full original meshes within 0.001 mm. Actual source mesh remains the collision geometry reference for obstacles.

## Verification

Run from repository root:
- python tools/asset-pipeline/import-source/sky-space-tls-interiors.py
- python tests/world-v4/space/verify-tls-interiors.py
- python tests/world-v4/space/verify-tls.py

The generation test samples a 0.28 m radius, 1.8 m height footprint at <=0.08 m intervals (13 vertical probes plus sampled horizontal sweep rails). All four route candidates pass, with 7293 floor, 7293 clearance, 5013 sweep, 7293 serialized support and 45 closed-leaf probes. This is sampled geometric evidence, not continuous collision-controller proof. Keep the runtime acceptance gate closed until canonical slope/capsule policy, dynamic door/interlock, actual hull docking, legal navigation, terrain placement and hardware visual/performance checks pass on the authorized integration branch.
