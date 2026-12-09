"""Check C17 ring route against all selected actual authored non-terrain GLBs.
Conservative union box with pedestrian footprint/headroom. No inferred
walkability from visual water; check water meshes like other obstructions.
Native water convention is not a water runtime proof."""
from pathlib import Path
import json,hashlib
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
R=read(B/'registry-candidate.json');A=read(B/'activities-candidate.json')
ring=read(B/'d18-ring-route-receipt.json');cache={}
for d in A['candidateLandings']:
    did=d['candidateDomain'];rec=next(r for r in ring['rows'] if r['site']==did);route=rec['route']
    corridor=read(B/f'd19-approach-{did}.json')
    assert route['sourceDigest']==corridor['sourceDigest'] and route['meshHash']==corridor['meshHash']
    lo=np.array(route['actualSampleBoundsENH']['min'])-[.3,.3,.18]
    hi=np.array(route['actualSampleBoundsENH']['max'])+[.3,.3,1.8]
    count=tris=terrain=0;overlap=[];water=[]
    for id,p in R['placements'].items():
        if p['package']!=d['package']:continue
        a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri']
        if p['sourceInstanceId'].startswith('terrain-'):
            terrain+=1;continue # C17 exact selected surface already sampled
        f=ROOT/'public'/uri.lstrip('/')
        if uri not in cache:
            assert sha(f)==corridor['resourceHashes'][uri]
            m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh()
            cache[uri]=(np.asarray(m.vertices)[:,[0,2,1]]*[1,-1,1],m.faces)
        v,faces=cache[uri];t=p['compiledTransform'];q=t['rotation']
        rot=trimesh.transformations.quaternion_matrix([q[3],*q[:3]])[:3,:3]
        v=(v*np.array(t['scale']))@rot.T+np.array(t['position'])
        tri=v[faces];hit=np.all(tri.max(1)>=lo,axis=1)&np.all(tri.min(1)<=hi,axis=1)
        count+=1;tris+=len(tri)
        if np.any(hit):overlap.append({'placement':id,'triangles':int(hit.sum())})
        if any(w in (id+' '+uri).lower() for w in ['water','lake','ocean','river','pool']):
            water.append({'placement':id,'uri':uri,'sha256':corridor['resourceHashes'][uri],'intersectsConservativeBox':bool(np.any(hit))})
    assert terrain==64 and count+terrain==corridor['allSelectedNearPlacements']
    assert not overlap,(did,overlap)
    assert route['minRadialHeightM']>0
    print('D18_RING_SCENE '+json.dumps({'site':did,'nonTerrainPlacements':count,'nonTerrainTriangles':tris,'authoredTerrainTiles':terrain,'conservativeBoxENH':{'min':lo.tolist(),'max':hi.tolist()},'nonTerrainTriangleOverlap':overlap,'namedWaterSources':water,'minRadialHeightM':route['minRadialHeightM'],'aboveNominalSphereAtSamples':True,'sourceDigest':route['sourceDigest'],'meshHash':route['meshHash'],'mountAllowed':False,'candidateOnly':True,'scope':'actual selected GLBs do not intersect ring pedestrian bounding box; chart-to-POI connection and runtime water/authority remain separate'}),flush=True)
