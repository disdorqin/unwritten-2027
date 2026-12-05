"""Verify full-height conservative point-flight corridors against selected GLBs.
All near geometry loaded and transformed; actual vertex extrema, not metadata.
The C-composed chart is immutable. No sphere generator or gameplay mount."""
from pathlib import Path
import json,hashlib,sys
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
R=read(B/'registry-candidate.json');A=read(B/'activities-candidate.json')
seams=read(B/'d18-authored-site-seams-receipt.json');composed=read(B/'d18-c17-composed-route-receipt.json')
cache={}
for d in A['candidateLandings']:
    did=d['candidateDomain'];pad=np.array(d['candidateLandingENH'],float)
    if len(sys.argv)>1 and did not in sys.argv[1:]:continue
    s=next(r for r in seams['rows'] if r['candidate']==did)
    c=next(r for r in composed['rows'] if r['site']==did)
    # The actual raised markings at E=+/-4.94m forbid a 10m square.
    # 9m square stays inside both markings and the four corner posts.
    lo=pad+[-4.5,-4.5,.002];upper=pad+[4.5,4.5,30000]
    minimum=np.full(3,np.inf);maximum=np.full(3,-np.inf);count=tris=0;refs={}
    for id,p in R['placements'].items():
        if p['package']!=d['package']:continue
        a=R['assetDefinitions'][p['assetId']];t=p['compiledTransform'];uri=a['visual']['lods'][0]['uri']
        f=ROOT/'public'/uri.lstrip('/')
        if uri not in cache:
            assert sha(f)==R['resourceIndex'][uri]['sha256']
            m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh()
            cache[uri]=(np.asarray(m.vertices)[:,[0,2,1]]*[1,-1,1],m.faces)
        v,faces=cache[uri];q=t['rotation'];rot=trimesh.transformations.quaternion_matrix([q[3],*q[:3]])[:3,:3]
        v=(v*np.array(t['scale']))@rot.T+np.array(t['position'])
        # Reject even conservative triangle AABB intersections. No hole or
        # obstacle omitted just because the object is decorative.
        tri=v[faces];overlap=np.all(tri.max(axis=1)>=lo,axis=1)&np.all(tri.min(axis=1)<=upper,axis=1)
        assert not np.any(overlap),(did,id,'column obstruction',int(overlap.sum()))
        minimum=np.minimum(minimum,v.min(0));maximum=np.maximum(maximum,v.max(0))
        count+=1;tris+=len(faces);refs[uri]=R['resourceIndex'][uri]['sha256']
    # Wider high corridor stays above ALL local geometry, not just pad.
    # On a 500km body, radial projection of every point in either box
    # back onto ANY authored chart height lies within the chart square.
    highMin=float(maximum[2]+2);wideLo=[4,4,highMin];wideHi=[124,124,upper[2]]
    K=c['bodyFixedAnchorRadius'];terrainMin=min(float(minimum[2]),0);terrainMax=float(maximum[2])
    minRatio=(K+terrainMin)/(K+upper[2]);maxRatio=(K+terrainMax)/(K+min(lo[2],highMin))
    radialLow=64-60*maxRatio;radialHigh=64+60*maxRatio
    assert minRatio>0 and radialLow>0 and radialHigh<512,(did,radialLow,radialHigh)
    assert highMin<upper[2] and highMin>pad[2]
    print('D19_CORRIDOR '+json.dumps({'site':did,'sourceDigest':c['sourceDigest'],'meshHash':c['meshHash'],'padENH':pad.tolist(),'allSelectedNearPlacements':count,'allSelectedTriangles':tris,'actualMinENH':minimum.tolist(),'actualMaxENH':maximum.tolist(),'resourceHashes':refs,'narrow':{'min':lo.tolist(),'max':upper.tolist()},'wide':{'min':wideLo,'max':wideHi},'radialChartBoundsEN':[radialLow,radialHigh],'maxHeightRatio':maxRatio,'noTriangleOverlap':True,'candidateOnly':True,'mountAllowed':False}),flush=True)
