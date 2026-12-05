"""Exact authored solids and exported GLB readback for the new hinge variant.
Tests full staged aperture sweep; fixed original frame remains selected."""
import sys,io,json,math,hashlib
from pathlib import Path
import numpy as np,trimesh
from shapely.geometry import box,Point
from shapely.affinity import rotate,translate
from shapely.ops import unary_union
ROOT=Path(__file__).resolve().parents[3];sys.path.insert(0,str(ROOT/'tools/asset-pipeline/import-source'))
import importlib
gen=importlib.import_module('sky-space-d07-joint-leaves');S=gen.S
def poly(b):
    x,y,_=b['centerENH'];w,d,_=b['sizeENH'];return box(x-w/2,y-d/2,x+w/2,y+d/2)
def h(b):
    z=b['centerENH'][2];t=b['sizeENH'][2];return z-t/2,z+t/2
def overlap(a,b):
    return min(h(a)[1],h(b)[1])-max(h(a)[0],h(b)[0])>1e-8
def pose(b,side,deg,n):
    return translate(rotate(poly(b),deg if side==0 else 180-deg,origin=(0,0)), -.9 if side==0 else .9,n)
old=S['assets'][1]['obstacles'];F=S['assets'][0]['obstacles'];records={s:gen.record(s) for s in ['left','right','mount']}
for s,(blob,record) in records.items():
    p=ROOT/f'public/models/world-v4/space/d07-joint-leaves/{s}.glb'
    if p.exists():assert p.read_bytes()==blob
    mesh=trimesh.load(io.BytesIO(blob),file_type='glb',force='scene',process=False).to_mesh()
    assert len(mesh.faces)==record['triangles']
    assert np.allclose(gen.enh(mesh.vertices).min(0),record['boundsENH']['min'],atol=1e-7)
    assert np.allclose(gen.enh(mesh.vertices).max(0),record['boundsENH']['max'],atol=1e-7)
L,R,M=[records[s][1]['obstacles'] for s in ['left','right','mount']]
angles=np.linspace(0,90,361)
def frame_max(leaves,frames,n):
    return max(poly(f).intersection(pose(b,i,a,n)).area for i,ls in enumerate(leaves) for b in ls for f in frames if overlap(f,b) for a in angles)
before=frame_max([old,old],F,.27)
after=frame_max([L,R],F+M,.42)
sequence=[(a,0) for a in angles]+[(90,a) for a in angles]
pair=max(pose(a,0,l,.42).intersection(pose(b,1,r,.42)).area for a in L for b in R if overlap(a,b) for l,r in sequence)
assert before>.002 and after<1e-9 and pair<1e-9,(before,after,pair)
# Whole aperture ray proof against actual exported near mesh and two original stiles.
def placed(name,side,deg,n):
    m=trimesh.load(io.BytesIO(records[name][0]),file_type='glb',force='scene',process=False).to_mesh()
    if name=='mount':return m
    a=math.radians(deg if side==0 else 180-deg)
    m.apply_transform(trimesh.transformations.rotation_matrix(a,[0,1,0]));m.apply_translation([-.9 if side==0 else .9,0,-n]);return m
framefile=ROOT/'public/models/world-v4/space/df2-canonical-joint/frame.glb'
assert hashlib.sha256(framefile.read_bytes()).hexdigest()==S['assets'][0]['sha256']
frame=trimesh.load(framefile,force='scene',process=False).to_mesh()
def hits(mesh,points):
    dirs=np.tile([0,0,-1.],(len(points),1));xyz,ids,_=mesh.ray.intersects_location(points,dirs,multiple_hits=True)
    return len(set(int(i) for p,i in zip(xyz,ids) if 0<=(p-points[i])@dirs[i]<=2.2))
fixed=[frame,placed('mount',0,0,0)]
closed=trimesh.util.concatenate(fixed+[placed('left',0,0,.42),placed('right',1,0,.42)])
opened=trimesh.util.concatenate(fixed+[placed('left',0,90,.42),placed('right',1,90,.42)])
q=np.array([[e,z,.5] for e in np.linspace(-.85,.85,171) for z in np.linspace(.15,2.32,23)])
qc=np.array([[e,z,.5] for e in np.linspace(-.55,.55,111) for z in np.linspace(.20,1.75,17)])
assert hits(closed,q)==len(q);assert hits(opened,qc)==0
print('D07_SWEEP '+json.dumps({'oldFrameOverlapM2':before,'newFrameOverlapM2':after,'newPairOverlapM2':pair,'sequenceSamples':len(sequence),'closedRays':len(q),'openRays':len(qc),'actualMeshReadback':True,'mountAllowed':False}))
