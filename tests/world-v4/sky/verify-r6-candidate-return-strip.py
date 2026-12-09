"""Candidate-local 16m connection from new pad to old EN coordinates.
Exact selected near GLBs, no replacement of legacy height/return authority.
"""
from pathlib import Path
import json,hashlib,math,itertools
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def enh(v):return np.asarray(v)[...,[0,2,1]]*[1,-1,1]
def place(v,t):
    q=t['rotation'];R=trimesh.transformations.quaternion_matrix([q[3],*q[:3]])[:3,:3]
    return (v*np.array(t['scale']))@R.T+np.array(t['position'])
def ray(m,o,d,L):
    end=o+d*L[:,None];lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1));out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];dist=np.dot(p-o[k],d[k])
            if -.001<=dist<=L[k]+.001:out[k]=min(out[k],max(0,dist))
    return out
r=read(B/'registry-candidate.json');a=read(B/'activities-candidate.json');old=read(B/'r6-old-return-receipt.json')
oldBy={x['domain']:x for x in old['results']};rows=[]
for d in a['candidateLandings']:
    p0=np.array(d['candidateLandingENH']);assert np.allclose(p0[:2],[64,64])
    h=p0[2];near=[]
    for iid,p in r['placements'].items():
        if p['package']!=d['package']:continue
        asset=r['assetDefinitions'][p['assetId']];bounds=asset['visual']['bounds'];corners=place(np.array(list(itertools.product(*zip(bounds['min'],bounds['max'])))),p['compiledTransform'])
        lo,hi=corners.min(0),corners.max(0)
        if np.any(hi<np.array([63,62,h-.5])) or np.any(lo>np.array([81,66,h+2.2])):continue
        uri=asset['visual']['lods'][0]['uri'];f=ROOT/'public'/uri.lstrip('/')
        assert sha(f)==r['resourceIndex'][uri]['sha256']
        m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh()
        mesh=trimesh.Trimesh(vertices=place(enh(m.vertices),p['compiledTransform']),faces=m.faces,process=False)
        s=r['sidecarIndex'][p['assetId']]
        support=s['kind'] in ['exact-triangulated-heightfield','pad']
        near.append((iid,mesh,support))
    assert near
    e=np.linspace(64,80,161);q=np.array([[x,64+off,h] for off in [-.28,0,.28] for x in e])
    o=q+[0,0,.35];v=np.tile([0.,0.,-1.],(len(q),1));L=np.full(len(q),.8)
    supports=np.full(len(q),np.inf)
    for iid,m,s in near:
        if s:supports=np.minimum(supports,ray(m,o,v,L))
    assert np.isfinite(supports).all(),d['candidateDomain']
    foot=o.copy();foot[:,2]-=supports;hh=foot[:,2].reshape(3,-1)
    o=foot+[0,0,.035];v=np.tile([0.,0.,1.],(len(o),1));L=np.full(len(o),1.665)
    head=[]
    for iid,m,s in near:
        hit=ray(m,o,v,L)
        if np.isfinite(hit).any():head.append(dict(id=iid,hits=int(np.isfinite(hit).sum())))
    # Body sweeps in both directions across original near geometry.
    O=[];V=[];L=[]
    for reverse in [False,True]:
        f=foot.reshape(3,-1,3)
        if reverse:f=f[:,::-1,:]
        for i in range(160):
            for x in range(3):
                start=f[x,i].copy();end=f[x,i+1];start[2]=max(start[2],end[2])
                direction=np.r_[end[:2]-start[:2],0.];dist=np.linalg.norm(direction);direction/=dist
                for dh in [.24,.95,1.65]:
                    O.append(start+[0,0,dh]);V.append(direction);L.append(dist)
    O,V,L=np.array(O),np.array(V),np.array(L)
    sweeps=[]
    for iid,m,s in near:
        hit=ray(m,O,V,L)
        if np.isfinite(hit).any():sweeps.append(dict(id=iid,hits=int(np.isfinite(hit).sum())))
    oldH=oldBy[d['oldReferenceDomain']]['oldReturnLocalENH'][2]
    row=dict(candidateDomain=d['candidateDomain'],oldDomain=d['oldReferenceDomain'],candidatePadH=float(hh[1,0]),candidateAtOldReturnLocalENH=[80,64,float(hh[1,-1])],oldCanonicalReturnH=oldH,heightDifferenceM=float(oldH-hh[1,-1]),supportSamples=len(q),headSamples=len(q),sweepRays=len(O),maxAdjacentStepM=float(np.max(np.abs(np.diff(hh,axis=1)))),maxShoulderDifferenceM=float(np.max(np.abs(hh-hh[1]))),nearSourcePlacements=[x[0] for x in near],headHits=head,sweepHits=sweeps,oldReturnReplacementAllowed=False,passGeometry=bool(not head and not sweeps and np.max(np.abs(np.diff(hh,axis=1)))<=.22))
    rows.append(row);print('ROW '+json.dumps(row),flush=True)
assert len(rows)==6
print('R6_CANDIDATE_RETURN '+json.dumps(dict(candidateOnly=True,mountAllowed=False,registrySha256=sha(B/'registry-candidate.json'),oldReceiptSha256=sha(B/'r6-old-return-receipt.json'),rows=rows,scope='16m candidate-local geometry only; actual old canonical return remains separate, height differences prohibit direct replacement. No portal/authority or live movement.')),flush=True)
