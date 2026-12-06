"""Select a continuous exterior X01 facility-to-C17-ring spur over frozen
chart geometry. Conservative XY triangle envelopes, independent actual GLB
support and finite body clearance. No changes to chart or authoritative POI."""
from pathlib import Path
import json,hashlib,math
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
p=Path(__file__).with_name('verify-d12-selected-landings.py')
# Same source ray and transform convention, without re-running old surveys.
exec(compile(p.read_text(encoding='utf8').split("for d in act['candidateLandings']:")[0],str(p),'exec'))
d=next(d for d in act['candidateLandings'] if d['candidateDomain']=='candidate-x01')
src=ROOT/'assets-source/world-v4'/d['package'];idx=read(src/'index.json')
ring=read(B/'d18-ring-route-receipt.json')['rows'][0]['route']
corridor=read(B/'d19-approach-candidate-x01.json')
assert ring['sourceDigest']==corridor['sourceDigest'] and ring['meshHash']==corridor['meshHash']
end=np.array(ring['startENH'][:2]);anchor=np.array(idx['routes'][0]['pointsENH'][-1][:2]);junction=np.array([382.,256.])
assert np.allclose(anchor,[382,318.95])
near=[];cache={};hashes={};terrain=[];static=[]
for id,pp in R['placements'].items():
    if pp['package']!=d['package']:continue
    a=R['assetDefinitions'][pp['assetId']];uri=a['visual']['lods'][0]['uri'];f=ROOT/'public'/uri.lstrip('/')
    if uri not in cache:
        h=sha(f);assert h==corridor['resourceHashes'][uri];hashes[uri]=h
        m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh();cache[uri]=(enh(m.vertices),m.faces)
    v,faces=cache[uri];v=place(v,pp['compiledTransform']);m=trimesh.Trimesh(vertices=v,faces=faces,process=False)
    if pp['sourceInstanceId'].startswith('terrain-'):terrain.append((id,m))
    else:static.append((id,m))
    if np.any(v.max(0)[:2]<[380,237]) or np.any(v.min(0)[:2]>[512,320]):continue
    near.append((id,m,a['collision']['supportRequired']))
assert len(terrain)==64 and len(terrain)+len(static)==corridor['allSelectedNearPlacements']
# Entire east spur must be clear in XY: use whole mesh boxes, not merely
# discrete ray misses; no exception for rocks/water. The existing original
# facility approach is verified separately below with actual source rays.
def boxhits(a,b,margin=.40):
    out=[]
    for id,m in static:
        lo,hi=m.bounds[:,:2];lo=lo-margin;hi=hi+margin
        v=b-a;enter=0.;leave=1.
        for i in range(2):
            if abs(v[i])<1e-12:
                if not lo[i]<=a[i]<=hi[i]:enter=2.;break
            else:
                t0,t1=sorted([(lo[i]-a[i])/v[i],(hi[i]-a[i])/v[i]])
                enter=max(enter,t0);leave=min(leave,t1)
        if enter<=leave:out.append(id)
    return out
options=[('direct',[junction,end])]
for y in [254,250,246,242,238,258,262,266,270]:
    options.append((f'detour-{y}',[junction,np.array([420.,y]),np.array([480.,y]),end]))
rejected=[];choice=None
for name,pts in options:
    hits=sorted(set(x for a,b in zip(pts,pts[1:]) for x in boxhits(a,b)))
    if hits:rejected.append({'id':name,'hits':hits});continue
    L=sum(np.linalg.norm(b-a) for a,b in zip(pts,pts[1:]))
    if choice is None or L<choice[0]:choice=(float(L),name,pts)
assert choice,rejected
L,name,pts=choice;waypoints=[anchor,*pts]
# Original approach starts at the exact old exterior door anchor. Check
# entire newly connected path using actual GLB triangle rays, no height-grid
# interpolation and no assumed constant chart height.
centers=[]
for a,b in zip(waypoints,waypoints[1:]):
    n=math.ceil(np.linalg.norm(b-a)/.1)
    centers.extend([a+(b-a)*i/n for i in range(n)])
centers.append(end);xy=np.array(centers);N=len(xy)
offsets=np.array([[0,0],[-.27,0],[.27,0],[0,-.27],[0,.27]]+[[.27*math.cos(k*math.pi/4),.27*math.sin(k*math.pi/4)] for k in [1,3,5,7]])
q=np.concatenate([xy+o for o in offsets]);o=np.column_stack([q,np.full(len(q),50.)]);z=np.full(len(q),np.inf)
for id,m,s in near:
    if s:z=np.minimum(z,ray(m,o,np.tile([0.,0.,-1.],(len(o),1)),70))
assert np.isfinite(z).all(),q[~np.isfinite(z)][:5].tolist()
h=(o[:,2]-z).reshape(len(offsets),N);feet=h.max(axis=0);step=float(abs(np.diff(feet)).max());relief=float((h.max(axis=0)-h.min(axis=0)).max())
assert step<=.18 and relief<=.18,(step,relief)
head=np.column_stack([q,np.tile(feet,len(offsets))+.035])
for id,m,_ in near:
    hit=ray(m,head,np.tile([0.,0.,1.],(len(head),1)),1.765)
    assert not np.isfinite(hit).any(),(id,'head',head[np.isfinite(hit)][:5].tolist())
O=[];V=[];D=[];p=np.column_stack([xy,feet])
for direction in [p,p[::-1]]:
    for a,b in zip(direction,direction[1:]):
        delta=b-a;dist=np.linalg.norm(delta)
        for off in offsets:
            for ht in [.25,.95,1.65]:O.append(a+[*off,ht]);V.append(delta/dist);D.append(dist)
O,V,D=np.array(O),np.array(V),np.array(D)
for id,m,_ in near:
    hit=ray(m,O,V,D);assert not np.isfinite(hit).any(),(id,'sweep',O[np.isfinite(hit)][:5].tolist())
result={'site':d['candidateDomain'],'route':name,'waypointsEN':np.array(waypoints).tolist(),'lengthM':float(L+np.linalg.norm(anchor-junction)),'originalFacilityExteriorAnchorEN':anchor.tolist(),'ringStartENH':ring['startENH'],'supportSamples':len(q),'headChecks':len(head),'sweepChecks':len(O),'maxStepM':step,'maxFootprintReliefM':relief,'startFootENH':p[0].tolist(),'endFootENH':p[-1].tolist(),'nearActualMeshes':len(near),'allAuthoredMeshes':len(terrain)+len(static),'nonTerrainMeshes':len(static),'rejectedRoutes':rejected,'resourceCount':len(hashes),'resourceHashesDigest':hashlib.sha256(json.dumps(hashes,sort_keys=True,separators=(',',':')).encode()).hexdigest(),'sourceDigest':ring['sourceDigest'],'meshHash':ring['meshHash'],'sourceIndexSha256':sha(src/'index.json'),'candidateOnly':True,'mountAllowed':False,'scope':'actual authored exterior facility approach and chart spur to exact C17 ring anchor; no live host or room traversal'}
print('D18_X01_SPUR '+json.dumps(result,separators=(',',':')),flush=True)
