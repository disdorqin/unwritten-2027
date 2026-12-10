"""Read-only D fixture decoder for C provider tests; stdout, no source copy."""
from pathlib import Path
import hashlib, json, sys
import numpy as np
import trimesh

root = Path(sys.argv[1]).resolve()
category = sys.argv[2] if len(sys.argv) > 2 else 'obstacle'
assert category in ('obstacle', 'exact', 'dynamic')
packets = ['dynamic-0-20', 'dynamic-20-40', 'dynamic-40-52'] if category == 'dynamic' else [category]
rows = [row for name in packets for row in json.loads((root / f'assets-source/world-v4/review-d6-pre/r6-provider-{name}.json').read_text(encoding='utf-8'))['assets']]
result = []
for row in rows:
    src = root / row['source']
    # Frozen source receipts recorded CRLF JSON; GLB bytes below remain exact.
    source_bytes = src.read_bytes().replace(b'\r\n', b'\n').replace(b'\n', b'\r\n')
    assert hashlib.sha256(source_bytes).hexdigest() == row['sourceSha256']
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
    out = {'assetId':row['assetId'], 'vertices':v.tolist(), 'triangles':f.tolist()}
    if category == 'exact':
        from scipy.spatial import cKDTree
        subset = source.get('lowSupport') or source.get('supportTriangles') or source
        sv = np.asarray(subset['verticesENH']); sf = np.asarray(subset['triangles'])
        assert np.isfinite(sv).all() and sf.min() >= 0 and sf.max() < len(sv)
        assert len(sv) == row['supportInput']['vertices'] and len(sf) == row['supportInput']['triangles']
        if 'sourceSha256' in subset: assert subset['sourceSha256'] == g['sha256']
        out['supportVertexMaxErrorM'] = float(cKDTree(v).query(sv)[0].max())
    result.append(out)
print(json.dumps(result, separators=(',', ':'), allow_nan=False))
