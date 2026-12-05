"""Audit four actual closed ship assemblies against six immutable charts.
Distinguish ship datum from pad foot anchor; conservative hover AABB
only. No gear, landing bridge, or new permissions invented."""
from pathlib import Path
import json,hashlib,sys,math
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
R=read(B/'registry-candidate.json');A=read(B/'activities-candidate.json')
station=read(B/'d10-stable-station-base.json');changes={v['id']:v for v in station['changes']}
hv=read(ROOT/'assets-source/world-v4/space/d09-hatch-mount/variant.json')
cache={}
def load(uri,expected):
    f=ROOT/'public'/uri.lstrip('/')
    if uri not in cache:
        assert sha(f)==expected
        m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh()
        cache[uri]=(np.asarray(m.vertices)[:,[0,2,1]]*[1,-1,1],np.asarray(m.faces))
    return cache[uri]
def transform(v,t):
    q=t['rotation'];r=trimesh.transformations.quaternion_matrix([q[3],*q[:3]])[:3,:3]
    return (v*np.array(t['scale']))@r.T+np.array(t['position'])
ships=[]
for role in ['interceptor','escort','expedition','transport-engineering']:
    packet=read(B/f'd10-stable-station-{role}.json')
    origin=np.array(R['placements']['port-'+role+'-exterior']['compiledTransform']['position'])
    allv=[];components=[]
    for id in packet['near']['placementIds']:
        if id=='port-dock-'+role:continue # station deck, NOT moving ship
        p=R['placements'].get(id)
        if id.endswith('d09-hinge-mount'):uri=hv['mountAsset']['uri'];t=changes[id]['transform']
        elif id.endswith('cabin-17'):uri=hv['sourceLeaf']['uri'];t=changes[id]['transform']
        else:
            a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri'];t=p['compiledTransform']
        h=packet['near']['resourceHashes']['public'+uri]
        v,faces=load(uri,h);v=transform(v,t)-origin;allv.append(v)
        components.append({'placement':id,'uri':uri,'sha256':h,'vertexCount':len(v),'triangleCount':len(faces),'minLocalENH':v.min(0).tolist(),'maxLocalENH':v.max(0).tolist()})
    assert len(components)==21
    v=np.concatenate(allv);mn=v.min(0);mx=v.max(0);radius=float(np.linalg.norm(v,axis=1).max())
    ships.append((role,v,mn,mx,radius,components))
for d in A['candidateLandings']:
    did=d['candidateDomain']
    if len(sys.argv)>1 and did not in sys.argv[1:]:continue
    corridor=read(B/f'd19-approach-{did}.json')
    src=ROOT/'assets-source/world-v4'/d['package'];idx=read(src/'index.json');grid=np.load(src/idx['heightGrid']['file'])
    assert sha(src/idx['heightGrid']['file'])==idx['heightGrid']['sha256'];assert grid.shape==(257,257)
    pad=np.array(d['candidateLandingENH'],float);rows=[]
    world=[]
    for id,p in R['placements'].items():
        if p['package']!=d['package']:continue
        a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri']
        v,f=load(uri,corridor['resourceHashes'][uri]);world.append((id,transform(v,p['compiledTransform'])[f]))
    assert len(world)==corridor['allSelectedNearPlacements']
    def ground(e,n):
        x=np.minimum(255,np.floor(e/2).astype(int));y=np.minimum(255,np.floor(n/2).astype(int));u=e/2-x;v=n/2-y
        a=grid[x,y];b=grid[x+1,y];c=grid[x+1,y+1];d=grid[x,y+1]
        return np.where(u>=v,a+u*(b-a)+v*(c-b),a+v*(d-a)+u*(c-d))
    for role,v,mn,mx,radius,components in ships:
        vv=v+pad;g=ground(vv[:,0],vv[:,1]);under=g-vv[:,2]
        # Existing foot-datum capture places actual ship vertices under
        # the unchanged authored ground; no need to infer from AABB.
        count=int(np.sum(under>.002));deep=float(under.max());assert count>0 and deep>.1
        # Explicit independent pose tolerance: +/-0.15m translation and
        # <=0.5 degree total angular error. Bound displacement by chord.
        rotMargin=2*radius*math.sin(math.radians(.5)/2);margin=.15+rotMargin
        low=pad[:2]+mn[:2]-margin;high=pad[:2]+mx[:2]+margin
        assert np.all(low>0) and np.all(high<512)
        ceiling=-math.inf;hits=[]
        for id,tri in world:
            overlaps=np.all(tri.max(1)[:,:2]>=low,1)&np.all(tri.min(1)[:,:2]<=high,1)
            if np.any(overlaps):
                z=float(tri[overlaps,:,2].max());ceiling=max(z,ceiling);hits.append({'placement':id,'triangleAabbCount':int(overlaps.sum()),'maxH':z})
        assert math.isfinite(ceiling)
        rootH=ceiling-mn[2]+margin+.25
        assert rootH+mn[2]-margin>=ceiling+.249999
        # Every local scene triangle whose horizontal bounds overlap the
        # expanded hull lies below the conservative swept box from hover
        # to 30m above pad. No station deck included in hull.
        assert rootH<pad[2]+30
        rows.append({'role':role,'shipDatumAtStationENH':R['placements']['port-'+role+'-exterior']['compiledTransform']['position'],'closedMovingPlacements':len(components),'actualVertexCount':len(v),'boundsLocalENH':[mn.tolist(),mx.tolist()],'boundingRadiusM':radius,'penetratingVerticesAtOldPointCapture':count,'deepestBelowTerrainM':deep,'oldPointCaptureRejected':True,'attitudeToleranceDegrees':.5,'translationToleranceM':.15,'rotationDisplacementM':rotMargin,'expandedFootprintEN':[low.tolist(),high.tolist()],'maxObstacleTopH':ceiling,'sweptHullMinH':rootH+mn[2]-margin,'safeHoverRootENH':[64,64,rootH],'hoverAbovePadM':rootH-pad[2],'nominalAftApronFloorGapM':rootH-pad[2],'clearanceMarginM':.25,'overlapSources':hits,'groundBoardingCertified':False,'landingGearCertified':False,'mountAllowed':False})
    print('D19_HULL '+json.dumps({'site':did,'siteSourceDigest':corridor['sourceDigest'],'siteMeshHash':corridor['meshHash'],'rows':rows,'candidateOnly':True,'mountAllowed':False,'scope':'fixed attitude conservative hover, actual GLB hull negative and local obstacle upper bound; no full hull flight, ground latch or ramp'}),flush=True)
if '--ships' in sys.argv:
    print('D19_SHIPS '+json.dumps([{'role':r,'boundsLocalENH':[mn.tolist(),mx.tolist()],'radiusM':rad,'components':cs} for r,v,mn,mx,rad,cs in ships]))
