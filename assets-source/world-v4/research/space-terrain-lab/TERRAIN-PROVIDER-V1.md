# C17 terrain consumer contract v1

Candidate only. The host (AB) owns V/S staging, frame commit, body collision,
occupancy, water, transfer, activities and authorization. Neither this adapter nor
the worker admits a player; mountAllowed=false. Existing six alien domains and
POI remain unchanged. No alternative generator.

- Generator/transfer: browser-worker.ts, browser-worker-core.ts; pin actual mesh
  bytes, generation, family and source digest. R7 real Chrome receipt covers
  CPU/WASM, transfer, LOD transactions and bounded cache, not GPU.
- Single selection: terrain-selection.ts createTerrainSelection(domainId,family).
  Verify actual native/site resources; installNativeBatch, replaceParent and
  restoreParent publish one V/S owner. Stage/activate/deactivateSite enforce
  border leases, exact chart/transition V/S and occupancy. Host must supply
  actual readiness evidence, never manufacture identity from a request.
- Consumer: terrain-provider.ts createTerrainProvider(existingSelection).
  Bind each verified SiteResource reference with its actual Float32 source
  grid and c17-ring-route-lock.json bytes. query([bodyFixedX,Y,Z]) is synchronous,
  normalizes the direction, locates L22 and resolves the actual resident owner
  at its own level; no worker RPC or generation. Returns height above nominal
  radius (m), unit normal, bodyFixed (m), triangle index, kind, mesh identity,
  generation and selectionRevision, or undefined. For chart hits the mesh
  identity names the selected site composition; actual chart triangle is
  indexed on the locked 257x257 grid, not on the annulus index array.
- sampleWalk(site,direction) and probeSegment(site,from,to) are terrain-only
  gates for the D-certified corridor; absent means reject, not extrapolate.
  They do not certify body clearance or grant movement permission.
- Release stale bindings with releaseSite; dispose consumer when host ends.
  This does not dispose the shared selection or worker; host releases its
  own scene leases and sends worker release. Treat verified typed arrays as
  immutable, never transfer/detach the selected backing buffers.

Regression: browser-worker-selection.test.ts under independent lab tsconfig,
3 passed / 1 explicit Chrome opt-in skipped (R7 separately verified actual
Chrome). Actual Worker bundle and X01 chart/transition -> native rollback,
L13 native owner, unbound/pending/missing/invalid/retired queries denied,
old scope denied; six corridor hashes unchanged. See c17-provider-v1-receipt.txt.
