"""D12 selected R5 geometry: join actual pad, authored facility routes,
and separate 16m candidate return strip; preserve legacy ENH. No mount."""
from pathlib import Path
import json,hashlib,math,itertools,sys
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def enh(v):return np.asarray(v)[...,[0,2,1]]*[1,-1,1]
def place(v,t):
    q=t['rotation'];R=trimesh.transformations.quaternion_matrix([q[3],*q[:3]])[:3,:3]
    return (v*np.array(t['scale']))@R.T+np.array(t['position'])
def ray(m,o,d,L):
    L=np.broadcast_to(L,(len(o),));end=o+d*L[:,None];lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1));out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];v=np.dot(p-o[k],d[k])
            if -.001<=v<=L[k]+.001:out[k]=min(out[k],max(0,v))
    return out
R=read(B/'registry-candidate.json');act=read(B/'activities-candidate.json')
old=read(B/'r6-old-return-receipt.json');strip=read(B/'r6-candidate-return-strip.json')
oldBy={r['domain']:r for r in old['results']};newBy={r['candidateDomain']:r for r in strip['rows']}
for d in act['candidateLandings']:
    did=d['candidateDomain']
    if len(sys.argv)>1 and did not in sys.argv[1:]:continue
    src=ROOT/'assets-source/world-v4'/d['package'];idx=read(src/'index.json');pad=np.array(d['candidateLandingENH'])
    assert not d['approved'] and idx['registry'].startswith('unregistered')
    assert np.allclose(idx['landingCandidateENH'],pad)
    assert sha(src/idx['heightGrid']['file'])==idx['heightGrid']['sha256']
    base=idx['routes'];route=next(r for r in base if r['id']=='outdoor-0')['pointsENH'];interior=next(r for r in base if r['id']=='facility-interior')['pointsENH']
    assert np.allclose(route[-1],interior[0]);assert np.allclose(route[0][:2],pad[:2])
    walk=route+interior[1:];ret=newBy[did]['candidateAtOldReturnLocalENH']
    paths={'pad-facility-interior':walk,'facility-pad-return-strip':walk[::-1]+[ret]}
    chosen=next(k for k in idx['openLeafPoses'] if k.startswith('facility-'))
    po=idx['openLeafPoses'][chosen];orig=R['placements'][chosen] if chosen in R['placements'] and R['placements'][chosen]['package']==d['package'] else next(v for v in R['placements'].values() if v['package']==d['package'] and v['sourceInstanceId']==chosen)
    def mesh(p,t=None):
        a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri'];f=ROOT/'public'/uri.lstrip('/')
        assert sha(f)==R['resourceIndex'][uri]['sha256'];m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh()
        return trimesh.Trimesh(vertices=place(enh(m.vertices),t or p['compiledTransform']),faces=m.faces,process=False)
    def normalize(p):
        return {'position':p['position'],'rotation':[p['rotation'][0],-p['rotation'][2],p['rotation'][1],p['rotation'][3]],'scale':[p['scale'][0],p['scale'][2],p['scale'][1]]}
    # exact old closed leaf independently, no other source doors open.
    closed=mesh(orig);openT=normalize(po)
    a,b=np.array(interior[0]),np.array(interior[1]);v=b-a;v[2]=0;L=np.linalg.norm(v);v/=L;side=np.array([-v[1],v[0],0])
    oo=np.array([a+side*x+[0,0,h] for x in [-.28,0,.28] for h in [.35,.95,1.65]])
    assert np.isfinite(ray(closed,oo,np.tile(v,(len(oo),1)),L)).all(),(did,'closed leaf')
    opened=mesh(orig,openT);assert not np.isfinite(ray(opened,oo,np.tile(v,(len(oo),1)),L)).any(),(did,'open leaf')
    allpts=np.concatenate([np.asarray(x) for x in paths.values()]);lo=allpts.min(0)-[1,1,1];hi=allpts.max(0)+[1,1,2.3]
    near=[]
    for id,p in R['placements'].items():
        if p['package']!=d['package']:continue
        aa=R['assetDefinitions'][p['assetId']];t=openT if p['sourceInstanceId']==chosen else p['compiledTransform']
        corners=place(np.array(list(itertools.product(*zip(aa['visual']['bounds']['min'],aa['visual']['bounds']['max'])))),t)
        if np.any(corners.max(0)<lo) or np.any(corners.min(0)>hi):continue
        near.append((id,mesh(p,t),aa['collision']['supportRequired']))
    reports=[]
    for name,pts in paths.items():
        center=[];sides=[]
        for j,(a,b) in enumerate(zip(pts,pts[1:])):
            a,b=np.array(a,float),np.array(b,float);delta=b-a;L=np.linalg.norm(delta[:2]);assert L>1e-8
            step=.1 if j==len(pts)-2 or np.linalg.norm(delta)<14 else .5
            steps=math.ceil(L/step);s=np.array([-delta[1],delta[0],0])/L
            for k in range(steps+1):
                if j and not k:continue
                center.append(a+delta*k/steps);sides.append(s)
        p=np.array(center);s=np.array(sides);q=np.concatenate([p+s*t for t in [-.28,0,.28]])
        o=q+[0,0,.35];v=np.tile([0.,0.,-1.],(len(q),1));z=np.full(len(q),np.inf)
        for id,m,sup in near:
            if sup:z=np.minimum(z,ray(m,o,v,.75))
        assert np.isfinite(z).all(),(did,name,'floor',q[~np.isfinite(z)][:8].tolist())
        foot=o.copy();foot[:,2]-=z;hh=foot[:,2].reshape(3,-1);relief=float(abs(hh-hh[1]).max())
        assert relief<=.20,(did,name,'relief',relief)
        o=foot+[0,0,.035];v=np.tile([0.,0.,1.],(len(o),1))
        for id,m,_ in near:
            hit=ray(m,o,v,1.765);assert not np.isfinite(hit).any(),(did,name,id,'head',foot[np.isfinite(hit)][:8].tolist())
        maxStep=float(abs(np.diff(hh[1])).max());assert maxStep<=.22,(did,name,maxStep)
        p[:,2]=hh[1];O=[];V=[];L=[]
        for k,(a,b) in enumerate(zip(p,p[1:])):
            delta=b-a;dist=np.linalg.norm(delta)
            for x in [-.28,0,.28]:
                for h in [.22,.95,1.7]:O.append(a+s[k]*x+[0,0,h]);V.append(delta/dist);L.append(dist)
        O,V,L=np.array(O),np.array(V),np.array(L)
        for id,m,_ in near:
            hit=ray(m,O,V,L);assert not np.isfinite(hit).any(),(did,name,id,'sweep',O[np.isfinite(hit)][:8].tolist())
        reports.append({'id':name,'routeLengthM':float(sum(math.dist(a,b) for a,b in zip(pts,pts[1:]))),'floorHeadPairs':len(q),'sweepRays':len(O),'maxStepM':maxStep,'maxShoulderDeltaM':relief,'startActualENH':p[0].tolist(),'endActualENH':p[-1].tolist()})
    oldr=oldBy[d['oldReferenceDomain']]
    result={'candidateDomain':did,'oldDomain':d['oldReferenceDomain'],'oldEntryLocalENH':oldr['oldEntryLocalENH'],'oldReturnLocalENH':oldr['oldReturnLocalENH'],'oldOriginEN':d['oldOriginEN'],'sourceIndexSha256':sha(src/'index.json'),'gridSha256':idx['heightGrid']['sha256'],'facilityDoor':chosen,'closedRays':len(oo),'openRays':len(oo),'nearActualMeshCount':len(near),'paths':reports,'separateNewReturnENH':ret,'oldReturnUnchanged':True,'otherDoorsClosed':True,'mountAllowed':False}
    print('D12_ROUTE '+json.dumps(result),flush=True)
