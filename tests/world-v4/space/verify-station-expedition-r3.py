"""Read back actual new station wing, previous 12 rooms/stairs and rigid
fleet selection. Test all 7 new routes both directions and full stair joins."""
from pathlib import Path
import json,numpy as np,trimesh,math,hashlib,struct,itertools
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/space'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(a):return np.asarray(a)[...,[0,2,1]]*[1,1,-1]
def enh(a):return np.asarray(a)[...,[0,2,1]]*[1,-1,1]
A={};I={};D=read(B/'weiyang-expedition-r3/index.json');S=read(B/'weiyang-service-r2/index.json')
opens={**S['openLeafPoses'],**D['openLeafPoses']}
for name in ['weiyang-service-r2','weiyang-expedition-r3']:
    for f in (B/name).glob('*.chunk.json'):
        c=read(f)
        for a in c['assets']:
            if a['assetId'] in A:assert A[a['assetId']]==a
            A[a['assetId']]=a
        for i in c['instances']:
            assert i['instanceId'] not in I
            I[i['instanceId']]=i
for rr in read(B/'weiyang-expedition-r3/asset-stats.json').values():
    for r in rr:
        f=ROOT/'public'/r['uri'].lstrip('/');assert hashlib.sha256(f.read_bytes()).hexdigest()==r['sha256']
cache={}
def mat(i,pose=None):
    t=pose if pose is not None else opens.get(i['instanceId'],i['transform']);q=t['rotation']
    m=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    m[:3,:3]@=np.diag(t['scale']);m[:3,3]=pc(t['position']);return m
def bounds(i):
    b=A[i['assetId']]['visual']['bounds'];p=np.array(list(itertools.product(*zip(b['min'],b['max']))))
    v=enh(trimesh.transform_points(pc(p),mat(i)));return v.min(0),v.max(0)
def mesh(i,pose=None):
    a=A[i['assetId']];uri=a['visual']['lods'][0]['uri']
    if uri not in cache:cache[uri]=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
    m=cache[uri].copy();m.apply_transform(mat(i,pose));return m
def ray(m,o,d,L):
    L=np.broadcast_to(L,(len(o),));end=o+d*L[:,None];lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1));out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];t=np.dot(p-o[k],d[k])
            if -.001<=t<=L[k]+.001:out[k]=min(out[k],max(0,t))
    return out
def verify(r,reverse=False):
    pts=np.array(r['pointsENH'],float)
    if reverse:pts=pts[::-1].copy()
    p=[];s=[]
    for j,(a,b) in enumerate(zip(pts,pts[1:])):
        d=b-a;L=np.linalg.norm(d[:2]);N=max(1,math.ceil(L/.10));side=np.array([-d[1],d[0],0])/max(L,1e-8)
        for k in range(N+1):
            if j and k==0:continue
            p.append(a+d*k/N);s.append(side)
    p=np.array(p);s=np.array(s);q=np.concatenate([p+s*t for t in [-.28,0,.28]])
    lo=q.min(0)-[.3,.3,.4];hi=q.max(0)+[.3,.3,2]
    ms=[]
    for i in I.values():
        a,b=bounds(i)
        if np.any(a>hi) or np.any(b<lo):continue
        ms.append((i['instanceId'],mesh(i),A[i['assetId']]['collision']['supportRequired']))
    o=pc(q+[0,0,.24]);v=np.tile([0,-1,0],(len(o),1));z=np.full(len(o),np.inf)
    for id,m,sup in ms:
        if sup:z=np.minimum(z,ray(m,o,v,.48))
    bad=np.flatnonzero(~np.isfinite(z));assert not len(bad),(r['id'],reverse,'floor',q[bad[:8]].tolist())
    foot=q.copy();foot[:,2]=o[:,1]-z
    h=foot[:,2].reshape(3,-1);assert np.max(abs(h-h[1]))<.20,(r['id'],'relief')
    o=pc(foot+[0,0,.035]);v=np.tile([0,1,0],(len(o),1))
    for id,m,_ in ms:
        z=ray(m,o,v,1.765);bad=np.flatnonzero(np.isfinite(z));assert not len(bad),(r['id'],reverse,id,'head',foot[bad[:8]].tolist())
    p[:,2]=h[1];O=[];V=[];L=[]
    for k,(a,b) in enumerate(zip(p,p[1:])):
        d=b-a;dl=np.linalg.norm(d);assert abs(d[2])<=.221,(r['id'],a,b)
        if dl<1e-8:continue
        for x in [-.28,0,.28]:
            for y in [.25,.95,1.7]:
                O.append(pc(a+s[k]*x+[0,0,y]));V.append(pc(d/dl));L.append(dl)
    O,V,L=np.array(O),np.array(V),np.array(L)
    for id,m,_ in ms:
        z=ray(m,O,V,L);bad=np.flatnonzero(np.isfinite(z));assert not len(bad),(r['id'],reverse,id,'sweep',enh(O[bad[:8]]).tolist())
    print('PASS',r['id'],'reverse' if reverse else 'out',len(q),'floor/head',len(O),'sweeps',flush=True)
    return len(q),len(O)
import sys
counts=[]
for r in [*D['routes'],*D['stairRoutes']]:
    if len(sys.argv)>1 and r['id'] not in sys.argv[1:]:continue
    for rev in [False,True]:counts.append(verify(r,rev))
# Closed leaf must stop an actual body-height movement across doorway.
for r in D['airlockLeaves']:
    i=I[r['id']];m=mesh(i,i['transform']);p=np.array(r['closedENH']);o=pc(np.array([[p[0]-.54,p[1],-5.2],[p[0]-.54,p[1],-4.8]]));v=np.tile([1,0,0],(len(o),1))
    assert np.isfinite(ray(m,o,v,1.0)).all()
    # Exact linear motion through the source frame, not inside it.
    a=np.array(r['closedENH']);b=np.array(r['openENH']);vv=enh(m.vertices);o=pc(vv);direction=pc((b-a)/np.linalg.norm(b-a))
    for key in ['expedition-outfit-airlock','port-connector']:
        other=mesh(I[key]);assert not np.isfinite(ray(other,o,np.tile(direction,(len(o),1)),np.linalg.norm(b-a))).any(),(r['id'],key,'door sweep')
# Actual GLB transparent material (not just blue opaque face colors).
f=ROOT/'public/models/world-v4/space/weiyang-expedition-r3/observation-glass.glb';b=f.read_bytes();l=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+l])
assert any(x.get('alphaMode')=='BLEND' and x['pbrMetallicRoughness']['baseColorFactor'][3]<.5 for x in j['materials'])
print('PASS new wing, port and real stairs:',np.sum(counts,axis=0).tolist(),'floor/head pairs and sweeps;',len(D['airlockLeaves']),'closed leaf blockers; actual alpha glazing',flush=True)
