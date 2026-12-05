"""Independent pressure vestibule leaf revision: remove original 10mm
solid overlap, one offset astragal closes center seam, original track
and slide positions retained. Both sides use original visual colors/parts."""
from pathlib import Path
import sys,json,hashlib,base64
import numpy as np,trimesh
from sky_space_r2_common import Mesh,enh
ROOT=Path(__file__).resolve().parents[3]
SOURCE=ROOT/'assets-source/world-v4/space/weiyang-expedition-r3/outfit-airlock-leaf.support.json'
def build(side):
    original=json.loads(SOURCE.read_text(encoding='utf8'));m=Mesh()
    dark=[49,62,75,255];trim=[198,149,72,255]
    m.box([0,0,1.29],[.20,1.85,2.5],dark)
    for q in original['boxes'][1:]:m.box(q['centerENH'],q['sizeENH'],trim)
    if side=='left':
        m.box([.115,.93,1.29],[.020,.040,2.5],dark)
        m.box([.102,.909,1.29],[.030,.022,2.5],dark)
    return m
def record(side):
    m=build(side);raw=trimesh.Scene(trimesh.Trimesh(vertices=m.v,faces=m.f,face_colors=m.c,process=False)).export(file_type='glb')
    return raw,{'side':side,'sha256':hashlib.sha256(raw).hexdigest(),'bytes':len(raw),'triangles':len(m.f),'boundsENH':{'min':enh(np.array(m.v)).min(0).tolist(),'max':enh(np.array(m.v)).max(0).tolist()},'boxes':m.boxes}
if __name__=='__main__':
    if len(sys.argv)>1:print(base64.b64encode(record(sys.argv[1])[0]).decode())
    else:print(json.dumps([record(x)[1] for x in ['left','right']],separators=(',',':')))
