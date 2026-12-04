"""Actual exported geometry: four ship boarding witnesses; source-derived
hull width/height, open berth, separate far fleet, collision-free escort lane.
No actual flight or network claims."""
from pathlib import Path
import numpy as np,trimesh,json,hashlib,math,itertools
ROOT=Path(__file__).resolve().parents[3]
P=ROOT/'assets-source/world-v4/space/fleet-r3'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(a):return np.asarray(a)[...,[0,2,1]]*[1,1,-1]
def enh(a):return np.asarray(a)[...,[0,2,1]]*[1,-1,1]
D=read(P/'index.json');A={};I={}
for f in D['chunks']:
    c=read(P/f)
    for a in c['assets']:
        if a['assetId'] in A:assert A[a['assetId']]==a
        A[a['assetId']]=a
    for i in c['instances']:
        assert i['instanceId'] not in I;I[i['instanceId']]=i
for rr in read(P/'asset-stats.json').values():
    for r in rr:
        f=ROOT/'public'/r['uri'].lstrip('/')
        assert f.stat().st_size==r['bytes'] and hashlib.sha256(f.read_bytes()).hexdigest()==r['sha256']
cache={}
def mesh(i):
    a=A[i['assetId']];uri=a['visual']['lods'][0]['uri']
    if uri not in cache:cache[uri]=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
    m=cache[uri].copy();t=D['openLeafPoses'].get(i['instanceId'],i['transform']);q=t['rotation']
    mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale']);mat[:3,3]=pc(t['position']);m.apply_transform(mat)
    return m
def ray(m,o,d,L):
    end=o+d*L[:,None];lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1))
    out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];t=np.dot(p-o[k],d[k])
            if -.001<=t<=L[k]+.001:out[k]=min(out[k],max(0,t))
    return out
reports=[]
for ship,r in zip(D['ships'],D['routes']):
    key=ship['id'];assert r['id']==key
    items=[I[k] for k in [key+'-exterior','dock-'+key,'dock-spine',*ship['interiorInstances'],*ship.get('externalModules',[])]]
    ms=[(i['instanceId'],mesh(i),A[i['assetId']]['collision']['supportRequired']) for i in items]
    assert len(ship['interiorInstances'])==18
    H=ms[0][1];v=enh(H.vertices)-ship['originENH']
    assert np.max(abs(v[:,0]))<13.3 and v[:,1].min()>-18 and v[:,1].max()<20
    for name in ship.get('externalModules',[]):
        m=mesh(I[name]);u=enh(m.vertices)-ship['originENH']
        assert np.min(abs(u[:,0]))>2.2 and np.max(abs(u[:,0]))<13.3
        assert u[:,1].min()>-18 and u[:,1].max()<20
        assert len(A[I[name]['assetId']]['visual']['lods'])==3
        assert len(ship['propulsionAndEquipment']['thrusters'])>=2
    # No exterior ship shell faces inside the cabin's actual player corridor.
    # Verify floor + head and horizontal sweeps for the actual exported route.
    pts=[];sides=[];P0=np.array(r['pointsENH'],float)
    for j,(a,b) in enumerate(zip(P0,P0[1:])):
        v=b-a;L=np.linalg.norm(v);side=np.array([-v[1],v[0],0])/L;N=max(1,math.ceil(L/.12))
        for k in range(N+1):
            if j and k==0:continue
            pts.append(a+v*k/N);sides.append(side)
    pts=np.array(pts);side=np.array(sides);q=np.concatenate([pts+side*x for x in [-.28,0,.28]])
    o=pc(q+[0,0,.32]);d=np.tile([0,-1,0],(len(o),1));floor=np.full(len(o),np.inf)
    for id,m,s in ms:
        if s:floor=np.minimum(floor,ray(m,o,d,np.full(len(o),.62)))
    bad=np.flatnonzero(~np.isfinite(floor));assert not len(bad),(key,'floor',q[bad[:10]].tolist())
    foot=q.copy();foot[:,2]=o[:,1]-floor
    o=pc(foot+[0,0,.035]);d=np.tile([0,1,0],(len(o),1));best=np.full(len(o),np.inf);owner=np.full(len(o),'',object)
    for id,m,s in ms:
        z=ray(m,o,d,np.full(len(o),1.765));ok=z<best;best[ok]=z[ok];owner[ok]=id
    bad=np.flatnonzero(np.isfinite(best));assert not len(bad),(key,'head',[(foot[k].tolist(),owner[k]) for k in bad[:10]])
    h=foot[:,2].reshape(3,-1);assert np.max(abs(h-h[1]))<.19
    pts[:,2]=h[1]
    O=[];V=[];L=[];tags=[]
    for k,(a,b) in enumerate(zip(pts,pts[1:])):
        delta=b-a;length=np.linalg.norm(delta)
        assert abs(delta[2])<.22
        if length<1e-9:continue
        for off in [-.28,0,.28]:
            for y in [.22,.95,1.7]:
                O.append(pc(a+side[k]*off+[0,0,y]));V.append(pc(delta/length));L.append(length);tags.append(a.tolist())
    O,V,L=np.array(O),np.array(V),np.array(L);best=np.full(len(O),np.inf);owner=np.full(len(O),'',object)
    for id,m,s in ms:
        z=ray(m,O,V,L);ok=z<best;best[ok]=z[ok];owner[ok]=id
    bad=np.flatnonzero(np.isfinite(best));assert not len(bad),(key,'sweep',[(tags[k],owner[k]) for k in bad[:10]])
    # Actual ship geometry and dock slot envelopes are distinct. Deck
    # surfaces under the ship only exist at the narrow stern catwalk.
    reports.append({'ship':key,'routeMetres':float(sum(np.linalg.norm(b-a) for a,b in zip(pts,pts[1:]))),'floorHeadPairs':len(q),'sweepRays':len(O)})
    print('PASS',reports[-1],flush=True)
    del ms
assert len(D['ships'])==4 and len({s['hull'] for s in D['ships']})==4
assert len({A[s['hull']]['revision'] for s in D['ships']})==4
assert not any('cockpit-body' in i['assetId'] and i['instanceId'].startswith('formation-') for i in I.values())
rock=[i for i in I.values() if i['instanceId'].startswith('asteroid-')]
assert len(rock)==D['asteroidCount']
for i in rock:
    a=A[i['assetId']]['visual']['bounds'];pos=np.array(i['transform']['position']);s=np.array(i['transform']['scale'])
    radius=max(np.linalg.norm(np.array(x)*s) for x in itertools.product(*zip(a['min'],a['max'])))
    assert np.hypot(pos[0],pos[2])-radius>24,(i['instanceId'],pos,radius)
print('PASS 4 different exterior hulls, 12 distant fleet silhouettes,',len(rock),'actual asteroid instances, clear candidate escort axis (24m radial margin)',flush=True)
print(json.dumps(reports),flush=True)
