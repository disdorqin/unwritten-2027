# Q1 crater-region first piece (candidate)

Complete candidate resource closure of the original meteor-crater complex,
captured from the original builders in Node. No terrain, collider, authority,
portal or player entry is created or granted.

## What is inside

- `q1-crater-package.json` — the package manifest: frame/anchor, lip, entry,
  return trail, sealed well, six original crater actions, dynamic light and
  workstation sources, railway surveys, interior classification, legacy GLB
  pins and the full per-chunk table.
- `public/models/world-v4/legacy/q1/crater/q1-crater.<cx>.<cy>.lod{0,1,2}.glb`
  — the complete real V, baked into **crater-anchor-local ENH**, tiled by 64 m
  cells, texture colours baked per vertex, three LODs (473,066 triangles at
  LOD0; 50 occupied cells), including the complete crater-edge railway built by
  `buildCraterRailExtension` (19 meshes / 57,582 triangles) and its stations.
- `…/q1-crater.<cx>.<cy>.collision.json` — the **exact canonical walk-mesh
  triangles** (77,110) in the same local ENH frame, plus the builder's explicit
  1,648 floors and 1,372 collider boxes. No collision is inferred from a GLB
  AABB. Exported S matches the host `heightAt` authority to 0.4 mm over 1,500
  real samples.
- `…/q1-crater.registry.json` + `…/q1-crater.envelope.json` — C-shaped
  indexed scope. Every chunk instance carries the explicit anchor-local root
  transform:
  `position [E,N,H] = [-120, 185, 10.7773]`,
  `rotation [0,0,-0.630028,0.776572]` (rotation about H by `-yaw`,
  `yaw = 1.363179`). Applying that transform once places the package exactly
  where `mountWestCraterRoad` places the original.
- `views/` — detached render of the packaged GLBs themselves (rim, trail,
  workshop, kengkou rail, aerial, night). Review only.

## Sources and ownership

Original modules: `meteor-crater.ts`, `meteor-crater-surface.ts`,
`town-za22-crater-road.ts`, `town-r30-crater-perf.ts`,
`town-crater-rail-extension.ts`, `town-b-r30-crater-workstations.ts`,
`town-crater-colliders.ts`. All project-original MIT.

The historical `uw.crater.meteor-crater.floor-worklight.01` GLB and its
18-envelope collision sidecar are pinned and reused. The historical
`uw.crater.meteor-crater.interior-dressing.01` GLB is a **superseded fixture**:
current R30 natural relief mounts no concentric interior arrays (real geology,
S5 outcrops and the shaft installation replace them), so it must not be mounted
over this package. Its old registry review is not changed.

Railway: the original `verticalSurvey` currently reports 46 grade violations
(worst 0.40 vs limit 0.12) and `serviceGeometryReady=false`; the package carries
a grouped `defectSummary` and `junctionAudit` as-is (the honest source state),
not hidden or repaired. C must compile the real support/obstacle provider and a
legal profile; D must certify player transport.

## Regenerate / verify

```powershell
node --import tsx tools/asset-pipeline/export-legacy/q1/q1-crater-capture.mjs --write
node --import tsx tools/asset-pipeline/export-legacy/q1/q1-crater-preview.mjs
node --test tests/world-v4/q1/q1-crater-package.test.mjs
```

Without `--write`, the capture verifies that every committed byte matches the
current sources. C/D retain the only loader lifecycle, streaming budget and
authority.
