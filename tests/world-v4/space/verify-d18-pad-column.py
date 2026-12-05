"""Verify bounded actual D landing-pad point-flight column from frozen GLBs.
Conservative triangle-AABB clearance (not hull clearance), exact pad top rays.
No runtime, dynamic permission, or geometry changes."""
from pathlib import Path
import json,hashlib,itertools
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def enh(v):return np.asarray(v)[...,[0,2,1]]*[1,-1,1]
def place(v,t):
    q=t['rotation'];R=trimesh.transformations.quaternion_matrix([q[3],*q[:3]])[:3,:3]
    return (v*np.array(t['scale']))@R.T+np.array(t['position'])
R=read(B/'registry-candidate.json');A=read(B/'activities-candidate.json')
for d in A['candidateLandings']:
    did=d['candidateDomain'];pad=np.array(d['candidateLandingENH'],float)
    lo=pad+[-1,-1,.002];hi=pad+[1,1,35]
    near=[];top=[]
    for id,p in R['placements'].items():
        if p['package']!=d['package']:continue
        a=R['assetDefinitions'][p['assetId']];t=p['compiledTransform']
        corners=place(np.array(list(itertools.product(*zip(a['visual']['bounds']['min'],a['visual']['bounds']['max'])))),t)
        if np.any(corners.max(0)<lo-[0,0,.1]) or np.any(corners.min(0)>hi):continue
        uri=a['visual']['lods'][0]['uri'];f=ROOT/'public'/uri.lstrip('/')
        assert sha(f)==R['resourceIndex'][uri]['sha256']
        m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh()
        m=trimesh.Trimesh(vertices=place(enh(m.vertices),t),faces=m.faces,process=False)
        tri=m.triangles;overlap=np.all(tri.max(axis=1)>=lo,axis=1)&np.all(tri.min(axis=1)<=hi,axis=1)
        assert not np.any(overlap),(did,id,'conservative column blocked',int(overlap.sum()))
        near.append({'placement':id,'sha256':sha(f),'triangles':len(tri)})
        if p['sourceInstanceId']=='landing-pad':
            side=ROOT/a['collision']['uri'];raw=read(side);assert raw['kind']=='pad'
            poly=np.array(raw['polygon'])+t['position'];assert np.allclose(poly[:,2],pad[2])
            assert np.all(poly.min(axis=0)[:2]<=lo[:2]) and np.all(poly.max(axis=0)[:2]>=hi[:2])
            o=np.array([pad+[x,y,.1] for x in np.linspace(-1,1,9) for y in np.linspace(-1,1,9)])
            dirs=np.tile([0,0,-1.],(len(o),1));z,j,_=m.ray.intersects_location(o,dirs,multiple_hits=True)
            hits=[max(z[j==i,2]) for i in range(len(o))]
            err=max(abs(np.array(hits)-pad[2]));assert err<.002
            top.append({'placement':id,'supportSha256':sha(side),'topRayCount':len(o),'maxTopErrorM':float(err)})
    assert len(top)==1 and len(near)>0
    print('D18_PAD '+json.dumps({'site':did,'padENH':pad.tolist(),'columnMinENH':lo.tolist(),'columnMaxENH':hi.tolist(),'actualNearMeshes':near,'actualPad':top[0],'conservativeOverlappingTriangles':0,'candidateOnly':True,'mountAllowed':False}),flush=True)
