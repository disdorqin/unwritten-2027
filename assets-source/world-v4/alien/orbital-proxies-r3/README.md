# R3 landing-area parent coverage and three orbital view proxies
Six actual full-extent 512x512m visual parents, each 2944 triangles and all 1024 original perimeter samples retained. Each references 64 near terrain cells and the exact original height-grid SHA. Parent is visual-only, never physics, never hide until child coverage ready. Three authored unit-radius orbital silhouettes with two closed mesh LODs, derived colors and local height statistics, not a global geographic reconstruction. Shared render data for eventual orbit/window scene, no cameras/runtime.
Six uint8 masks preserve actual landing/return, normal routes, placed feature bounds and POI activity footprints (29277 height samples total). Exact mask and protected height fingerprints; original six registered domains unchanged. Near heightfield remains sole support.
PASS: six real mesh parents, exact source heights, signed triangle area 512x512, all borders, three closed orbital sphere models both LODs, seven frozen schema chunks. Project-authored. Upstream Apache candidate generator benchmark remains deferred; current deterministic D-authored terrain is explicit provisional choice.
Reproduce:
- python tools/asset-pipeline/import-source/sky-space-planet-proxies-r3.py
- python tests/world-v4/space/verify-planet-proxies-r3.py
- node --import tsx tests/world-v4/sky/verify-manifest.mjs assets-source/world-v4/alien/x0*-parent-r3/*.chunk.json assets-source/world-v4/alien/orbital-proxies-r3/*.chunk.json
