"""Read-back checks for actual R2 sky mesh and selected annex replacement.
Route checks include actual exported terrain and bridges, not plan alone.
"""
from pathlib import Path
import json,hashlib,math,itertools
import numpy as np
import trimesh
from shapely.geometry import Polygon,Point
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parents[3]
BASE=ROOT/'assets-source/world-v4/sky'
P=BASE/'main-island-r2';A=BASE/'residential-island-main-link-v2'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
d=read(P/'index.json');stats=read(P/'asset-stats.json')
assert len(d['newHouses'])==10 and d['mainBoundsEN']==[-530.,-250.,120.,250.]
assert d['protectedCoreRadius']==86
assets={};items=[]
for folder in [P,A]:
    for f in read(folder/'index.json')['chunks']:
        c=read(folder/f)
        for a in c['assets']:
            if a['assetId'] in assets:assert assets[a['assetId']]==a
            assets[a['assetId']]=a
        items+=c['instances']
assert len({x['instanceId'] for x in items})==len(items)
for id,rs in stats.items():
    for r in rs:
        p=ROOT/'public'/r['uri'].lstrip('/')
        assert p.stat().st_size==r['bytes'] and hashlib.sha256(p.read_bytes()).hexdigest()==r['sha256']
# Support surface coverage is computed from actual independent triangles.
polygons=[];support_meshes=[];cache={}
def mesh(uri):
    if uri not in cache:cache[uri]=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
    return cache[uri].copy()
def world(i,m):
    t=i['transform'];q=t['rotation'];mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale'])
    mat[:3,3]=pc(t['position']);m.apply_transform(mat);return m
def hits(m,o,v,L):
    end=o+v*L[:,None];lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1))
    out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],v[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];dist=np.dot(p-o[k],v[k])
            if -.001<=dist<=L[k]+.001:out[k]=min(out[k],dist)
    return out
for i in items:
    key=i['instanceId'];a=assets[i['assetId']];t=i['transform'];p=np.asarray(t['position'])
    if ('-terrain-' not in key and not key.startswith('annex-terrain-') and key not in ['main-residential-bridge','starport-bridge']):continue
    s=read(ROOT/a['collision']['uri']);q=t['rotation'];angle=2*math.atan2(q[1],q[3])
    M=np.array([[math.cos(angle),-math.sin(angle)],[math.sin(angle),math.cos(angle)]])
    polys=s.get('trianglesENH') or [s.get('polygon') or s.get('supportPolygon')]
    for poly in polys:
        v=np.asarray(poly);x=(v[:,:2]*t['scale'][:2])@M.T+p[:2];g=Polygon(x)
        assert g.is_valid and g.area>0
        polygons.append(g)
    support_meshes.append((key,world(i,mesh(a['visual']['lods'][0]['uri']))))
support=unary_union(polygons)
assert not support.intersects(Point(0,0).buffer(85.8))
points=[];tags=[];side=[]
for r in d['routes']:
    p=np.array(r['pointsENH'],float)
    # Stop outside the independently hinged donor door. Its actual open
    # state is tested in donor package, not assumed in outdoor test.
    if r['id'].endswith('-approach') and any(h['id']+'-approach'==r['id'] for h in d['newHouses']):
        delta=p[-1]-p[-2];p[-1]-=delta/np.linalg.norm(delta)*.6
    for a,b in zip(p,p[1:]):
        v=b-a;L=np.linalg.norm(v)
        if L<1e-8:continue
        N=max(1,math.ceil(L/.5));u=np.array([-v[1],v[0],0])/L
        for k in range(N+1):points.append(a+v*k/N);side.append(u);tags.append(r['id'])
p=np.array(points);side=np.array(side)
q=np.concatenate([p+side*x for x in [-.28,0,.28]])
assert all(support.buffer(.001).covers(Point(*v[:2])) for v in q)
o=pc(q+[0,0,.2]);v=np.tile([0,-1,0],(len(o),1));L=np.full(len(o),.4);best=np.full(len(o),np.inf)
for id,m in support_meshes:best=np.minimum(best,hits(m,o,v,L))
assert np.isfinite(best).all(),[(q[i].tolist(),float(best[i])) for i in np.flatnonzero(~np.isfinite(best))[:10]]
assert np.max(abs(best-.2))<=.025
# Actual terrain/bridge guards: head columns and short horizontal
# sweeps. Donor indoor fixtures are not part of this outdoor audit.
o=pc(q+[0,0,.035]);v=np.tile([0,1,0],(len(o),1));L=np.full(len(o),1.765);bad=np.full(len(o),np.inf)
for id,m in support_meshes:bad=np.minimum(bad,hits(m,o,v,L))
assert not np.isfinite(bad).any(),[(q[i].tolist(),float(bad[i])) for i in np.flatnonzero(np.isfinite(bad))[:10]]
# Check actual house placement against all independent route approaches.
# The previous donor models and door/stair evidence are unchanged.
for h in d['newHouses']:
    assert Path(ROOT/h['support']).is_file()
    b=Polygon([(h['bounds']['min'][0],h['bounds']['min'][1]),(h['bounds']['max'][0],h['bounds']['min'][1]),(h['bounds']['max'][0],h['bounds']['max'][1]),(h['bounds']['min'][0],h['bounds']['max'][1])])
    assert support.covers(b)
# Both main terrace stairs and platform are actual support geometry.
i=next(i for i in items if i['instanceId']=='star-view-terrace')
a=assets[i['assetId']];s=read(ROOT/a['collision']['uri'])
assert len(s['supportPolygons'])==21
m=mesh(a['visual']['lods'][0]['uri'])
probes=[]
for t in s['supportPolygons']:
    poly=np.array(t['polygon']);p=poly.mean(0)
    for x in [-.28,0,.28]:probes.append(p+[x,0,0])
p=np.array(probes);o=pc(p+[0,0,.1]);v=np.tile([0,-1,0],(len(o),1))
z=hits(m,o,v,np.full(len(o),.2));assert np.allclose(z,.1,atol=.001)
print('PASS R2 sky',len(support_meshes),'actual terrain/bridge meshes;',len(q),'floor and head probes; terrace',len(probes),'probes; 10 full source house placements. Legacy core link and live authority not certified.',flush=True)
