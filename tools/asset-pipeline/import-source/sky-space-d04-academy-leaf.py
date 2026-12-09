"""Small independent academy leaf revision. Original GLBs are pinned.
Solid backing fills plank slits. Left outward astragal closes 34mm
center seam, opening left first and closing left last. No source overwrite.
Outputs exact GLB bytes on stdout for immutable asset publication."""
from pathlib import Path
import sys,math,json,base64,hashlib,io
import numpy as np
import trimesh
from sky_space_r2_common import Mesh,pc,enh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'public/models/world-v4/sky/academy-full-v1'
PINS={'left':'8cf7e7efa0009c44b90f60ac3062a8d4d3db811ee5cc9828779b6a70d9813716','right':'550d3982314be933457186783ff7a917beaac07d6f0fad80e93c6c15d004f065'}
INSET=.12
HALF=1.25-INSET
WIDTH_SCALE=HALF/1.25
H=14.6232

def sha(b):return hashlib.sha256(b).hexdigest()
def revision(side):
    path=SRC/('door-'+side+'.glb');raw=path.read_bytes();assert sha(raw)==PINS[side]
    scene=trimesh.load(io.BytesIO(raw),file_type='glb',force='scene',process=False)
    # Original visible slats, braces, knob and pivot retained as-is.
    original=scene.to_mesh()
    sign=1 if side=='left' else -1
    b=Mesh()
    b.box([sign*.622,0,2.25],[1.240,.12,4.50],[105,72,45,255])
    if side=='left':
        # Outer (+N) lip: at closure clear of the opposite leaf's
        # original +N=.09 brace envelope. Opens outward first.
        b.box([1.2475,.105,2.25],[.059,.024,4.50],[83,62,41,255])
        # Integral base of the wood strip, attached to left leaf only.
        b.box([1.229,.085,2.25],[.025,.064,4.50],[96,69,44,255])
    added=trimesh.Trimesh(vertices=b.v,faces=b.f,face_colors=b.c,process=False)
    # Reduce only E width about the original pivot. Bake the scale into
    # local vertices; all runtime transforms remain rigid and unit scale.
    original.vertices[:,0]*=WIDTH_SCALE;added.vertices[:,0]*=WIDTH_SCALE
    out=trimesh.Scene();out.add_geometry(original,geom_name='original-scaled-'+side,node_name='original-scaled-'+side)
    out.add_geometry(added,geom_name='solid-backing-and-astragal',node_name='solid-backing-and-astragal')
    blob=out.export(file_type='glb')
    loaded=trimesh.load(io.BytesIO(blob),file_type='glb',force='scene',process=False).to_mesh()
    lo,hi=enh(np.asarray(loaded.vertices)).min(0),enh(np.asarray(loaded.vertices)).max(0)
    record={'side':side,'originalSha256':PINS[side],'sha256':sha(blob),'bytes':len(blob),'triangles':len(loaded.faces),'originalTriangles':len(original.faces),'boundsENH':{'min':lo.tolist(),'max':hi.tolist()},'addedBoxes':[{**q,'centerENH':[q['centerENH'][0]*WIDTH_SCALE,*q['centerENH'][1:]],'sizeENH':[q['sizeENH'][0]*WIDTH_SCALE,*q['sizeENH'][1:]]} for q in b.boxes],'widthScale':WIDTH_SCALE,'localHingeENH':[-sign*HALF,H,.1],'pivotENH':[0,0,0],'openYawRadians':sign*math.pi/2}
    return blob,record
def jamb():
    b=Mesh()
    for s in [-1,1]:
        # Fixed jamb is behind the outward hinge sweep. It overlaps the
        # original stone edge by 10mm only; new aperture is 2.26m.
        b.box([s*(HALF+1.26)/2,-.115,2.25],[1.26-HALF,.11,4.5],[93,71,49,255])
        # Bronze hinge mount on the fixed side; no invisible barrier.
        for h in [.32,2.18,4.18]:
            b.box([s*(HALF+.023),-.074,h],[.046,.024,.16],[125,104,67,255])
    m=trimesh.Trimesh(vertices=b.v,faces=b.f,face_colors=b.c,process=False)
    blob=trimesh.Scene(m).export(file_type='glb')
    return blob,{'side':'jamb','sha256':sha(blob),'bytes':len(blob),'triangles':len(m.faces),'boundsENH':{'min':enh(m.vertices).min(0).tolist(),'max':enh(m.vertices).max(0).tolist()},'boxes':b.boxes,'localPositionENH':[0,H,.1]}
if __name__=='__main__':
    if len(sys.argv)>1:
        blob,_=jamb() if sys.argv[1]=='jamb' else revision(sys.argv[1]);start=int(sys.argv[2]);print(base64.b64encode(blob[start:start+6000]).decode())
    else:
        print(json.dumps([revision(s)[1] for s in ['left','right']]+[jamb()[1]],separators=(',',':')))
