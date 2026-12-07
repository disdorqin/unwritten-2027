"""D-P02 exact source closure; no new body-collision authority.
Verify the original GLBs and the preserved low support against real triangles.
Outputs small reproducible metadata only; no GLB or frozen source modified.
"""
from pathlib import Path
import hashlib,json
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
R=json.loads((ROOT/'assets-source/world-v4/review-d6-pre/registry-candidate.json').read_text(encoding='utf8'))
P=ROOT/'assets-source/world-v4/space/d-p02-aperture-runtime-v1/selection.json'
sel=json.loads(P.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def enh(v):return np.asarray(v)[...,[0,2,1]]*[1,-1,1]
def tri_keys(t):
    return sorted(tuple(sorted(tuple(float(x) for x in p) for p in q)) for q in np.round(t,6))
rows=[]
for ex in sel['excluded']:
    aid=ex['assetId'];a=R['assetDefinitions'][aid]
    side=ROOT/ex['source'];d=json.loads(side.read_text(encoding='utf8'))
    assert sha(side)==ex['sourceSha256']
    uri=a['visual']['lods'][0]['uri'];p=ROOT/('public'+uri)
    assert uri==ex['geometryUri']==d['geometryUri']
    assert sha(p)==d['sourceSha256']==R['resourceIndex'][uri]['sha256']
    m=trimesh.load(p,force='scene',process=False,skip_materials=True).to_mesh()
    triangles=enh(m.triangles)
    assert len(triangles)>0 and np.isfinite(triangles).all()
    comps=m.copy();comps.merge_vertices(merge_tex=True,merge_norm=True)
    components=comps.split(only_watertight=False)
    selected=None
    if d['lowSupport'] is not None:
        g=d['lowSupport'];assert g['sourceSha256']==sha(p)
        norm=np.cross(triangles[:,1]-triangles[:,0],triangles[:,2]-triangles[:,0])
        mag=np.linalg.norm(norm,axis=1)
        ok=(triangles[:,:,2].min(1)<=.32)&(triangles[:,:,2].max(1)>=-.03)&(abs(norm[:,2])>1e-10)&(mag>1e-10)
        saved=np.asarray(g['verticesENH'])[np.asarray(g['triangles'])]
        assert tri_keys(saved)==tri_keys(triangles[ok]),'original low support mismatch '+aid
        n=np.cross(saved[:,1]-saved[:,0],saved[:,2]-saved[:,0]);l=np.linalg.norm(n,axis=1)
        keep=(saved[:,:,2].min(1)>=-.005)&(saved[:,:,2].max(1)<=.22)&(l>1e-10)&(abs(n[:,2])>=np.cos(np.pi/6)*l)
        selected={'sourceLowTriangles':len(saved),'floorTriangles':int(keep.sum()),'sourceLowVerifiedAtPrecisionM':1e-6}
    inst=[i for c in R['registryPayload']['chunks'] for i in c['instances'] if i['instanceId'] in ex['placements']]
    assert sorted(i['instanceId'] for i in inst)==sorted(ex['placements'])
    assert all(i['assetId']==aid for i in inst)
    rows.append(dict(assetId=aid,geometryUri=uri,geometrySha256=sha(p),sidecar=ex['source'],sidecarSha256=sha(side),
      sourceTriangles=len(triangles),mergedVertices=len(comps.vertices),components=len(components),
      watertightComponents=sum(bool(x.is_watertight) for x in components),
      convexComponents=sum(bool(x.is_convex) for x in components),
      boundsENH={'min':triangles.min(axis=(0,1)).tolist(),'max':triangles.max(axis=(0,1)).tolist()},
      support=selected,placements=[{'instanceId':i['instanceId'],'chunkId':i['chunkId'],'domainId':i['domainId'],'transform':i['transform']} for i in inst]))
assert len(rows)==4 and sum(len(r['placements']) for r in rows)==12
receipt={'schema':'uw.d.p02-complex-mesh-source.v1','selectionSha256':sha(P),'entryAllowed':False,'authority':'none',
 'bodyStatus':'HOLD_SHARED_EXACT_MESH_BODY_PORT','sourceFrame':'GLB XYZ -> local ENH [X,-Z,Y], instance ENH transform once',
 'rows':rows}
print(json.dumps(receipt,separators=(',',':'),allow_nan=False))
