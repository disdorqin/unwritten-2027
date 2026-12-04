"""Verify actual 64m terrain exports and transformed open-door approaches."""
from pathlib import Path
import json, math
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/sky/residential-island-v1'
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def pc(p):return np.array([p[0],p[2],-p[1]],float)
idx=read(SRC/'index.json')
terrain=[];static=[];ids=set()
for f in idx['chunks']:
    c=read(SRC/f);aa={a['assetId']:a for a in c['assets']}
    for i in c['instances']:
        assert i['instanceId'] not in ids;ids.add(i['instanceId'])
        a=aa[i['assetId']]
        assert (ROOT/a['collision']['uri']).is_file()
        # Test all structural house bodies and terrain. Door leaves are
        # deliberately excluded (open passage); furniture was tested in P01.
        if not (i['instanceId'].startswith('annex-terrain-') or i['instanceId'] in ['annex-'+h['id'] for h in idx['houses']]):continue
        p=ROOT/'public'/a['visual']['lods'][0]['uri'].lstrip('/')
        m=trimesh.load(p,force='scene',process=False).to_mesh()
        t=i['transform'];q=t['rotation']
        M=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
        M[:3,:3]@=np.diag(t['scale']);M[:3,3]=pc(t['position'])
        m.apply_transform(M)
        if i['instanceId'].startswith('annex-terrain-'):terrain.append(m)
        else:static.append(m)
assert len(terrain)==4 and len(static)==8
floor=trimesh.util.concatenate(terrain)
houses=trimesh.util.concatenate(static)
def distances(mesh,orig,dirs):
    orig=np.array(orig);dirs=np.array(dirs);out=np.full(len(orig),np.inf)
    xyz,ii,_=mesh.ray.intersects_location(orig,dirs,multiple_hits=True)
    for p,i in zip(xyz,ii):
        d=np.dot(p-orig[i],dirs[i])
        if d>=0:out[i]=min(out[i],d)
    return out
orig=[];dirs=[]
# Sample centre road, all entrance approaches and both internal cell seams.
for e in np.arange(129,256,2):
    orig.append(pc([e,64,750.5]));dirs.append([0,-1,0])
for h in idx['houses']:
    e,n,z=h['entranceENH'];d=np.sign(n-64)
    for nn in np.linspace(64,n,20):
        for lateral in [-.27,0,.27]:
            orig.append(pc([e+lateral,nn,z+.5]));dirs.append([0,-1,0])
for e in [160,192,224]:
    for n in [32,64,96]:
        orig.append(pc([e,n,750.5]));dirs.append([0,-1,0])
dist=distances(floor,orig,dirs)
assert np.allclose(dist,.5,atol=.005),[(i,d) for i,d in enumerate(dist) if abs(d-.5)>.005]
oo=[];dd=[];length=[]
for h in idx['houses']:
    e,n,z=h['entranceENH'];d=np.sign(n-64)
    for lateral in [-.27,0,.27]:
        for y in [.25,.95,1.7]:
            oo.append(pc([e+lateral,64,z+y]));dd.append([0,0,-d]);length.append(abs(n-64)+.25)
dist=distances(houses,oo,dd)
assert np.all(dist>=np.array(length)-.005),[(i,d) for i,d in enumerate(dist) if d<length[i]-.005]
print(f'PASS: {len(orig)} actual terrain support rays, {len(oo)} approach/open-door rays; 8 homes, 4 independent 64m cells, {len(ids)} unique instances.')
