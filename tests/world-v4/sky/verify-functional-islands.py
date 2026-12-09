"""Offline geometric route certification across the new annexes only.
Tests real exported mesh triangles; doors are physically separate and omitted
in their OPEN candidate state. This is not character controller or authority.
"""
from pathlib import Path
from collections import defaultdict
import json,math,hashlib
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
D=ROOT/'assets-source/world-v4/sky'
def load(p):return json.loads(p.read_text(encoding='utf8'))
def pc(p):return np.array([p[0],p[2],-p[1]],float)
idx=load(D/'functional-islands-v1/index.json')
res=load(D/'residential-island-v1/index.json')
stats=load(D/'functional-islands-v1/asset-stats.json')
files=[D/'residential-island-v1'/f for f in res['chunks']]+[D/'functional-islands-v1'/f for f in idx['chunks']]
assets={};instances=[]
for f in files:
    c=load(f);a={x['assetId']:x for x in c['assets']}
    for id,x in a.items():
        if id in assets:assert x==assets[id],id
        assets[id]=x
    instances+=c['instances']
assert len({x['instanceId'] for x in instances})==len(instances)
assert len(files)==14 and len(instances)==536  # 377 residential/academy + 159 functional annexes
for id,s in stats.items():
    a=assets[id]
    for lod,r in zip(a['visual']['lods'],s['lods']):
        f=ROOT/'public'/lod['uri'].lstrip('/')
        assert f.stat().st_size==r['bytes'] and hashlib.sha256(f.read_bytes()).hexdigest()==r['sha256']
# Use actual transformed source geometry. Avoid loading far assets for each
# ray group; broad phase is only a query acceleration, never support.
cache={}
def mesh(a,level):
    lod=a['visual']['lods'][min(level,len(a['visual']['lods'])-1)]
    uri=lod['uri']
    if uri not in cache:
        s=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False)
        cache[uri]=s.to_mesh()
    return cache[uri].copy()
def placed(i,level=0):
    a=assets[i['assetId']];m=mesh(a,level);t=i['transform'];q=t['rotation']
    mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale']);mat[:3,3]=pc(t['position'])
    m.apply_transform(mat);return m
def support_asset(i):
    id=i['assetId']
    return id.startswith('uw.sky.annex.') and ('terrain-' in id or id.endswith('bridge64'))
# Road from existing *new* residential centre to both destinations and POIs.
routes=[
 ('residential-craft-bridge',[[192,64,750],[256,64,750],[320,64,750],[328,64,750]]),
 ('residential-ecology-bridge',[[192,64,750],[192,128,750],[192,192,750],[192,200,750]])]
routes += [(name+'-'+str(i),r) for name,rr in idx['walkRoutes'].items() for i,r in enumerate(rr)]
origin=[];direction=[];length=[];tags=[]
fo=[];fd=[];ft=[]
total=0
for label,points in routes:
    for p,q in zip(points,points[1:]):
        p,q=np.array(p,float),np.array(q,float);delta=q-p;L=np.linalg.norm(delta)
        assert L>0 and abs(delta[2])<.001
        total+=L;u=delta/L;v=np.array([-u[1],u[0],0])
        n=max(1,int(math.ceil(L/.75)))
        for j in range(n):
            a=p+u*(L*j/n);b=p+u*(L*(j+1)/n)
            for off in [-.28,0,.28]:
                for h in [.22,.95,1.7]:
                    start=a+v*off+[0,0,h]
                    origin.append(pc(start));direction.append(pc(u));length.append(L/n)
                    tags.append([label,start.tolist(),h])
        for j in range(n+1):
            a=p+u*(L*j/n)
            for off in [-.28,0,.28]:
                fo.append(pc(a+v*off+[0,0,.5]));fd.append([0,-1,0]);ft.append([label,a.tolist()])
origin=np.array(origin);direction=np.array(direction);length=np.array(length)
fo=np.array(fo);fd=np.array(fd)
def nearest(mesh,orig,dirs,limits):
    # exact triangles, vector AABB broad phase
    ends=orig+dirs*limits[:,None]
    lo,hi=mesh.bounds
    mask=np.all(np.maximum(orig,ends)>=lo-.003,axis=1)&np.all(np.minimum(orig,ends)<=hi+.003,axis=1)
    ii=np.flatnonzero(mask);out=np.full(len(orig),np.inf)
    if not len(ii):return out
    xyz,index,_=mesh.ray.intersects_location(orig[ii],dirs[ii],multiple_hits=True)
    for p,k in zip(xyz,index):
        j=ii[k];d=np.dot(p-orig[j],dirs[j])
        if d>=-.001 and d<=limits[j]+.002:out[j]=min(out[j],max(0,d))
    return out

# Terrain/bridge physical tops must exist even in terrain/bridge LOD1.
support=[i for i in instances if support_asset(i)]
assert len(support)==14
for level in [0,1]:
    best=np.full(len(fo),np.inf)
    for i in support:
        m=placed(i,level)
        best=np.minimum(best,nearest(m,fo,fd,np.full(len(fo),.75)))
    fails=[(ft[j],float(x)) for j,x in enumerate(best) if not np.isfinite(x) or abs(x-.5)>.008]
    assert not fails,(level,fails[:15],len(fails))
    print('PASS physical terrain/bridge LOD',level,len(fo),'support rays',flush=True)
# Test all *visible* static meshes (including glass, furniture, cliffs,
# perimeter guards) rather than just collider descriptors. Door leaves open.
hit=np.full(len(origin),np.inf);owner=np.full(len(origin),'',dtype=object)
route_min=np.minimum(origin,(origin+direction*length[:,None])).min(axis=0)
route_max=np.maximum(origin,(origin+direction*length[:,None])).max(axis=0)
tested=0
for i in instances:
    if i.get('stateBinding'):continue
    # Bounds transformed at the asset level permit safe rejection before GLB.
    a=assets[i['assetId']];t=i['transform'];q=t['rotation']
    b=a['visual']['bounds'];pts=np.array([pc(v) for v in __import__('itertools').product(*zip(b['min'],b['max']))])
    R=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    R[:3,:3]@=np.diag(t['scale']);R[:3,3]=pc(t['position'])
    pp=trimesh.transform_points(pts,R)
    if np.any(pp.max(axis=0)<route_min-.01) or np.any(pp.min(axis=0)>route_max+.01):continue
    m=placed(i)
    d=nearest(m,origin,direction,length)
    better=d<hit
    owner[better]=i['instanceId'];hit[better]=d[better]
    tested+=1
fails=[{'segment':tags[j],'distance':float(hit[j]),'object':owner[j]} for j in np.flatnonzero(hit<=length+.001)]
if fails:
    report=ROOT/'.evidence/v4-sources/functional-islands-route-failures.json'
    report.write_text(json.dumps(fails,indent=2),encoding='utf8')
    print('FAIL',len(fails),'first',fails[:20],flush=True)
    raise AssertionError(f'route intersects actual geometry; evidence {report}')
# Rail test: actual side guard intercepts both directions at the bridge
# midpoint, rather than testing a visual AABB as a wall.
for i in idx['bridges']:
    # index references the same accepted manifest instances, local frame x=32.
    a=assets[i['assetId']];m=mesh(a,0)
    start=np.array([pc([32,0,.95]),pc([32,0,.95])])
    dirs=np.array([pc([0,-1,0]),pc([0,1,0])])
    dist=nearest(m,start,dirs,np.full(2,5.))
    assert np.all((dist>3.4)&(dist<4)),dist
print(f'PASS {len(routes)} route chains; {total:.2f}m one-way line + same return; {len(origin)} actual wall clearance rays; {tested} candidate mesh instances; both bridge guard pairs.')
