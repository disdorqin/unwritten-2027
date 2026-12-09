"""Actual exported lift/plates and original BSP source in both stops.
Source geometry/brush authority retained; no runtime actuator or passenger lease."""
from pathlib import Path
import json,math,hashlib,itertools
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3]
S=ROOT/'assets-source/world-v4/space/usstremor-v1'
P=S.parent/'hangar-lift-r3'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
D=read(P/'index.json');R=read(ROOT/D['sourceRoutes'])
assert D['sourceBspSha256']==R['sourceBspSha256']
assert all(x['status']=='offline-actual-mesh-brush-witness' for x in R['routes'])
A={};I={}
for name in D['chunks']:
    c=read(P/name)
    for a in c['assets']:A[a['assetId']]=a
    for i in c['instances']:I[i['instanceId']]=i
def mesh(uri):
    return trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
def place(i,pos=None):
    a=A[i['assetId']];m=mesh(a['visual']['lods'][0]['uri']);q=i['transform']['rotation']
    t=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    t[:3,3]=pc(pos if pos is not None else i['transform']['position']);m.apply_transform(t);return m
src=read(S/'index.json');dyn=read(S/'spatial-v1/dynamic-geometry.json')
lo=np.array([76,-1,-4]);hi=np.array([87,9,4])
source=[]
def add(r,p):
    p=np.array(p)
    if np.any(p+r['boundsENH']['min']>hi) or np.any(p+r['boundsENH']['max']<lo):return
    f=ROOT/'public'/r['uri'].lstrip('/');assert hashlib.sha256(f.read_bytes()).hexdigest()==r['sha256']
    m=mesh(r['uri']);m.apply_translation(pc(p));source.append(m)
for r in src['staticChunks']:add(r,r['originENH'])
for d in dyn['doors']:
    if d['visualAsset']:
        r=next(x['asset'] for x in src['dynamicModels'] if x['model']==d['model']);add(r,d['openPlacementENH'])
assert source
source=trimesh.util.concatenate(source)
# Original convex solids including actual open door positions.
col=read(S/'collision.json');planes=np.asarray(col['planes']);models={m['model']:m for m in col['models']};brush=[]
def add_brush(b,offset):
    q=planes[b['planes']].copy();q[:,3]+=q[:,:3]@offset
    a=np.full(3,-np.inf);z=np.full(3,np.inf)
    for n,d in zip(q[:,:3],q[:,3]):
        j=int(np.argmax(abs(n)))
        if abs(abs(n[j])-1)<1e-6 and np.linalg.norm(np.delete(n,j))<1e-6:
            if n[j]>0:z[j]=min(z[j],d)
            else:a[j]=max(a[j],-d)
    if np.any(a>hi+2) or np.any(z<lo-2):return
    brush.append((b['brush'],q,a,z))
for b in models[0]['brushes']:add_brush(b,np.zeros(3))
for d in dyn['doors']:
    for b in models[d['model']]['brushes']:add_brush(b,np.asarray(d['openOffsetENH']))
def solid(p,margin=.004):
    hits=[]
    for id,q,a,b in brush:
        ii=np.flatnonzero(np.all(p>=a+margin,axis=1)&np.all(p<=b-margin,axis=1))
        if len(ii):
            bad=ii[np.all(p[ii]@q[:,:3].T<q[:,3]-margin,axis=1)]
            hits.extend((int(k),id) for k in bad)
    return hits
def rays(m,o,d,L):
    L=np.broadcast_to(L,(len(o),));end=o+d*L[:,None];lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1));out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];t=np.dot(p-o[k],d[k])
            if -.0005<=t<=L[k]+.0005:out[k]=min(out[k],max(0,t))
    return out
def samples(m):
    v=np.concatenate([m.vertices,m.triangles_center,(m.triangles[:,0]+m.triangles[:,1])*.5,(m.triangles[:,1]+m.triangles[:,2])*.5,(m.triangles[:,2]+m.triangles[:,0])*.5])
    return np.unique(np.round(enh(v),6),axis=0)
low=np.array(D['car']['lowENH']);top=np.array(D['car']['highENH'])
car=I['hangar-car'];m=place(car,low);sv=samples(m)
# Swept geometry points against the ORIGINAL solid brushes and visible
# triangles. Floor contact at the low stop is allowed; no geometry removed.
p=np.concatenate([sv+(top-low)*t for t in np.linspace(0,1,39)])
bad=solid(p);assert not bad,('car brush sweep',[(p[k].tolist(),id) for k,id in bad[:10]])
o=pc(sv+[0,0,.006]);v=np.tile([0,1,0],(len(o),1));L=top[2]-low[2]-.012
z=rays(source,o,v,L);assert not np.isfinite(z).any(),('car visual sweep',sv[np.flatnonzero(np.isfinite(z))[:10]].tolist())
# Open-state boarding from real original upper source floor to car;
# lower exit to original hangar floor. Exact source and new mesh jointly.
def route(tag,pts,ms):
    pts=np.asarray(pts,float);q=[];sides=[]
    for j,(a,b) in enumerate(zip(pts,pts[1:])):
        v=b-a;L=float(np.linalg.norm(v[:2]));N=max(1,math.ceil(L/.06));side=np.array([-v[1],v[0],0])/max(L,1e-8)
        for k in range(N+1):
            if j and k==0:continue
            q.append(a+(b-a)*k/N);sides.append(side)
    q=np.asarray(q);sides=np.asarray(sides);p=np.concatenate([q+sides*t for t in [-.28,0,.28]])
    o=pc(p+[0,0,.24]);d=np.tile([0,-1,0],(len(o),1));z=np.full(len(o),np.inf)
    for a in ms:z=np.minimum(z,rays(a,o,d,.48))
    bad=np.flatnonzero(~np.isfinite(z));assert not len(bad),(tag,'support',p[bad[:10]].tolist())
    foot=p.copy();foot[:,2]=o[:,1]-z
    h=foot[:,2].reshape(3,-1);assert np.max(abs(h-h[1]))<=.19
    o=pc(foot+[0,0,.035]);d=np.tile([0,1,0],(len(o),1))
    for j,a in enumerate(ms):
        z=rays(a,o,d,1.765);bad=np.flatnonzero(np.isfinite(z));assert not len(bad),(tag,'head',j,[(foot[k].tolist(),float(z[k])) for k in bad[:10]])
    q[:,2]=h[1];O=[];V=[];L=[]
    for k,(a,b) in enumerate(zip(q,q[1:])):
        v=b-a;l=float(np.linalg.norm(v))
        assert abs(v[2])<.22
        if l<1e-8:continue
        for s in [-.28,0,.28]:
            for y in [.22,.95,1.7]:
                O.append(pc(a+s*sides[k]+[0,0,y]));V.append(pc(v/l));L.append(l)
    O,V,L=np.array(O),np.array(V),np.array(L)
    for a in ms:
        z=rays(a,O,V,L);assert not np.isfinite(z).any(),(tag,'sweep',enh(O[np.flatnonzero(np.isfinite(z))[:10]]).tolist())
    return len(p),len(O)
leaves=[place(I[r['id']],r['deployedENH']) for r in D['leaves']]
upper=[source,place(car,top),*leaves]
# upper barrier open pose is included, not omitted in verification
gate=I['upper-barrier'];upper.append(place(gate,D['barrier']['openENH']))
U=route('upper',D['upperBoardRouteENH'],upper)
L=route('lower',D['lowerExitRouteENH'],[source,m])
# Passenger volume swept through source without pretending to exercise runtime.
n=0
for y in np.linspace(low[2],top[2],39):
    p=np.array([[top[0]+e,top[1]+nn,y+h] for e,nn in [(0,0),(-.28,0),(.28,0),(0,-.28),(0,.28)] for h in [.035,.3,.95,1.7,1.8]])
    assert not solid(p),('rider brush',y);n+=len(p)
    o=pc(p[::5]);d=np.tile([0,1,0],(len(o),1));assert not np.isfinite(rays(source,o,d,1.765)).any(),('rider source clearance',y)
# Actual actuator clearance is a separate check; report exact failed part
# rather than claim it works if source brush/visual sweeps fail.
motion=[]
for r in D['leaves']:
    a=np.array(r['deployedENH']);b=np.array(r['stowedENH']);m=place(I[r['id']],a);v=samples(m)
    # two-step retract: slide horizontally at deployed height, then stack
    middle=b.copy();middle[2]=a[2]
    pts=np.concatenate([v+(middle-a)*t for t in np.linspace(0,1,25)]+[v+(middle-a)+(b-middle)*t for t in np.linspace(0,1,6)])
    bad=solid(pts);motion.append({'id':r['id'],'solidHits':len(bad),'examples':[(pts[k].tolist(),id) for k,id in bad[:3]]})
a=np.array(D['barrier']['closedENH']);b=np.array(D['barrier']['openENH']);v=samples(place(gate,a));p=np.concatenate([v+(b-a)*t for t in np.linspace(0,1,25)])
bad=solid(p);motion.append({'id':'upper-barrier','solidHits':len(bad),'examples':[(p[k].tolist(),id) for k,id in bad[:3]]})
print('PASS car swept mesh points',len(sv),'x39; rider samples',n,'upper boarding',U,'lower exit',L,flush=True)
print('ACTUATOR BRUSH SWEEP',json.dumps(motion),flush=True)
assert not any(x['solidHits'] for x in motion),'actuator source sweep blocked; do not mark complete'
