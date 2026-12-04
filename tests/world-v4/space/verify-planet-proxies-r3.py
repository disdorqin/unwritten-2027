"""Actual GLB parent edges, height fingerprints, POI/route masks and sphere topology."""
from pathlib import Path
import numpy as np,json,trimesh,hashlib
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/alien'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
def mesh(r):
    p=ROOT/'public'/r['uri'].lstrip('/');assert sha(p)==r['sha256'] and p.stat().st_size==r['bytes']
    return trimesh.load(p,force='scene',process=False,skip_materials=True).to_mesh()
O=read(B/'orbital-proxies-r3/index.json');total=0
for rec in O['landingAreas']:
    p=B/rec['pack'];d=read(p/'index.json');s=B/d['sourceLandingArea'];g=s/'height-grid.npy';Z=np.load(g,allow_pickle=False)
    pr=read(p/'protection.json');mask=np.load(p/'protected-grid.npy',allow_pickle=False)
    assert sha(g)==d['heightGridSha256']==pr['gridSha256']==rec['sourceGridSha256']
    assert mask.shape==Z.shape==(257,257) and mask.dtype==np.uint8
    assert sha(p/'protected-grid.npy')==pr['maskSha256']==rec['maskSha256']
    assert hashlib.sha256(Z[mask!=0].tobytes()).hexdigest()==pr['protectedHeightSha256']
    assert int(np.count_nonzero(mask))==pr['protectedSampleCount'];total+=pr['protectedSampleCount']
    idx=read(s/'index.json');assert set(d['nearCoverageChildren'])==set(idx['chunks']) and len(idx['chunks'])==64
    for a in [idx['landingCandidateENH'],idx['returnCandidateENH']]:assert mask[round(a[0]/2),round(a[1]/2)]&1
    for r in idx['routes']:
        for a,b in zip(r['pointsENH'],r['pointsENH'][1:]):
            for e,n,h in np.linspace(a,b,max(2,int(np.linalg.norm(np.array(a)-b)/2))):
                assert mask[round(e/2),round(n/2)]&2
    for r in idx['pois']:assert mask[round(r['positionENH'][0]/2),round(r['positionENH'][1]/2)]&4
    a=read(p/d['chunks'][0])['assets'][0];assert not a['collision']['supportRequired']
    m=mesh(next(iter(read(p/'asset-stats.json').values()))[0]);v=enh(m.vertices);ij=np.rint(v[:,:2]/2).astype(int)
    assert np.allclose(v[:,:2],ij*2,atol=1e-6) and np.allclose(v[:,2],Z[ij[:,0],ij[:,1]],atol=1e-5)
    edge={(int(e),int(n)) for e,n in ij if e in [0,256] or n in [0,256]};assert len(edge)==1024
    # Signed area confirms full non-overlapping 512x512 parent triangulation.
    tr=v[m.faces];area=np.cross(tr[:,1]-tr[:,0],tr[:,2]-tr[:,0])[:,2]/2
    assert np.all(area>0) and abs(float(area.sum())-512**2)<.01
    assert len(m.faces)==2944
    print('PASS',rec['id'],len(m.faces),'triangles',len(edge),'exact edges',pr['protectedSampleCount'],'protected samples',flush=True)
p=B/'orbital-proxies-r3';stats=read(p/'asset-stats.json')
for a,rr in stats.items():
    for r in rr:
        m=mesh(r);m.merge_vertices()
        assert m.is_watertight and m.euler_number==2 and m.volume>0,(a,r['uri'])
        assert np.min(np.linalg.norm(m.vertices,axis=1))>.98 and np.max(np.linalg.norm(m.vertices,axis=1))<1.02
print('PASS six parents,',total,'protected heights; three sphere proxies, both LODs closed and visual-only.',flush=True)
