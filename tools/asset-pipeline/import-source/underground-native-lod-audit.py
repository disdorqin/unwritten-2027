"""Check actual candidate GLBs in both directions, not just simplifier error.
Vertex/edge-centre/face-centre sampled nearest-surface distances; not Hausdorff proof.
"""
from pathlib import Path
import json,hashlib
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
PUB=ROOT/'public'
S=ROOT/'assets-source/world-v4/underground/native-vki'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def mesh(uri):return trimesh.load(PUB/uri.lstrip('/'),force='scene',process=False).to_mesh()
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def distances(a,b):
    # Only referenced triangles/vertices count. Appended index LOD retains
    # original accessor vertices, including some now-unused vertices.
    t=a.triangles
    samples=np.concatenate([t.reshape(-1,3),t.mean(1),((t[:,0]+t[:,1])/2),((t[:,1]+t[:,2])/2),((t[:,2]+t[:,0])/2)])
    _,d,_=trimesh.proximity.closest_point(b,samples)
    return dict(count=len(d),maximumMeters=float(d.max()),p95Meters=float(np.quantile(d,.95)))
def main():
    src=read(S/'lod-candidates.json');rows=[]
    for r in src['rows']:
        if 'uri' not in r:continue
        assert sha(PUB/r['sourceUri'].lstrip('/'))==r['sourceSha256']
        assert sha(PUB/r['uri'].lstrip('/'))==r['sha256']
        a,b=mesh(r['sourceUri']),mesh(r['uri'])
        assert len(a.faces)==r['sourceTriangles'] and len(b.faces)==r['lodTriangles']
        f,g=distances(a,b),distances(b,a)
        maximum=max(f['maximumMeters'],g['maximumMeters'])
        rows.append(dict(assetId=r['assetId'],sourceToLod=f,lodToSource=g,selectedForReview=maximum<=.035,reason='independent sampled 0.035m bound; not default'))
    (S/'lod-audit.json').write_text(json.dumps(dict(candidateOnly=True,rows=rows,selected=sum(r['selectedForReview'] for r in rows),scope='local geometry surface samples only; actual visual, placement scale and runtime review required'),indent=2)+'\n',encoding='utf8')
    print('LOD_SAMPLE_AUDIT',[(r['assetId'],round(r['sourceToLod']['maximumMeters'],5),round(r['lodToSource']['maximumMeters'],5),r['selectedForReview']) for r in rows],flush=True)
if __name__=='__main__':main()
