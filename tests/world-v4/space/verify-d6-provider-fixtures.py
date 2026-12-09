"""Offline exact slope and frozen return-anchor differential for AB B01/B04.
No collision approximation or runtime provider implementation."""
from pathlib import Path
import json, hashlib, numpy as np, trimesh
ROOT=Path(__file__).resolve().parents[3]; B=ROOT/'assets-source/world-v4'; O=B/'review-d6-pre'
def read(p): return json.loads(p.read_text(encoding='utf8'))
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
r=read(O/'registry-candidate.json'); a=read(O/'activities-candidate.json')
def pc(v): return np.asarray(v)[...,[0,2,1]]*[1,1,-1]
ramps=[]
for iid,p in r['placements'].items():
    if 'x04' not in p['package'] or 'r4-island-ramp-' not in p['assetId']:continue
    aid=p['assetId']; s=r['sidecarIndex'][aid]; f=ROOT/s['source']['path']; assert sha(f)==s['source']['sha256']
    raw=read(f); tri=np.asarray(raw['trianglesENH'],float)
    assert p['compiledTransform']['rotation']==[0,0,0,1] and p['compiledTransform']['scale']==[1,1,1]
    offset=np.asarray(p['compiledTransform']['position']); w=tri+offset
    # At triangle centroids, compare exact analytic triangle elevation with actual visible near/far deck.
    q=tri.mean(axis=1); normals=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]); normals/=np.linalg.norm(normals,axis=1)[:,None]
    assert np.all(normals[:,2]>0) and np.any(abs(normals[:,1])>.1)
    checks=[]
    for lod in r['assetDefinitions'][aid]['visual']['lods']:
        path=ROOT/'public'/lod['uri'].lstrip('/'); mesh=trimesh.load(path,force='scene',process=False,skip_materials=True).to_mesh()
        orig=pc(q+[0,0,.12]); direction=np.tile([0,-1,0],(len(q),1))
        hits,ids,_=mesh.ray.intersects_location(orig,direction,multiple_hits=True)
        err=[]
        for i in range(len(q)):
            ys=hits[ids==i,1]; assert len(ys),(iid,lod,i)
            err.append(float(np.min(abs(ys-q[i,2]))))
        assert max(err)<.00001,(iid,lod,max(err))
        checks.append({'level':lod['level'],'uri':lod['uri'],'sha256':sha(path),'samples':len(q),'maxErrorMetres':max(err)})
    ramps.append({'placementId':iid,'assetId':aid,'rawSource':s['source'],'frame':'asset-local ENH; add compiled placement exactly once','worldBoundsENH':[w.min(axis=(0,1)).tolist(),w.max(axis=(0,1)).tolist()],'normalENH':normals[0].tolist(),'riseRun':20/110,'checks':checks,'providerStatus':'blocked: exact triangles, not AB horizontal box'})
assert len(ramps)==7
ramps.sort(key=lambda x:x['worldBoundsENH'][0][1])
for l,h in zip(ramps,ramps[1:]):assert np.allclose(l['worldBoundsENH'][1][1:],h['worldBoundsENH'][0][1:],atol=1e-8)
land=[]
for d in a['candidateLandings']:
    idx=read(B/d['package']/'index.json'); f=B/d['package']/idx['heightGrid']['file']; z=np.load(f,allow_pickle=False)
    assert z.shape==(257,257) and sha(f)==idx['heightGrid']['sha256']
    aid=next(k for k,v in r['sidecarIndex'].items() if v['source']['path'].endswith(d['package']+'/landing-pad.support.json'))
    p=next(v for v in r['placements'].values() if v['assetId']==aid); sc=read(ROOT/r['sidecarIndex'][aid]['source']['path']); poly=np.asarray(sc['polygon'])+np.asarray(p['compiledTransform']['position'])
    assert np.allclose(poly[:,2],d['candidateLandingENH'][2])
    x,y=d['oldReturnLocalEN']; assert x>poly[:,0].max()
    land.append(dict(candidateDomain=d['candidateDomain'],oldReferenceDomain=d['oldReferenceDomain'],oldReturnLocalEN=d['oldReturnLocalEN'],oldReturnCandidateTerrainGridH=float(z[x//2,y//2]),candidatePadH=d['candidateLandingENH'][2],candidatePadBoundsENH=[poly.min(axis=0).tolist(),poly.max(axis=0).tolist()],oldReturnOutsideCandidatePad=True,oldCanonicalSupportNotTested=True,approved=False))
report={'candidateOnly':True,'mountAllowed':False,'referenceRegistrySha256':sha(O/'registry-candidate.json'),'ramps':ramps,'candidateReturnDifferentials':land,'totalRampMeshSamples':sum(x['samples'] for p in ramps for x in p['checks']),'scope':'analytic source triangles vs selected GLB; candidate grid only at old return; no legacy terrain substitution or runtime provider'}
(O/'provider-fixtures-receipt.json').write_text(json.dumps(report,indent=2,sort_keys=True)+'\n',encoding='utf8')
print('PASS',len(ramps),'exact ramp segments;',report['totalRampMeshSamples'],'near/far deck samples;',len(land),'return anchors outside new pad; provider remains blocked')
