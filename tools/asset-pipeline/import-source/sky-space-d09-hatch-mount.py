"""D09 independent TLS hatch hinge return; original leaf/ship meshes immutable."""
import sys,json,hashlib,base64
from pathlib import Path
import numpy as np,trimesh
from sky_space_r2_common import Mesh,enh
def build():
    m=Mesh();steel=[88,105,119,255];pin=[151,153,148,255]
    # Upper/lower return brackets attach to original left stile outside leaf height.
    for h in [.125,2.205]:
        m.box([-.0325,-.0125,h],[.095,.145,.045],steel)
    # Rotation axis and bearing engagement only (within 25mm hinge allowance).
    for h in [.156,2.170]:
        m.box([0,-.06,h],[.025,.025,.05],pin)
    return m
def record():
    m=build();b=trimesh.Scene(trimesh.Trimesh(vertices=m.v,faces=m.f,face_colors=m.c,process=False)).export(file_type='glb')
    return b,{'bytes':len(b),'sha256':hashlib.sha256(b).hexdigest(),'triangles':len(m.f),'boundsENH':{'min':enh(np.array(m.v)).min(0).tolist(),'max':enh(np.array(m.v)).max(0).tolist()},'obstacles':m.boxes}
if __name__=='__main__':
    b,r=record();print(base64.b64encode(b).decode() if len(sys.argv)>1 else json.dumps(r))
