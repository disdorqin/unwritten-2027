"""Extract exact closed box components from the original D12 GLBs.
This is a source-only derivation, never a replacement visual asset.
Floor slabs stay support; all other closed boxes become blockers."""
from pathlib import Path
import hashlib,json
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
R=json.loads((B/'registry-candidate.json').read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def enh(v):return np.asarray(v)[...,[0,2,1]]*[1,-1,1]
for name,count in [('entry-leaf',3),('entry-frame',8),('entry-landing',3),('rear-endcap',3)]:
    aid='uw.alien.shared-r2.'+name;a=R['assetDefinitions'][aid];uri=a['visual']['lods'][0]['uri'];p=ROOT/('public'+uri)
    assert sha(p)==R['resourceIndex'][uri]['sha256']
    s=ROOT/a['collision']['uri'];assert sha(s)==R['sidecarIndex'][aid]['source']['sha256']
    m=trimesh.load(p,force='scene',process=False,skip_materials=True).to_mesh();m.merge_vertices(merge_tex=True,merge_norm=True)
    components=m.split(only_watertight=False);assert len(components)==count
    colliders=[];floor=[];error=0.
    for c in components:
        v=enh(c.vertices);lo=v.min(0);hi=v.max(0)
        assert len(c.faces)==12 and len(v)==8 and c.is_watertight and c.is_winding_consistent
        corners={tuple(x) for x in v};assert len(corners)==8 and all(all(abs(t-l)<1e-7 or abs(t-h)<1e-7 for t,l,h in zip(q,lo,hi)) for q in corners)
        vol=float(abs(c.volume));err=abs(vol-float(np.prod(hi-lo)));assert err<1e-7;error=max(error,err)
        box={'min':lo.tolist(),'max':hi.tolist()}
        if name in ['entry-frame','entry-landing'] and hi[2]<=.069:floor.append(box)
        else:colliders.append(box)
    assert len(floor)==(1 if name in ['entry-frame','entry-landing'] else 0)
    row={'assetId':aid,'sourceUri':uri,'sourceSha256':sha(p),'originalSidecar':a['collision']['uri'],'originalSidecarSha256':sha(s),'solidComponents':count,'maxVolumeErrorM3':error,'floorComponents':floor,'sidecar':{'schemaVersion':2,'assetId':aid,'source':uri,'frame':{'space':'instance-local','axes':'ENH'},'floors':[],'colliders':colliders,'surfaces':[]}}
    print('D12_BOX '+json.dumps(row,separators=(',',':')),flush=True)
