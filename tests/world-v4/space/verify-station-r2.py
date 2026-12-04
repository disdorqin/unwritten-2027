"""Read back real station assets; verify 12 door-open routes and all switchback treads."""
from pathlib import Path
import numpy as np,trimesh,json,hashlib,math
ROOT=Path(__file__).resolve().parents[3]
BASE=ROOT/'assets-source/world-v4/space'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(a):return np.asarray(a)[...,[0,2,1]]*[1,1,-1]
def mesh(i,a,cache):
    uri=a['visual']['lods'][0]['uri']
    if uri not in cache:cache[uri]=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
    m=cache[uri].copy();t=i['transform'];q=t['rotation'];mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale']);mat[:3,3]=pc(t['position']);m.apply_transform(mat);return m
def ray(m,o,d,L):
    end=o+d*L;lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1));out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];t=np.dot(p-o[k],d[k])
            if -.001<=t<=L+.001:out[k]=min(out[k],max(0,t))
    return out
def loadpack(name):
    p=BASE/name;x=read(p/'index.json');assets={};items=[]
    for f in x['chunks']:
        c=read(p/f);items+=c['instances']
        for a in c['assets']:assets[a['assetId']]=a
    for r in read(p/'asset-stats.json').values():
        for a in r:assert hashlib.sha256((ROOT/'public'/a['uri'].lstrip('/')).read_bytes()).hexdigest()==a['sha256']
    return x,assets,items
t,a,i=loadpack('weiyang-tremor-r2')
assert t['wholeSourceCells']==40 and len(t['invisibleBrushModels'])==2 and t['sourceModelCount']==21
assert len([x for x in i if x['instanceId'].startswith('cell-')])==40
assert not any(x['instanceId'] in t['rejectedAdapters'] for x in i)
assert len(t['selectedAdapters'])==5
print('PASS whole source',len(i),'visual instances; invisible collision models retained; five selected adapters',flush=True)
t,a,items=loadpack('weiyang-service-r2');assert len(t['rooms'])==12
cache={};ms=[]
for i in items:
    if i['instanceId'] in t['openLeafPoses']:i['transform']=t['openLeafPoses'][i['instanceId']]
    asset=a[i['assetId']];ms.append((i['instanceId'],mesh(i,asset,cache),asset['collision']['supportRequired']))
qs=[];labels=[]
for r in t['routes']:
    pts=np.array(r['pointsENH'],float)
    for x,y in zip(pts,pts[1:]):
        v=y-x;n=np.linalg.norm(v);side=np.array([-v[1],v[0],0])/n
        for k in range(max(1,math.ceil(n/.18))+1):
            for dx in [-.28,0,.28]:qs.append(x+v*k/max(1,math.ceil(n/.18))+side*dx);labels.append(r['id'])
qs=np.array(qs);o=pc(qs+[0,0,.32]);d=np.tile([0,-1,0],(len(o),1));floor=np.full(len(o),np.inf)
for _,m,s in ms:
    if s:floor=np.minimum(floor,ray(m,o,d,.62))
bad=np.flatnonzero(~np.isfinite(floor));assert not len(bad),('missing',[(labels[k],qs[k].tolist()) for k in bad[:10]])
foot=qs.copy();foot[:,2]=o[:,1]-floor
o=pc(foot+[0,0,.035]);d=np.tile([0,1,0],(len(o),1));best=np.full(len(o),np.inf);owner=np.full(len(o),'',object)
for id,m,_ in ms:
    z=ray(m,o,d,1.765);k=z<best;best[k]=z[k];owner[k]=id
bad=np.flatnonzero(np.isfinite(best));assert not len(bad),('clearance',[(labels[k],foot[k].tolist(),owner[k]) for k in bad[:10]])
st=np.array(t['stairTreadProbesENH']);o=pc(st+[0,0,.12]);d=np.tile([0,-1,0],(len(o),1));best=np.full(len(o),np.inf)
for id,m,s in ms:
    if id.startswith('stairs-'):best=np.minimum(best,ray(m,o,d,.24))
assert np.max(abs(best-.12))<.002
o=pc(st+[0,0,.035]);d=np.tile([0,1,0],(len(o),1));best=np.full(len(o),np.inf)
for id,m,s in ms:best=np.minimum(best,ray(m,o,d,1.765))
assert not np.isfinite(best).any()
print('PASS 12 door-open physical routes',len(qs),'floor/head pairs;',len(st),'real tread support/head probes; no runtime or old-core link claim',flush=True)
