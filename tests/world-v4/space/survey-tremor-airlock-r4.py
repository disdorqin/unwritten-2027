"""Measure original airlock exits using all actual visual faces and solid BSP brushes.
Read-only survey; no geometry/permission changes."""
from pathlib import Path
import json, numpy as np,trimesh,hashlib
ROOT=Path(__file__).resolve().parents[3]
S=ROOT/'assets-source/world-v4/space/usstremor-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
idx=read(S/'index.json');dyn=read(S/'spatial-v1/dynamic-geometry.json');col=read(S/'collision.json')
ms=[]
def add(r,p):
    p=np.array(p);lo=p+r['boundsENH']['min'];hi=p+r['boundsENH']['max']
    if np.any(lo>[-5,20,6]) or np.any(hi<[-44,-45,-2]):return
    f=ROOT/'public'/r['uri'].lstrip('/');assert hashlib.sha256(f.read_bytes()).hexdigest()==r['sha256']
    m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh();m.apply_translation(pc(p));ms.append(m)
for r in idx['staticChunks']:add(r,r['originENH'])
for d in dyn['doors']:
    if d['visualAsset']:add(next(x['asset'] for x in idx['dynamicModels'] if x['model']==d['model']),d['openPlacementENH'])
m=trimesh.util.concatenate(ms)
def dist(o,d,L):
    o=np.array(o);d=np.array(d);out=np.full(len(o),np.inf)
    xyz,j,_=m.ray.intersects_location(o,d,multiple_hits=True)
    for p,k in zip(xyz,j):
        t=np.dot(p-o[k],d[k])
        if -.001<=t<=L:out[k]=min(out[k],t)
    return out
planes=np.array(col['planes']);brush=[]
for b in next(x['brushes'] for x in col['models'] if x['model']==0):
    q=planes[b['planes']];lo=np.full(3,-np.inf);hi=np.full(3,np.inf)
    for n,d in zip(q[:,:3],q[:,3]):
        j=int(np.argmax(abs(n)))
        if abs(abs(n[j])-1)<1e-6 and np.linalg.norm(np.delete(n,j))<1e-6:
            if n[j]>0:hi[j]=min(hi[j],d)
            else:lo[j]=max(lo[j],-d)
    if np.any(lo>[-5,20,6]) or np.any(hi<[-44,-45,-2]):continue
    brush.append((b['brush'],q,lo,hi))
def solid(p):
    blocked=np.zeros(len(p),bool)
    for id,q,lo,hi in brush:
        ii=np.flatnonzero(np.all(p>lo+.005,1)&np.all(p<hi-.005,1))
        if len(ii):blocked[ii[np.all(p[ii]@q[:,:3].T<q[:,3]-.005,1)]]=True
    return blocked
# 0.25m full body map near original airlock at deck H0.
E=np.arange(-35,-7.9,.25);N=np.arange(-23,3.01,.25)
p=np.array([[e,n,0] for n in N for e in E])
q=(p[:,None,:]+np.array([[e,n,h] for e,n in [(0,0),(-.28,0),(.28,0),(0,-.28),(0,.28)] for h in [.05,.5,1.,1.5,1.79]])).reshape(-1,3)
b=solid(q).reshape(len(p),-1).any(1)
q=(p[:,None,:]+np.array([[e,n,0] for e,n in [(0,0),(-.28,0),(.28,0),(0,-.28),(0,.28)]])).reshape(-1,3)
o=pc(q+[0,0,.22]);z=dist(o,np.tile([0,-1,0],(len(o),1)),.44);floor=(np.isfinite(z)&(abs(z-.22)<.04)).reshape(len(p),-1).all(1)
o=pc(q+[0,0,.035]);z=dist(o,np.tile([0,1,0],(len(o),1)),1.765);clear=(~np.isfinite(z)).reshape(len(p),-1).all(1)&~b
for j,n in enumerate(N):
    if j%2:continue
    print(f'{n:6.2f}', ''.join('F' if a and c else '.' if a else '#' for a,c in zip(clear.reshape(len(N),len(E))[j],floor.reshape(len(N),len(E))[j])),flush=True)
print('columns E=-35 step=.25; F=clear supported foot, .=clear unsupported, #=blocked')
for direction in [[-1,0,0],[0,1,0],[0,-1,0],[1,0,0]]:
    p=np.array([-18.5,-10,0]);o=pc(np.array([p+[0,0,h] for h in [.25,.95,1.7]]));v=np.tile(pc(direction),(3,1))
    print('from airlock direction',direction,'first visible hits',dist(o,v,40).tolist(),flush=True)
