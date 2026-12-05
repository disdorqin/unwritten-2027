"""Select exact original visible floor triangles for the D08 support gap.
No generated floor vertices and no brush/mesh edits. Select only physical
upward floor triangles actually hit by the previously certified route."""
from pathlib import Path
import json,hashlib,math,sys
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/space/usstremor-v1';SP=B/'spatial-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
idx=read(B/'index.json');routes=read(SP/'upper-route-r2.json')
r=next(x for x in routes['routes'] if x['to']=='plant' and x.get('samples'))
pts=np.asarray(r['samples']);selected=[]
for k,p in enumerate(pts):
    if not (38.8<=p[0]<=40.2 and -35.1<=p[1]<=-30.5 and .32<=p[2]<=.72):continue
    d=pts[min(k+1,len(pts)-1)]-pts[max(0,k-1)];L=np.linalg.norm(d[:2]);assert L>1e-8
    s=np.array([-d[1],d[0],0])/L
    for x in [-.28,0,.28]:selected.append(p+s*x)
q=np.asarray(selected);lo=q.min(0)-[.03,.03,.25];hi=q.max(0)+[.03,.03,.25]
near=[];records=[]
for c in idx['staticChunks']:
    o=np.asarray(c['originENH'])
    if np.any(o+c['boundsENH']['min']>hi) or np.any(o+c['boundsENH']['max']<lo):continue
    p=ROOT/'public'/c['uri'].lstrip('/');assert sha(p)==c['sha256']
    mesh=trimesh.load(p,force='scene',process=False,skip_materials=True).to_mesh()
    T=enh(mesh.triangles)+o
    n=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]);l=np.linalg.norm(n,axis=1)
    good=(n[:,2]>.7*l)&(l>1e-9)&np.all(T.max(1)>=lo,axis=1)&np.all(T.min(1)<=hi,axis=1)
    for face in np.flatnonzero(good):near.append(T[face]);records.append((c,int(face)))
T=np.array(near);assert len(T)>0
used=set();missing=[];errors=[]
for p in q:
    x,y,h=p;v=T[:,1]-T[:,0];w=T[:,2]-T[:,0];d=p[:2]-T[:,0,:2]
    den=v[:,0]*w[:,1]-v[:,1]*w[:,0]
    u=np.divide(d[:,0]*w[:,1]-d[:,1]*w[:,0],den,out=np.full(len(T),-10.),where=abs(den)>1e-12)
    t=np.divide(v[:,0]*d[:,1]-v[:,1]*d[:,0],den,out=np.full(len(T),-10.),where=abs(den)>1e-12)
    z=T[:,0,2]+u*v[:,2]+t*w[:,2]
    ids=np.flatnonzero((u>=-1e-6)&(t>=-1e-6)&(u+t<=1+1e-6)&(abs(z-h)<=.18))
    if not len(ids):missing.append(p.tolist());continue
    k=int(ids[np.argmin(abs(z[ids]-h))]);used.add(k);errors.append(abs(float(z[k]-h)))
assert not missing,(len(missing),missing[:10])
meshes={}
for k in sorted(used):
    c,face=records[k];m=meshes.setdefault(c['id'],{'cellId':c['id'],'uri':c['uri'],'sha256':c['sha256'],'originENH':c['originENH'],'sourceFaces':[],'trianglesENH':[]})
    m['sourceFaces'].append(face);m['trianglesENH'].append(T[k].tolist())
rec={'schema':'uw.d.d08.plant-source-floor.v1','sourceBspSha256':idx['bspSha256'],'candidateOnly':True,'mountAllowed':False,'sourceFrame':'original Tremor ENH metres; no new geometry, original brush remains authoritative','sourceRoute':'upper-route-r2.json#airlock-to-plant','routeShoulderProbes':len(q),'maxDeviationFromSourceRouteM':max(errors),'sourceMeshes':list(meshes.values()),'sourceTriangleCount':len(used),'assemblyTranslationENH':[425,320,0],'selection':'only upward original physical source triangles hit by route/body-width probes; no clip subtraction'}
raw=json.dumps(rec,separators=(',',':'))
if len(sys.argv)>1:
    i=int(sys.argv[1]);print(raw[i:i+6000])
else:print(json.dumps({'summary':{k:v for k,v in rec.items() if k!='sourceMeshes'},'cells':[(x['cellId'],len(x['sourceFaces'])) for x in meshes.values()],'jsonLength':len(raw)}))
