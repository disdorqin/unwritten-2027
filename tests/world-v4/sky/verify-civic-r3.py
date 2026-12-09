"""Civic paths tested against actual selected original/new mesh data.
No runtime or network. Tread rises and near/far support identical."""
from pathlib import Path
import numpy as np,trimesh,json,hashlib,math
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/sky'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(a):return np.asarray(a)[...,[0,2,1]]*[1,1,-1]
def enh(a):return np.asarray(a)[...,[0,2,1]]*[1,-1,1]
D=read(B/'civic-r3/index.json');A={};I={}
for name in ['main-island-r2','residential-island-main-link-v2','civic-r3']:
    for f in (B/name).glob('*.chunk.json'):
        c=read(f)
        for a in c['assets']:A[a['assetId']]=a
        for i in c['instances']:I[i['instanceId']]=i
cache={}
def bounds(i):
    a=A[i['assetId']];t=i['transform'];b=a['visual']['bounds']
    from itertools import product
    p=np.array(list(product(*zip(b['min'],b['max']))));q=t['rotation']
    mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale']);mat[:3,3]=pc(t['position'])
    x=enh(trimesh.transform_points(pc(p),mat));return x.min(0),x.max(0)
def mesh(i,level=0):
    a=A[i['assetId']];r=a['visual']['lods'][min(level,len(a['visual']['lods'])-1)];uri=r['uri']
    if uri not in cache:cache[uri]=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
    m=cache[uri].copy();t=i['transform'];q=t['rotation'];mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale']);mat[:3,3]=pc(t['position']);m.apply_transform(mat);return m
def rays(m,o,d,L):
    L=np.broadcast_to(L,(len(o),));end=o+d*L[:,None];lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1));out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];t=np.dot(p-o[k],d[k])
            if -.001<=t<=L[k]+.001:out[k]=min(out[k],max(0,t))
    return out
for r in D['routes']:
    pts=np.array(r['pointsENH'],float);p=[];s=[]
    for j,(a,b) in enumerate(zip(pts,pts[1:])):
        d=b-a;L=np.linalg.norm(d[:2]);N=max(1,math.ceil(L/.10));side=np.array([-d[1],d[0],0])/max(L,1e-8)
        for k in range(N+1):
            if j and k==0:continue
            p.append(a+d*k/N);s.append(side)
    p=np.array(p);s=np.array(s);q=np.concatenate([p+s*t for t in [-.28,0,.28]])
    lo=q.min(0)-[.3,.3,.4];hi=q.max(0)+[.3,.3,2]
    chosen=[]
    for i in I.values():
        a,b=bounds(i)
        if np.any(a>hi) or np.any(b<lo):continue
        chosen.append(i)
    print('check',r['id'],len(chosen),'near meshes',flush=True)
    for level in [0,1]:
        ms=[(i['instanceId'],mesh(i,level if i['instanceId'] in {x['id'] for x in D['features']} else 0)) for i in chosen]
        o=pc(q+[0,0,.22]);v=np.tile([0,-1,0],(len(o),1));z=np.full(len(o),np.inf)
        for id,m in ms:z=np.minimum(z,rays(m,o,v,.44))
        bad=np.flatnonzero(~np.isfinite(z));assert not len(bad),(r['id'],level,'floor',q[bad[:8]].tolist())
        foot=q.copy();foot[:,2]=o[:,1]-z
        assert np.max(abs(foot[:,2]-q[:,2]))<=.221
        f=foot[:,2].reshape(3,-1);assert np.max(abs(f-f[1]))<.20
        o=pc(foot+[0,0,.035]);v=np.tile([0,1,0],(len(o),1))
        for id,m in ms:
            z=rays(m,o,v,1.765);bad=np.flatnonzero(np.isfinite(z));assert not len(bad),(r['id'],level,id,'head',foot[bad[:8]].tolist())
        # Short motion sweeps at three heights and both sides.
        p[:,2]=f[1];O=[];V=[];L=[]
        for k,(a,b) in enumerate(zip(p,p[1:])):
            d=b-a;dl=np.linalg.norm(d)
            assert abs(d[2])<=.221,(r['id'],a,b)
            if dl<1e-8:continue
            for x in [-.28,0,.28]:
                for y in [.25,.95,1.7]:
                    O.append(pc(a+s[k]*x+[0,0,y]));V.append(pc(d/dl));L.append(dl)
        O,V,L=np.array(O),np.array(V),np.array(L)
        for id,m in ms:
            z=rays(m,O,V,L);bad=np.flatnonzero(np.isfinite(z));assert not len(bad),(r['id'],level,id,'sweep',enh(O[bad[:8]]).tolist())
        print('PASS',r['id'],'LOD',level,len(q),'support/head pairs',len(O),'sweep rays',flush=True)
