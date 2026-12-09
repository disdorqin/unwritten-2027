"""Actual exported academy geometry, door states, stairs and new-street access."""
from pathlib import Path
import json,math,hashlib,itertools
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/sky/academy-full-v1'
RES=ROOT/'assets-source/world-v4/sky/residential-island-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
A=read(SRC/'assembly.json');R=read(RES/'index.json');source=read(SRC/'index.json')[0];stats=read(SRC/'asset-stats.json')
origin=np.asarray(A['placementCandidateENH']);yaw=A['yawRadians'];c,s=math.cos(yaw),math.sin(yaw)
def world(p):
    x,y,h=p;return np.array([origin[0]+c*x-s*y,origin[1]+s*x+c*y,origin[2]+h])
assert A['counts']=={'components':56,'originalLibraryPrototypes':5,'stairRisers':48,'walkableLevels':2}
assets={};instances=[]
for f in R['chunks']:
    d=read(RES/f)
    for a in d['assets']:
        if a['assetId'] in assets:assert assets[a['assetId']]==a
        assets[a['assetId']]=a
    instances+=d['instances']
assert len(instances)==377 and len({i['instanceId'] for i in instances})==len(instances)
assert not any(i['instanceId']=='annex-academy-wing' for i in instances)
assert len([i for i in instances if i['instanceId'].startswith('annex-academy-')])==56
for id,r in stats.items():
    a=assets[id]
    for l,record in zip(a['visual']['lods'],r['lods']):
        p=ROOT/'public'/l['uri'].lstrip('/')
        assert p.stat().st_size==record['bytes'] and hashlib.sha256(p.read_bytes()).hexdigest()==record['sha256']
assert source['lods'][1]['triangles']<.25*source['lods'][0]['triangles']
cache={}
def mesh(a,level=0):
    uri=a['visual']['lods'][level]['uri']
    if uri not in cache:cache[uri]=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False).to_mesh()
    return cache[uri].copy()
def placed(i,open_leaf=True):
    a=assets[i['assetId']];m=mesh(a);t=i['transform'];q=t['rotation']
    mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale'])
    if open_leaf and i['instanceId'].startswith('annex-academy-door-'):
        d=read(ROOT/a['collision']['uri'])
        mat=mat@trimesh.transformations.rotation_matrix(d['openYawRadians'],[0,1,0])
    mat[:3,3]=pc(t['position']);m.apply_transform(mat)
    return m
def nearest(m,o,d,L):
    ends=o+d*L[:,None];lo,hi=m.bounds
    mask=np.all(np.maximum(o,ends)>=lo-.003,axis=1)&np.all(np.minimum(o,ends)<=hi+.003,axis=1)
    ii=np.flatnonzero(mask);out=np.full(len(o),np.inf)
    if not len(ii):return out
    hit,ids,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
    for p,k in zip(hit,ids):
        j=ii[k];dist=np.dot(p-o[j],d[j])
        if -.001<=dist<=L[j]+.001:out[j]=min(out[j],max(0,dist))
    return out
# Build the actual route sample chain. Every floor sample is below/near the
# authored level; actual height is selected from only deck and terrain
# mesh. Do not walk on furniture or fake floor from a visual roof.
all_points=[];tags=[];chains=[];side_vectors=[]
for label,rr in A['routesLocalENH'].items():
    before=len(all_points)
    for k,(p,q) in enumerate(zip(rr,rr[1:])):
        p,q=world(p),world(q);delta=q-p;L=np.linalg.norm(delta[:2])
        assert L>.001,(label,p,q)
        side=np.array([-delta[1]/L,delta[0]/L,0.])
        count=max(1,math.ceil(L/.15))
        for i in range(count+1):
            if i==0 and k>0:continue
            x=p+delta*i/count
            all_points.append(x);tags.append(label);side_vectors.append(side)
    chains.append((label,before,len(all_points)))
points=np.array(all_points);sides=np.array(side_vectors)
all_feet=np.concatenate([points+sides*off for off in [-.28,0,.28]])
orig=pc(all_feet+[0,0,.27]);dirs=np.tile([0,-1.,0],(len(orig),1));limits=np.full(len(orig),.60)
support=[i for i in instances if i['assetId']=='uw.sky.academy.decks' or i['instanceId'].startswith('annex-terrain-')]
best=np.full(len(orig),np.inf)
for i in support:
    m=placed(i)
    best=np.minimum(best,nearest(m,orig,dirs,limits))
height=(orig[:,1]-best).reshape(3,-1)
fail=[(tags[i],points[i].tolist(),height[:,i].tolist()) for i in range(len(points)) if not np.isfinite(height[:,i]).all()]
assert not fail,('missing support',fail[:20],len(fail))
assert np.max(abs(height-height[1]))<=.22
feet=points.copy();feet[:,2]=height[1]
records=[];oo=[];dd=[];length=[];rtag=[]
for label,a,b in chains:
    h=height[:,a:b];rise=float(np.max(abs(np.diff(h,axis=1))))
    assert rise<=.221,(label,rise)
    maxShoulder=float(np.max(abs(h-h[1])))
    records.append({'id':label,'centerSamples':b-a,'supportRays':3*(b-a),'maxRise':rise,'maxShoulderDelta':maxShoulder,'lengthMetres':float(np.linalg.norm(np.diff(feet[a:b],axis=0),axis=1).sum())})
    for j in range(a,b-1):
        p,q=feet[j],feet[j+1];delta=q-p;L=np.linalg.norm(delta)
        if L<1e-8:continue
        u=delta/L
        for off in [-.28,0,.28]:
            for h in [.22,.95,1.7]:
                oo.append(pc(p+sides[j]*off+[0,0,h]));dd.append(pc(u));length.append(L);rtag.append((label,p.tolist(),off,h))
o=np.array(oo);d=np.array(dd);L=np.array(length)
route_min=np.minimum(o,o+d*L[:,None]).min(axis=0);route_max=np.maximum(o,o+d*L[:,None]).max(axis=0)
best=np.full(len(o),np.inf);owner=np.full(len(o),'',object);tested=0
for i in instances:
    # Other dwelling door states do not belong to this academy route.
    if i.get('stateBinding') and not i['instanceId'].startswith('annex-academy-door-'):continue
    a=assets[i['assetId']];t=i['transform'];q=t['rotation']
    b=a['visual']['bounds'];v=np.array([pc(p) for p in itertools.product(*zip(b['min'],b['max']))])
    mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale'])
    if i['instanceId'].startswith('annex-academy-door-'):
        mat=mat@trimesh.transformations.rotation_matrix(read(ROOT/a['collision']['uri'])['openYawRadians'],[0,1,0])
    mat[:3,3]=pc(t['position'])
    v=trimesh.transform_points(v,mat)
    if np.any(v.max(axis=0)<route_min-.003) or np.any(v.min(axis=0)>route_max+.003):continue
    m=placed(i);dist=nearest(m,o,d,L)
    better=dist<best;best[better]=dist[better];owner[better]=i['instanceId'];tested+=1
fail=[{'route':rtag[j],'object':owner[j],'distance':float(best[j])} for j in np.flatnonzero(best<=L+.001)]
if fail:
    print('CLEARANCE FAIL',len(fail),fail[:18],flush=True)
    raise AssertionError('actual route mesh intersection')
# Actual closed independent leaves block the body-width rays; opened leaves
# and original structural portal pass the route above.
leaves=[i for i in instances if i['instanceId'].startswith('annex-academy-door-')]
assert len(leaves)==2
o=pc(np.array([world([e,15.4,h]) for e in [-.6,-.28,.28,.6] for h in [.5,1.2,1.7]]))
d=np.tile(pc([0,1,0]),(len(o),1));length=np.full(len(o),1.5)
closed=np.minimum.reduce([nearest(placed(i,False),o,d,length) for i in leaves])
assert np.isfinite(closed).all(),closed
# Independent source walls are exact triangle sidecar, not occupancy AABB.
sc=read(SRC/'shell-collision.json')
assert sc['sourceGlbSha256']==source['sha256'] and sc['sourceDoorQuadRemoved'] and sc['twoSided']
sv=np.asarray(sc['verticesENH']);sf=np.asarray(sc['triangles'])
assert np.isfinite(sv).all() and sf.min()>=0 and sf.max()<len(sv)
deck=read(SRC/'decks-support.json')
assert len(deck['supportPolygons'])==56 and deck['stairRise']<.2
# Both LODs finite; source shell low-poly is visual only.
for level in [0,1]:
    mm=mesh(assets['uw.sky.academy.shell'],level)
    assert np.isfinite(mm.vertices).all() and mm.faces.min()>=0 and mm.faces.max()<len(mm.vertices)
print('PASS academy',len(records),'route chains;',len(orig),'support rays;',len(oo),'actual clearance rays;',tested,'tested nearby meshes; closed leaf blockers',len(closed),flush=True)
report={'sourceGlbSha256':source['sha256'],'routes':records,'centerSamples':len(points),'supportRays':len(orig),'clearanceRays':len(oo),'nearbyMeshes':tested,'closedLeafRays':len(closed),'status':'offline actual geometric witness only'}
if '--record' in __import__('sys').argv:(SRC/'route-report.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
