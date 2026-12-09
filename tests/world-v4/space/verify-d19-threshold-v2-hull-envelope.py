"""Actual threshold V/S mesh is carried at the same assembly origin.
Prove no enlargement of the existing certified exterior hull envelope.
Does not certify internal gear/ramp motion or a production mount."""
from pathlib import Path
import hashlib,json
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
vp=ROOT/'assets-source/world-v4/space/d19-threshold-v2/variant.json';v=read(vp)
rp=B/'d19-stowed-hull-corridors-receipt.json';r=next(x for x in read(rp)['rows'] if x['site']==v['site'] and x['role']==v['role'])
f=ROOT/('public'+v['uri']);s=ROOT/v['sidecar'];assert sha(f)==v['sha256'] and sha(s)==v['sidecarSha256']
m=trimesh.load(f,force='mesh',process=False);vertices=np.asarray(m.vertices)[:,[0,2,1]]*[1,-1,1]
assert len(m.faces)==24 and np.isfinite(vertices).all()
lo,hi=np.array(r['boundsLocalENH']);bounds=np.array([vertices.min(0),vertices.max(0)])
clear=float(np.min([bounds[0]-lo,hi-bounds[1]]))
rad=float(np.linalg.norm(vertices,axis=1).max());radialMargin=r['boundingRadiusM']-rad
assert clear>0 and radialMargin>0
g=read(B/'d19-x01-threshold-v2-geometry-receipt.json')
assert g['thresholdSha256']==v['sha256'] and g['thresholdSidecarSha256']==v['sidecarSha256'] and g['failures']==[]
for k in ['sourceDigest','meshHash']:assert g[k]==r[k]
c=read(B/'d12-d19-variant-ab-compiler-receipt.json')
for snapshot in c['snapshots'].values():
    chunk=next(x for x in snapshot['chunks'] if x['chunkId']=='d19-x01-threshold-v2-candidate')
    assert len(chunk['instances'])==1
    p=chunk['instances'][0];assert p['assetId']==v['assetId']
    assert p['transform']=={'position':r['rootENH'],'rotation':[0,0,0,1],'scale':[1,1,1]}
result={'site':v['site'],'role':v['role'],'variantSha256':sha(vp),'visualSha256':sha(f),'supportSha256':sha(s),'originalEnvelopeReceiptSha256':sha(rp),'originalRadiusM':r['boundingRadiusM'],'actualThresholdRadiusM':rad,'radialMarginM':radialMargin,'originalLocalBoundsENH':r['boundsLocalENH'],'thresholdLocalBoundsENH':bounds.tolist(),'aabbMarginM':clear,'triangles':len(m.faces),'assemblyRootENH':r['rootENH'],'sourceDigest':r['sourceDigest'],'meshHash':r['meshHash'],'exteriorEnvelopeUnchanged':True,'candidateOnly':True,'mountAllowed':False,'scope':'source-exact V bounds at same assembly origin inside original certified exterior AABB and sphere; no internal dynamics or live authority'}
print('D19_THRESHOLD_ENVELOPE '+json.dumps(result,separators=(',',':')))
