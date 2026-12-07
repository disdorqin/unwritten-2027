"""Read-only D fixture decoder for C provider tests; stdout, no source copy."""
from pathlib import Path
import hashlib, json, sys
import numpy as np
import trimesh

root = Path(sys.argv[1]).resolve()
packet = root / 'assets-source/world-v4/review-d6-pre/r6-provider-obstacle.json'
rows = json.loads(packet.read_text(encoding='utf-8'))['assets']
result = []
for row in rows:
    src = root / row['source']
    assert hashlib.sha256(src.read_bytes()).hexdigest() == row['sourceSha256']
    g = row['geometry']
    p = root / ('public' + g['uri'])
    assert hashlib.sha256(p.read_bytes()).hexdigest() == g['sha256']
    scene = trimesh.load(p, force='scene', process=False, skip_materials=True)
    mesh = scene.to_mesh()
    v = np.asarray(mesh.vertices)[:, [0, 2, 1]] * [1, -1, 1]
    f = np.asarray(mesh.faces)
    assert v.shape == (g['vertices'], 3) and f.shape == (g['triangles'], 3)
    assert np.isfinite(v).all() and f.min() >= 0 and f.max() < len(v)
    assert hashlib.sha256(np.asarray(v,dtype='<f8').tobytes()+np.asarray(f,dtype='<i8').tobytes()).hexdigest() == g['decodedGeometrySha256']
    source = json.loads(src.read_text(encoding='utf-8'))
    if row['kind'] == 'exact-source-wall-triangles':
        assert source['sourceDoorQuadRemoved'] and source['twoSided'] and not source['walkable']
        v, f = np.asarray(source['verticesENH']), np.asarray(source['triangles'])
        assert len(v) == row['obstacleInput']['vertices'] and len(f) == row['obstacleInput']['triangles']
    result.append({'assetId':row['assetId'], 'vertices':v.tolist(), 'triangles':f.tolist()})
print(json.dumps(result, separators=(',', ':'), allow_nan=False))
