"""Separate immutable north-joint revision. Preserve original frame and leaves.
Use the exact prior authored leaf boxes, narrow the solid cores by 6mm,
use one asymmetric astragal, and place the hinge axis 150mm farther north.
Fixed steel returns anchor the new hinges to the original frame."""
import sys,json,hashlib,base64
from pathlib import Path
import numpy as np,trimesh
from sky_space_r2_common import Mesh,enh
ROOT=Path(__file__).resolve().parents[3]
S=json.loads((ROOT/'assets-source/world-v4/review-d6-pre/df2-canonical-joint.json').read_text(encoding='utf8'))
def build(side):
    m=Mesh();seal=[53,58,61,255];hull=[62,77,83,255];frame=[145,132,91,255]
    if side=='mount':
        # Fixed return at the rear of the hinge sweep; never through the clear opening.
        for sign in [-1,1]:
            m.box([sign*1.06,.235,1.17],[.32,.23,2.34],hull)
            m.box([sign*.97,.28,2.385],[.22,.36,.08],frame)
        return m
    m.box([.447,0,1.17],[.894,.10,2.34],seal)
    if side=='left':
        m.box([.899,.061,1.17],[.036,.020,2.34],seal)
        m.box([.884,.051,1.17],[.020,.020,2.34],seal)
    for q,color in zip(S['assets'][1]['obstacles'][2:],[hull,frame,frame]):
        m.box(q['centerENH'],q['sizeENH'],color)
    return m
def record(side):
    m=build(side)
    blob=trimesh.Scene(trimesh.Trimesh(vertices=m.v,faces=m.f,face_colors=m.c,process=False)).export(file_type='glb')
    return blob,{'name':side,'bytes':len(blob),'sha256':hashlib.sha256(blob).hexdigest(),'triangles':len(m.f),'boundsENH':{'min':enh(np.array(m.v)).min(0).tolist(),'max':enh(np.array(m.v)).max(0).tolist()},'obstacles':m.boxes}
if __name__=='__main__':
    if len(sys.argv)>1:
        raw,_=record(sys.argv[1]);print(base64.b64encode(raw).decode())
    else:print(json.dumps([record(s)[1] for s in ['left','right','mount']],separators=(',',':')))
