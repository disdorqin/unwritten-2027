"""Independently check derived source-cell visibility, convex support and
actual visible GLB floors for candidate station routes. No runtime claims."""
from pathlib import Path
import json,hashlib,struct,zipfile,math
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/usstremor-v1'
OUT=SRC/'spatial-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
index=read(SRC/'index.json');col=read(SRC/'collision.json');meta=read(OUT/'index.json')
planes=np.array(col['planes']);world={b['brush']:b for b in col['models'][0]['brushes']}
look=read(OUT/'bsp-leaf-lookup.json');support=read(OUT/'support-cells.json');dyn=read(OUT/'dynamic-geometry.json');routes=read(OUT/'routes.json')
assert len(meta['staticCells'])==40 and len(look['nodes'])==4279 and len(look['leaves'])==4314
assert len(support['cells'])==95 and set(b for c in support['cells'] for b in c['brushIds'])==set(world)
pvs=meta['pvsBitset'];bits=(OUT/pvs['file']).read_bytes()
assert hashlib.sha256(bits).hexdigest()==pvs['sha256']
assert len(bits)==pvs['rows']*pvs['bytesPerRow']==9085
matrix=np.unpackbits(np.frombuffer(bits,np.uint8).reshape(1817,5),axis=1,bitorder='little')[:,:40].astype(bool)
for cluster,area,ids in look['leaves']:
    if cluster>=0:
        assert all(matrix[cluster,i] for i in ids)
assert len(dyn['doors'])==18 and len(dyn['cargoLift']['sourcePath'])==4
for door in dyn['doors']:
    assert abs(np.linalg.norm(door['openOffsetENH'])-door['travelMetres'])<1e-6
    assert np.allclose(np.array(door['closedBounds']['min'])+door['openOffsetENH'],door['openBounds']['min'])
    assert np.allclose(np.array(door['closedBounds']['max'])+door['openOffsetENH'],door['openBounds']['max'])
def pc(a):return np.array([a[0],a[2],-a[1]])
points=[];tag=[]
for route in routes['routes']:
    if route['status']!='offline-brush-clearance-witness':continue
    for i,p in enumerate(route['samples']):
        e,n,h,brush,cluster=p;q=planes[world[brush]['planes']]
        pt=np.array([e,n,h])
        assert np.max(q[:,:3]@pt-q[:,3])<.0003,(p,q)
        assert np.any((q[:,2]>.7)&(np.abs(q[:,:3]@pt-q[:,3])<.0003)),p
        assert 0<=cluster<1817
        points.append(p);tag.append((route['from'],route['to'],i))
assert len(points)>0
points=np.array(points)
# Real visible mesh under route feet. Brush clip is not itself visible ground.
orig=np.array([pc(p[:3]+[0,0,.25]) for p in points]);dirs=np.tile([0,-1,0],(len(points),1))
best=np.full(len(points),np.inf);name=np.full(len(points),'',dtype=object)
for c in index['staticChunks']:
    p=np.array(c['originENH']);lo=p+c['boundsENH']['min'];hi=p+c['boundsENH']['max']
    ids=np.flatnonzero((points[:,0]>=lo[0]-.01)&(points[:,0]<=hi[0]+.01)&(points[:,1]>=lo[1]-.01)&(points[:,1]<=hi[1]+.01)&(points[:,2]+.25>=lo[2])&(points[:,2]-.75<=hi[2]))
    if not len(ids):continue
    f=ROOT/'public'/c['uri'].lstrip('/')
    m=trimesh.load(f,force='scene',process=False).to_mesh();m.apply_translation(pc(p))
    xyz,ii,_=m.ray.intersects_location(orig[ids],dirs[ids],multiple_hits=True)
    for v,k in zip(xyz,ii):
        j=ids[k];d=orig[j,1]-v[1]
        if d>=-.001 and d<best[j]:best[j]=d;name[j]=c['id']
delta=best-.25
stats=[]
for route in routes['routes']:
    if route['status']!='offline-brush-clearance-witness':continue
    ids=[i for i,t in enumerate(tag) if t[:2]==(route['from'],route['to'])]
    vals=delta[ids];missing=[tag[i] for i in ids if not np.isfinite(delta[i]) or abs(delta[i])>.25]
    row={'from':route['from'],'to':route['to'],'samples':len(ids),'finiteVisibleFloor':int(np.isfinite(vals).sum()),'within25cm':int((np.abs(vals)<=.25).sum()),'maxAbsFloorDelta':float(np.max(np.abs(vals[np.isfinite(vals)]))) if np.isfinite(vals).any() else None,'missingOrOffset':len(missing),'status':'pass' if not missing else 'needs-visible-floor-repair'}
    stats.append(row);print(row,flush=True)
# Persist evidence only on explicit production invocation.
report={'sourceBspSha256':index['bspSha256'],'routeResults':stats,'pass':all(r['status']=='pass' for r in stats),'method':'downward rays from clip top +25cm, real visible GLB; <=25cm allowed as clip witness, not automatic floor acceptance'}
if '--record' in __import__('sys').argv:(OUT/'visible-floor-report.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
# The raw clip mismatch is an expected negative witness, not a passed route.
assert not report['pass'] and all(r['missingOrOffset']==r['samples'] for r in stats)
assert read(OUT/'visible-floor-report.json')==report
# Independently reconstruct the source PVS and leaf-face to cell mapping.
bsp=zipfile.ZipFile(ROOT/'.evidence/v4-sources/map-usstremor_1.1.dpk').read('maps/usstremor.bsp')
assert hashlib.sha256(bsp).hexdigest()==index['bspSha256']
def lump(i):
    o,n=struct.unpack_from('<ii',bsp,8+8*i);return bsp[o:o+n]
vis=lump(16);assert hashlib.sha256(vis).hexdigest()==meta['sourcePvsSha256']
n,stride=struct.unpack_from('<ii',vis);assert (n,stride)==(1817,232)
source_pvs=np.unpackbits(np.frombuffer(vis[8:],np.uint8).reshape(n,stride),axis=1,bitorder='little')[:,:n].astype(bool)
face_cells={f:i for i,c in enumerate(index['staticChunks']) for f in c['sourceFaceIds']}
leaves=np.frombuffer(lump(4),dtype='<i4').reshape(-1,12);lf=np.frombuffer(lump(5),dtype='<i4')
cc=np.zeros((n,40),np.int32)
for i,l in enumerate(leaves):
    cl,area=int(l[0]),int(l[1]);first,count=map(int,l[8:10])
    ids=sorted({face_cells[int(f)] for f in lf[first:first+count] if int(f) in face_cells})
    assert look['leaves'][i]==[cl,area,ids]
    if cl>=0:cc[cl,ids]=1
expected=(source_pvs.astype(np.int32)@cc>0)|(cc>0)
assert np.array_equal(expected,matrix)
assert look['nodes']==np.frombuffer(lump(3),dtype='<i4').reshape(-1,9)[:,:3].tolist()
# Corrected sidecar is separately tested against the actual visible mesh.
deck=read(OUT/'machine-deck-support.json');fixed=read(OUT/'machine-deck-routes.json')
verts=np.asarray(deck['verticesENH']);tri=np.asarray(deck['triangles'])
assert verts.shape==(995,3) and tri.shape==(1668,3)
assert np.isfinite(verts).all() and tri.min()>=0 and tri.max()<len(verts)
assert set(deck['clipBrushIds'])<=set(world)
for src in deck['sourcePrimitives']:
    c=next(c for c in index['staticChunks'] if c['id']==src['cell'])
    assert c['sha256']==src['sha256']==hashlib.sha256((ROOT/'public'/c['uri'].lstrip('/')).read_bytes()).hexdigest()
assert sum(s['triangles'] for s in deck['sourcePrimitives'])==len(tri)
corrected=np.array([p for r in fixed['routes'] for p in r['samples']])
assert corrected.shape==(428,3) and np.allclose(corrected[:,:2],points[:,:2])
assert np.all((corrected[:,2]-points[:,2]>.35)&(corrected[:,2]-points[:,2]<.40))
assert fixed['meshClearanceRays']==3825 and fixed['meshClearanceFailures']==0
assert sum(r['shoulderProbes'] for r in fixed['routes'])==1284
def floors(mesh,origins):
    hits,ids,_=mesh.ray.intersects_location(origins,np.tile([0,-1,0],(len(origins),1)),multiple_hits=True)
    y=np.full(len(origins),-np.inf)
    for hit,i in zip(hits,ids):y[i]=max(y[i],hit[1])
    return y
origins=np.array([pc(p+[0,0,.25]) for p in corrected])
sm=trimesh.Trimesh(vertices=np.array([pc(p) for p in verts]),faces=tri,process=False)
assert np.allclose(floors(sm,origins),corrected[:,2],atol=.005)
y=np.full(len(corrected),-np.inf)
for c in index['staticChunks']:
    p=np.array(c['originENH']);lo=p+c['boundsENH']['min'];hi=p+c['boundsENH']['max']
    ii=np.flatnonzero((corrected[:,0]>=lo[0]-.01)&(corrected[:,0]<=hi[0]+.01)&(corrected[:,1]>=lo[1]-.01)&(corrected[:,1]<=hi[1]+.01)&(corrected[:,2]+.25>=lo[2])&(corrected[:,2]-.25<=hi[2]))
    if not len(ii):continue
    m=trimesh.load(ROOT/'public'/c['uri'].lstrip('/'),force='scene',process=False).to_mesh()
    m.apply_translation(pc(p));y[ii]=np.maximum(y[ii],floors(m,origins[ii]))
assert np.allclose(y,corrected[:,2],atol=.005)
print('PASS 1817 exact source PVS rows; 95 support cells; 18 door records; 428 corrected independent support and visible floor samples. Raw clip mismatch retained.')
