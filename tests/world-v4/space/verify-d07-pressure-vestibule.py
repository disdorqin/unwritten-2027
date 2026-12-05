"""Two-stage actual vestibule geometry; each gate remains physically
closed while the other opens. No gameplay pressure state is created."""
from pathlib import Path
p=Path(__file__).with_name('verify-station-expedition-r3.py')
exec(compile(p.read_text(encoding='utf8').split('import sys\ncounts=[]')[0],str(p),'exec'))
import io,sys,copy,importlib
sys.path.insert(0,str(ROOT/'tools/asset-pipeline/import-source'))
gen=importlib.import_module('sky-space-d07-pressure-leaves')
G=D['pressureVestibule'];inner=G['innerPair'];outer=G['outerPair'];pairs=[inner,outer];allleaves=inner+outer
baseopens=copy.deepcopy(opens)
records={}
for s in ['left','right']:
    raw,r=gen.record(s);records[s]=r
    uri='/models/world-v4/space/d07-pressure-leaves/'+s+'.glb'
    f=ROOT/'public'/uri.lstrip('/')
    if f.exists():assert f.read_bytes()==raw;raw=f.read_bytes()
    m=trimesh.load(io.BytesIO(raw),file_type='glb',force='scene',process=False).to_mesh()
    cache[uri]=m
    original=A[I[inner[0]]['assetId']]
    a=copy.deepcopy(original);a['assetId']='uw.space.d07-pressure.'+s;a['visual']['lods']=[{'level':0,'uri':uri}];a['visual']['bounds']=r['boundsENH'];A[a['assetId']]=a
    for id in allleaves:
        if id.endswith(s):I[id]['assetId']=a['assetId']
def worldboxes(id,record,amount):
    t0=np.array(I[id]['transform']['position'])
    t1=np.array(baseopens[id]['position']);t=t0+(t1-t0)*amount
    for q in record['boxes']:
        c=t+q['centerENH'];d=np.array(q['sizeENH'])/2
        yield c-d,c+d
def vol(a,b):
    return float(np.prod(np.maximum(0,np.minimum(a[1],b[1])-np.maximum(a[0],b[0]))))
# Each pair may open/close together or asynchronously: movement away
# from center is monotone, so prove pair separation at both endpoints
# and all combinations of sampled movement. Exact authored solid boxes.
maxover=0.;cases=0
for a,b in pairs:
    for t in np.linspace(0,1,43):
        for u in np.linspace(0,1,43):
            maxover=max(maxover,max(vol(x,y) for x in worldboxes(a,records['left'],t) for y in worldboxes(b,records['right'],u)));cases+=1
assert maxover<1e-10,maxover
# Vertex sweeps of exact mesh components versus adjacent unchanged
# source frame mesh (the prior route checked only the endpoint poses).
motionRays=0;motionFailures=[]
for id in allleaves:
    i=I[id];m=mesh(i,i['transform']);a=np.array(i['transform']['position']);b=np.array(baseopens[id]['position']);d=pc((b-a)/np.linalg.norm(b-a));L=np.linalg.norm(b-a)
    o=m.vertices
    for key in ['expedition-outfit-airlock','port-connector']:
        z=ray(mesh(I[key],I[key]['transform']),o,np.tile(d,(len(o),1)),L)
        motionRays+=len(o)
        if np.isfinite(z).any():motionFailures.append((id,key,int(np.isfinite(z).sum())))
assert not motionFailures,motionFailures
def closed_gate(pair):
    meshes=[mesh(I[id],I[id]['transform']) for id in pair]
    x=I[pair[0]]['transform']['position'][0]
    pts=np.array([[x-.6,n,h] for n in np.linspace(-1.84,1.84,185) for h in np.linspace(-5.94,-3.47,21)])
    o=pc(pts);d=np.tile(pc([1,0,0]),(len(o),1));z=np.full(len(o),np.inf)
    for m in meshes:z=np.minimum(z,ray(m,o,d,1.2))
    assert np.isfinite(z).all(),(pair,pts[~np.isfinite(z)][:8].tolist())
    return len(pts)
closedRays=sum(closed_gate(p) for p in pairs)
# Inner-to-mid with outer closed, mid-to-outer with inner closed.
# Reversed physical routes use identical staged poses, never both open.
counts=[]
for name,pair,blocked,points in [('inner',inner,outer,[[63,0,-6],[70.29,0,-6]]),('outer',outer,inner,[[70.29,0,-6],[78,0,-6]])]:
    opens.clear();opens.update({id:baseopens[id] for id in pair})
    assert not any(id in opens for id in blocked)
    for rev in [False,True]:counts.append(verify({'id':'pressure-'+name,'pointsENH':points},rev))
    # Closed opposite pair remains represented in the same assembly.
    assert closed_gate(blocked)>0
print('D07_PRESSURE '+json.dumps({'pairPoseCombinations':cases,'maxSolidOverlapM3':maxover,'motionVertexRays':motionRays,'closedRays':closedRays,'stagedFloorHeadPairs':sum(x[0] for x in counts),'stagedSweepRays':sum(x[1] for x in counts),'directions':2,'bothOpenUsed':False,'pressureAuthority':None,'mountAllowed':False}),flush=True)
