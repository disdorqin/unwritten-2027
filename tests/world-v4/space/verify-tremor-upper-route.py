"""Independent exact verification of exported upper-deck route candidates.
Re-load the hashed source and adaptation GLBs; do not trust the search graph.
"""
from pathlib import Path
from collections import defaultdict
import hashlib,json,math,itertools
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/usstremor-v1'
SP=SRC/'spatial-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
idx=read(SRC/'index.json');col=read(SRC/'collision.json');dyn=read(SP/'dynamic-geometry.json')
raw=read(SP/'upper-route-search.json');d=read(SP/'upper-route-adapted.json')
assert raw['sourceBspSha256']==d['sourceBspSha256']==idx['bspSha256']
assert all(r['status']=='unverified-no-exact-route' for r in raw['routes'])
assert len(d['adapters'])==3 and all(r['failureCount']==0 and r['status']=='offline-adapter-witness' for r in d['adaptedInterfaces'])
success=[r for r in d['routes'] if r['status']=='offline-actual-mesh-brush-witness']
assert {(r['from'],r['to']) for r in success}=={('airlock','central'),('airlock','plant')}
assert any(r['from']=='plant' and r['to']=='hangar' and r['status']=='unverified-no-exact-route' for r in d['routes'])
R=.28;H=1.8
points=np.concatenate([np.asarray(r['samples']) for r in success])
LO=points.min(0)-[2,2,1];HI=points.max(0)+[2,2,3]
T=[];static=[]
def append(rec,origin,is_static=True):
    p=ROOT/'public'/rec['uri'].lstrip('/')
    assert sha(p)==rec['sha256']
    o=np.asarray(origin);lo=o+rec['boundsENH']['min'];hi=o+rec['boundsENH']['max']
    if np.any(lo>HI) or np.any(hi<LO):return
    m=trimesh.load(p,force='scene',process=False,skip_materials=True).to_mesh()
    t=enh(m.triangles)+o
    ok=np.all(t.max(1)>=LO,1)&np.all(t.min(1)<=HI,1)
    T.extend(t[ok]);static.extend([is_static]*int(ok.sum()))
for c in idx['staticChunks']:append(c,c['originENH'])
for door in dyn['doors']:
    if door['visualAsset']:
        rec=next(m['asset'] for m in idx['dynamicModels'] if m['model']==door['model'])
        append(rec,door['openPlacementENH'],False)
for rec in d['adapters']:
    p=ROOT/'public'/rec['uri'].lstrip('/');m=trimesh.load(p,force='scene',process=False,skip_materials=True).to_mesh()
    assert sha(p)==rec['sha256'] and m.is_watertight
    v=np.asarray(rec['supportVerticesENH']);f=np.asarray(rec['supportTriangles'])
    assert all(np.linalg.norm(np.cross(v[q[1]]-v[q[0]],v[q[2]]-v[q[0]]))>0 for q in f)
    # Actual support GLB surface agrees with the independent exported
    # two support triangles at nine interior positions.
    q=v[0]+(v[1]-v[0])*np.linspace(.1,.9,9)[:,None]+(v[3]-v[0])*.5
    o=pc(q+[0,0,.2]);dr=np.tile([0,-1,0],(len(o),1))
    xyz,i,_=m.ray.intersects_location(o,dr,multiple_hits=True)
    hh=np.full(len(o),-np.inf)
    for p,j in zip(xyz,i):hh[j]=max(hh[j],p[1])
    assert np.allclose(hh,q[:,2],atol=.002),rec['id']
    append(rec,[0,0,0])
T=np.asarray(T);static=np.asarray(static);nrm=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]);mag=np.linalg.norm(nrm,axis=1);floormask=static&(nrm[:,2]>=.70*mag)&(mag>1e-10)
lo=T.min(1);hi=T.max(1)
bins=defaultdict(list)
for i,(a,b) in enumerate(zip(np.floor(lo[:,:2]/2).astype(int),np.floor(hi[:,:2]/2).astype(int))):
    for k in itertools.product(*(range(a[j],b[j]+1) for j in range(2))):bins[k].append(i)
bins={k:np.array(v,int) for k,v in bins.items()}
def hits(o,vec,length,floor=False):
    o=np.asarray(o);vec=np.asarray(vec);end=o+vec*length;a=np.minimum(o,end)-.001;b=np.maximum(o,end)+.001
    c=np.floor(a[:2]/2).astype(int);e=np.floor(b[:2]/2).astype(int)
    ids=[bins[k] for k in itertools.product(*(range(c[j],e[j]+1) for j in range(2))) if k in bins]
    if not ids:return np.empty(0)
    i=np.unique(np.concatenate(ids));ok=np.all(hi[i]>=a,1)&np.all(lo[i]<=b,1)
    if floor:ok &= floormask[i]
    t=T[i[ok]]
    if not len(t):return np.empty(0)
    # Independent Moller-Trumbore implementation, finite ray.
    v1=t[:,1]-t[:,0];v2=t[:,2]-t[:,0];p=np.cross(vec,v2);det=np.einsum('ij,ij->i',v1,p);ok=abs(det)>1e-11
    inv=np.divide(1,det,out=np.zeros_like(det),where=ok);z=o-t[:,0];u=np.einsum('ij,ij->i',z,p)*inv;q=np.cross(z,v1);v=q@vec*inv;dist=np.einsum('ij,ij->i',v2,q)*inv
    return dist[ok&(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6)&(dist>=-.001)&(dist<=length+.001)]
def floor_at(e,n,h):
    o=np.array([e,n,h+.23]);z=hits(o,[0,0,-1],.46,True)
    return None if not len(z) else float(o[2]-z.min())
planes=np.asarray(col['planes']);by_model={m['model']:m['brushes'] for m in col['models']}
brushes=[];bb=defaultdict(list)
def add(b,delta):
    q=planes[b['planes']].copy();q[:,3]+=q[:,:3]@delta
    l=np.full(3,-np.inf);h=np.full(3,np.inf)
    for n,z in zip(q[:,:3],q[:,3]):
        j=int(np.argmax(abs(n)))
        if abs(abs(n[j])-1)<1e-6 and np.linalg.norm(np.delete(n,j))<1e-6:
            if n[j]>0:h[j]=min(h[j],z)
            else:l[j]=max(l[j],-z)
    if np.any(l>HI+[R,R,H]) or np.any(h<LO-[R,R,H]):return
    assert np.isfinite(l).all() and np.isfinite(h).all()
    i=len(brushes);brushes.append((q,l,h,q[:,3]+R*np.linalg.norm(q[:,:2],axis=1)+H/2*abs(q[:,2]),b['brush']))
    a=np.floor((l[:2]-R)/2).astype(int);c=np.floor((h[:2]+R)/2).astype(int)
    for k in itertools.product(*(range(a[j],c[j]+1) for j in range(2))):bb[k].append(i)
for b in by_model[0]:add(b,np.zeros(3))
for door in dyn['doors']:
    for b in by_model[door['model']]:add(b,np.asarray(door['openOffsetENH']))
for x in idx['dynamicModels']:
    if x['entityClass']=='func_button':
        for b in by_model[x['model']]:add(b,np.zeros(3))
def brush_clear(p):
    c=p+[0,0,H/2+.025]
    for i in bb.get(tuple(np.floor(c[:2]/2).astype(int)),[]):
        q,l,h,dist,bid=brushes[i]
        if np.any(c<l-[R,R,H/2]) or np.any(c>h+[R,R,H/2]):continue
        assert not np.all(q[:,:3]@c<=dist+1e-5),(p.tolist(),bid)
# Every serialized sample must still have matching real support; check
# both directions independently, including complete route junctions.
totals=[]
for r in success:
    p=np.asarray(r['samples'],float);assert np.isfinite(p).all()
    step=np.diff(p,axis=0);assert np.max(np.linalg.norm(step[:,:2],axis=1))<=.09
    assert np.max(abs(step[:,2]))<=.221
    support=0;sweeps=0
    for route in [p,p[::-1]]:
        for v in route:
            h=floor_at(*v);assert h is not None and abs(h-v[2])<.006,(r['to'],v,h)
            brush_clear(v)
            for dx,dn in [(0,0),(-R,0),(R,0),(0,-R),(0,R)]:
                f=floor_at(v[0]+dx,v[1]+dn,v[2])
                assert f is not None and abs(f-v[2])<=.221,(r['to'],v,dx,dn,f)
                assert not len(hits([v[0]+dx,v[1]+dn,max(f,v[2])+.035],[0,0,1],H-.035)),(r['to'],v,dx,dn)
                support+=1
        for a,b in zip(route,route[1:]):
            delta=b-a;length=np.linalg.norm(delta)
            if length<1e-8:continue
            side=np.array([-delta[1],delta[0],0]);side/=max(np.linalg.norm(side),1e-9)
            for off in [-R,0,R]:
                for h in [.22,.95,1.7]:
                    assert not len(hits(a+side*off+[0,0,h],delta/length,length)),(r['to'],a,b,off,h)
                    sweeps+=1
    totals.append((r['to'],support,sweeps))
    print('PASS',r['from'],r['to'],'both directions',r['distanceMetres'],support,'support/head pairs',sweeps,'sweep rays',flush=True)
# Verify the proposed stowed plate envelope misses the full group-00
# door movement envelope. This is a geometric interlock requirement,
# not validation of the hinge actuation itself.
sill=next(x for x in d['adapters'] if x['id']=='airlock-sill')
a=np.asarray(sill['boundsENH']['min']);b=np.asarray(sill['boundsENH']['max'])
hinge=np.array([a[0],(a[1]+b[1])/2,b[2]])
corners=np.array(list(itertools.product(*zip(a,b))))-hinge
rot=np.array([[0,0,-1],[0,1,0],[1,0,0]])
stowed=corners@rot.T+hinge
margins=[]
for door in dyn['doors']:
    if door['sourceGroup']!='00':continue
    dl=np.minimum(door['closedBounds']['min'],door['openBounds']['min']);dh=np.maximum(door['closedBounds']['max'],door['openBounds']['max'])
    margin=max(np.maximum(dl-stowed.max(0),stowed.min(0)-dh))
    assert margin>.25
    margins.append(float(margin))
assert len(margins)==4
print('PASS stowed plate door-envelope separation',min(margins),'m; 27 independent adapter GLB top probes. Hangar route remains unverified.',flush=True)
