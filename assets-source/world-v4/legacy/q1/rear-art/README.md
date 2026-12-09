# Q1 rear massif art (four sectors, near + far scopes)

Candidate-only visual decoration over the existing canonical rear massif. No
terrain, S, collider, road, authority or entry is created or changed.

## Layers

- `prototypes.json` + 39 GLBs: 10 original single prototypes plus three authored
  grove-cluster prototypes (`pine-cluster`, `flagpine-cluster`,
  `shrub-cluster`) merged offline from the exact original geometry. Shared
  vertex-colour material, three LODs each, meshoptimizer colour-weighted
  simplification.
- `placements.json`: one deterministic plan over the full 2200x1800 m domain,
  derived from the certified `original-rear-ground-r1` S triangles:
  - `base` 12 m mixed belt (rock, scree, gully, snow-ridge, gravel, snow,
    scattered trees/shrubs); large rock/relief pieces half-buried on the
    surveyed slope plane;
  - `forest` 8 m closed forest inside the shared `rear-art-forest-field.ts`
    grove mask (near/middle detail, exact trunk contact);
  - `2b` 20 m mid-band rock apron (bigger authored scree/rock/ridge pieces);
  - `cluster` 11 m merged-grove canopy for the far scope only.
  Every placement passes corridor protection (trail, hiking waypoints, cable
  sweep, tread cells, gate/plaza, summit facilities), 5 live obstacle probes
  and a 9-sample ground-contact test. No collider is inferred from a GLB AABB.
- `south|west|east|central.registry.json` + `.envelope.json`: near scope.
  `*.far.registry.json` + `*.far.envelope.json`: far scope. Exactly one scope
  per 64 m cluster at a time; base decorations intentionally appear in both so
  a swap never punches a silhouette hole.
- `views/index.json` + PNGs: detached real Three render of the four-sector host
  with the actual placements (day/night, four directions, peaks, valley,
  forest ground, foot and scarp). Review only, not D Host acceptance.

## Terrain palette

`rear-art-terrain-style.ts` recolours the exact original top tiles and the
RGBA `main-summit-paint` overlay in place (position, normal, index, alpha and S
untouched), and omits only the exact outer domain perimeter wall. The palette
reuses the accepted front-ridge family (moss, sandstone, rust, shale, gravel,
frost, snow) remapped to 150-800 m and shares the grove field with the
placement planner. No second height field is introduced.

## Regenerate

```powershell
node --import tsx tools/asset-pipeline/export-legacy/q1/rear-art-export.mjs --write
node --import tsx tools/asset-pipeline/export-legacy/q1/generate-rear-art-placement.mjs --write
node tools/asset-pipeline/export-legacy/q1/rear-art-selection.mjs --write
node --import tsx tools/asset-pipeline/export-legacy/q1/rear-art-preview.mjs
node --test tests/world-v4/q1/q1-rear-art-placement.test.mjs tests/world-v4/q1/q1-rear-art-selection.test.mjs tests/world-v4/q1/rear-art-terrain-style.test.mjs
```

Without `--write`, the generators verify that the committed bytes match the
current sources. C still owns the real streaming/budget intake; D owns the
original Host, all-route play and hardware certification.
