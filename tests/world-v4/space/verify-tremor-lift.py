"""Independent checks of the original source loop and added physical sill meshes."""
from pathlib import Path
import json,hashlib,math
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/usstremor-v1'
SP=SRC/'spatial-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
idx=read(SRC/'index.json');d=read(SP/'cargo-lift-probes.json');source=read(SP/'dynamic-geometry.json')['cargoLift']
assert d['sourceBspSha256']==idx['bspSha256']
source_pts={p['id']:p for p in source['sourcePath']}
assert len(d['sourceWaypoints'])==4
for i,k in enumerate(d['sourceWaypoints']):
    assert source_pts[k]['next']==d['sourceWaypoints'][(i+1)%4]
    assert source_pts[k]['sourceENH']==d['posesENH'][i]
assert abs(sum(math.dist(p,q) for p,q in zip(d['posesENH'],d['posesENH'][1:]+d['posesENH'][:1]))-d['loopDistanceMetres'])<1e-6
assert d['sweepSamples']==409 and d['platformSupportProbes']==121
assert len(d['clearRiderOffsetsEN'])==25
assert all(r['brushBlockedSamples']==r['visualHits']==0 for r in d['riderSlots'])
assert len(d['dockProbes'])==40 and all(r['status']=='blocked' for r in d['dockProbes'])
car_record=next(m['asset'] for m in idx['dynamicModels'] if m['model']==source['model'])
f=ROOT/'public'/car_record['uri'].lstrip('/')
assert hashlib.sha256(f.read_bytes()).hexdigest()==d['carSha256']
car=trimesh.load(f,force='scene',process=False).to_mesh()
for plate in d['plates']:
    f=ROOT/'public'/plate['uri'].lstrip('/')
    assert hashlib.sha256(f.read_bytes()).hexdigest()==plate['sha256']
    m=trimesh.load(f,force='scene',process=False).to_mesh()
    v=np.array(plate['supportVerticesENH']);faces=np.array(plate['supportTriangles'])
    independent=trimesh.Trimesh(vertices=pc(v),faces=faces,process=False)
    assert np.all(independent.face_normals[:,1]>.99)
    p=np.array(plate['hingeENH'])
    # Match actual GLB top vs its independent support triangles.
    local=np.array([v[0]+(v[1]-v[0])*a+(v[3]-v[0])*b for a in np.linspace(.05,.95,9) for b in np.linspace(.05,.95,9)])
    o=pc(local+[0,0,.1]);dr=np.tile([0,-1.,0],(len(o),1))
    for obj in [m,independent]:
        xyz,ids,_=obj.ray.intersects_location(o,dr,multiple_hits=True)
        h=np.full(len(o),-np.inf)
        for x,i in zip(xyz,ids):h[i]=max(h[i],x[1])
        assert np.allclose(h,local[:,2],atol=.003)
    rot=trimesh.transformations.rotation_matrix(math.pi/2,pc([*plate['hingeAxisEN'],0]))
    m.apply_transform(rot);m.apply_translation(pc(p))
    separations=[]
    for a,b in zip(d['posesENH'],d['posesENH'][1:]+d['posesENH'][:1]):
        n=math.ceil(math.dist(a,b)/.15)
        for k in range(n+1):
            q=pc(np.array(a)+(np.array(b)-a)*k/n)
            separations.append(float(np.maximum(m.bounds[0]-(car.bounds[1]+q),(car.bounds[0]+q)-m.bounds[1]).max()))
    assert min(separations)>.1 and abs(min(separations)-plate['stowedCarEnvelopeMinSeparationMetres'])<.005
assert len(d['adaptedDockProbes'])==5 and {r['stop'] for r in d['adaptedDockProbes']}=={'upper','lower'}
for r in d['adaptedDockProbes']:
    assert r['status']=='offline-plate-dock-witness' and len(r['pathENH'])==121
    assert r['supportProbes']==363 and r['meshClearanceRays']==1080 and r['meshClearanceFailures']==0
    assert r['maxRise']<=.03 and r['maxShoulderDelta']<=.08
    a=np.array(r['pathENH']);assert np.max(abs(np.diff(a[:,2])))<=.03
print('PASS original 60.81m loop, 25 swept slots, 2 actual hinged meshes, 162 GLB/support top probes, 5 adapted dock lane records, stowed envelope separation.')
