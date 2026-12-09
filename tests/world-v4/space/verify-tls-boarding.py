"""Independent artifact checks of refitted source aft hatch and boarding route."""
from pathlib import Path
import json,hashlib,math
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/tls-v1'
P=SRC/'boarding-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
refit=read(P/'refit.json');a=read(P/'assembly.json');d=read(P/'route-report.json');s=read(P/'support-triangles.json')
source=next(x for x in read(SRC/'index.json')['records'] if x['id']=='cabin_props')
assert source['sha256']==refit['sourceSha256']==sha(ROOT/'public'/source['uri'].lstrip('/'))
assert refit['originalTriangles']==refit['retainedOriginalTriangles']==43486
assert len(refit['adaptations'])==7
assert a['packs']==d['packs'] and len(a['packs'])==1
assets={r['id']:r for r in a['assets']}
for r in assets.values():
    p=ROOT/'public'/r['uri'].lstrip('/')
    assert sha(p)==r['sha256'] and p.stat().st_size==r['bytes']
pack=a['packs'][0];report=pack['report']
assert pack['id']=='ship-boarding' and report['pass'] and report['returnRoute']['pass']
assert report['routeEN']==report['returnRoute']['routeEN'][::-1]
for r in [report,report['returnRoute']]:
    assert r['missingFloor']==r['blockedClearance']==r['blockedSweep']==0
    assert r['floorProbes']==r['clearanceProbes']==2535 and r['sweepRays']==1746
    assert abs(r['lengthMetres']-15.33)<1e-6 and r['maxStepRise']<.07 and r['maxFootprintRelief']<.09
assert report['serializedSupportProbes']==2535 and report['serializedSupportMaxError']<=.002
assert report['closedLeafBlocked']==report['closedLeafRays']==15
assert all(x['assetId']!='cabin_props' for x in pack['instances'])
assert pack['openLeafPose']['positionENH']==pack['hingeENH']==refit['hingeENH']
assert pack['openLeafPose']['yawRadians']==-math.pi/2
for k,x in s.items():
    assert x['sourceSha256']==assets[k]['sha256']
    v=np.asarray(x['verticesENH']);f=np.asarray(x['triangles'])
    assert np.isfinite(v).all() and f.min()>=0 and f.max()<len(v)
# Original source stencil is present on the actual moving solid leaf.
def scene(id):
    return trimesh.load(ROOT/'public'/assets[id]['uri'].lstrip('/'),force='scene',process=False,skip_materials=True)
body=scene('cabin-props-refit');leaf=scene('aft-pressure-leaf')
assert not any(n.startswith('aft_stencil') for n in body.graph.nodes_geometry)
assert any(n.startswith('aft_stencil') for n in leaf.graph.nodes_geometry)
assert sum(len(m.faces) for m in body.geometry.values())+sum(len(m.faces) for m in leaf.geometry.values())==43486+48
print('PASS actual TLS refitted hatch; original source triangles retained, 30.66m two-way geometry, 5070 floor + 5070 clearance + 3492 sweep, 15 closed-door rays. Hull attachment remains blocked.')
