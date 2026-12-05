"""Generate an offline replacement portal at canonical lower north mouth.
No production selection edits, no changes to original bulkhead or Tremor.
Output is bytes on stdout, caller installs new unique assets.
"""
import sys, json, hashlib, base64, math
import trimesh, numpy as np
from sky_space_r2_common import Mesh, pc, enh
def build():
    hull=[62,77,83,255];frame=[145,132,91,255];deck=[92,99,96,255];seal=[53,58,61,255]
    a=Mesh()
    # World local origin E256/N296/H-6. Annular floor edge curves;
    # 0.12m feathered underlap on ring, 0.02m overhang at new tube.
    # Top surface tapers from -0.015 to 0 at exact new floor.
    top=[[-2,-.12,-.015],[2,-.12,-.015],[2,.82,0],[-2,.82,0]]
    bottom=[[x,y,z-.19] for x,y,z in top]
    a.face(top,deck);a.face(bottom[::-1],deck)
    for i in range(4):
        j=(i+1)%4;a.face([top[j],top[i],bottom[i],bottom[j]],deck)
    # Old full wall replaced ONLY in approved variant by solid frame
    # spanning the same 4.35m x 3.2m envelope with a real opening.
    for s in [-1,1]:
        a.box([s*1.535,0,1.6],[1.28,.22,3.2],hull)
        a.box([s*1.94,.455,1.65],[.16,.69,3.3],hull)
        a.box([s*.935,.04,1.19],[.08,.26,2.38],frame)
        a.box([s*.91,.19,.06],[.09,.18,.12],seal)
    a.box([0,0,2.78],[1.8,.22,.84],hull)
    a.box([0,.43,3.42],[4.16,.82,.14],hull)
    a.box([0,.05,2.39],[1.8,.27,.08],frame)
    b=Mesh()
    # Shared leaf extends +E from its local hinge, bottom on datum.
    b.box([.45,0,1.17],[.90,.10,2.34],seal)
    # Opposite-face interleaved compressible edge seals eliminate the float32
    # center hairline without coplanar solid leaf overlap.
    b.box([.898,.061,1.17],[.012,.022,2.34],seal)
    b.box([.435,.061,1.17],[.73,.022,2.13],hull)
    b.box([.72,.085,1.05],[.14,.05,.07],frame)
    b.box([.05,.075,1.18],[.10,.05,2.25],frame)
    return a,b
def glb(mesh):
    obj=trimesh.Trimesh(vertices=mesh.v,faces=mesh.f,face_colors=mesh.c,process=False)
    return trimesh.Scene(obj).export(file_type='glb')
def record():
    a,b=build(); out=[]
    for name,m in [('frame',a),('leaf',b)]:
        raw=glb(m);out.append({'name':name,'bytes':len(raw),'sha256':hashlib.sha256(raw).hexdigest(),'triangles':len(m.f),'boundsENH':{'min':enh(np.array(m.v)).min(0).tolist(),'max':enh(np.array(m.v)).max(0).tolist()},'obstacles':m.boxes})
    return out
if __name__=='__main__':
    if len(sys.argv)>1:
        a,b=build();raw=glb(a if sys.argv[1]=='frame' else b);start=int(sys.argv[2]);print(base64.b64encode(raw[start:start+6000]).decode())
    else: print(json.dumps(record(),separators=(',',':')))
