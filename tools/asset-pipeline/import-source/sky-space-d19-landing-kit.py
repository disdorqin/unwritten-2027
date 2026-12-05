"""Project-authored independent deployed landing kit, not an original asset
replacement. Four role-specific fixed gear masters and one shared ramp
master. All dimensions ENH; GLB PC conversion exactly once. No runtime."""
from pathlib import Path
import sys,json,hashlib,base64
import numpy as np,trimesh
from sky_space_r2_common import Mesh,pc,enh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
ROLES=['interceptor','escort','expedition','transport-engineering']
def read(p):return json.loads(p.read_text(encoding='utf8'))
def gear(role):
    row=next(x for x in read(B/'d19-ramp-candidate-x01.json')['rows'] if x['role']==role)
    m=Mesh();feet=row['feet'];offset=row['rootAbovePadM']
    for f in feet:
        e,n=f['EN'];bottom=-offset;top=f['mountMaxH']+.02
        assert top<-.25
        m.box([e,n,bottom+.07],[.54,.64,.14],[93,105,117,255])
        m.box([e,n,(bottom+.14+top-.08)/2],[.22,.22,top-.08-bottom-.14],[103,117,126,255])
        m.box([e,n,top-.04],[.36,.36,.08],[69,83,96,255])
        m.box([e,n,bottom+.21],[.32,.32,.14],[167,153,101,255])
    return m,[],{'role':role,'deployedRootAbovePadM':offset,'feet':feet,'contact':'mount plate intentionally intersects original hull only at attachment; bottom pad rests on real landing deck'}
def prism(m,x0,x1,z0,z1,thick,color):
    # Ramp plane H=N+offset, with vertical thickness and constant width.
    p=np.array([[x0,0,z0],[x1,0,z0],[x1,1,z1],[x0,1,z1],
      [x0,0,z0-thick],[x1,0,z0-thick],[x1,1,z1-thick],[x0,1,z1-thick]])
    f=np.array([[0,1,2],[0,2,3],[4,6,5],[4,7,6],[0,4,5],[0,5,1],[1,5,6],[1,6,2],[2,6,7],[2,7,3],[3,7,4],[3,4,0]])
    mesh=trimesh.Trimesh(vertices=pc(p),faces=f,process=False);m.mesh(mesh,color)
def ramp():
    m=Mesh();prism(m,-.55,.55,0,1,.018,[106,123,135,255])
    for sign in [-1,1]:
        x=sign*.605
        # Solid sloped rails. Posts outside 1.1m walking deck.
        prism(m,x-.025,x+.025,.31,1.31,.035,[174,166,125,255])
        prism(m,x-.025,x+.025,.15,1.15,.025,[110,126,135,255])
        for n in np.linspace(0,1,7):
            m.box([x,float(n),float(n)+.155],[.075,.012,.31],[83,99,111,255])
    return m,[[[-.55,0,0],[.55,0,0],[.55,1,1]],[[-.55,0,0],[.55,1,1],[-.55,1,1]]],{'normalizedFrame':'N length scale, H drop scale; top H=N; transform at lower endpoint; separate source triangles','minimumClearWidthM':1.1,'deployedOnly':True}
def build(key):
    m,s,details=ramp() if key=='ramp' else gear(key)
    mesh=trimesh.Trimesh(vertices=m.v,faces=m.f,face_colors=m.c,process=False)
    assert len(mesh.faces)>0
    blob=trimesh.Scene(mesh).export(file_type='glb')
    decoded=trimesh.load(trimesh.util.wrap_as_stream(blob),file_type='glb',force='scene',process=False).to_mesh()
    v=enh(decoded.vertices);t=v[decoded.faces]
    # Actual support selector must be backed by exported triangles.
    for tri in s:
        assert any(np.max(np.min(np.linalg.norm(q[:,None,:]-np.array(tri)[None,:,:],axis=2),axis=1))<1e-6 for q in t)
    uri='/models/world-v4/space/d19-landing-kit/'+key+'.glb'
    r={'assetId':'uw.space.d19-landing-kit.'+key,'uri':uri,'sha256':hashlib.sha256(blob).hexdigest(),'bytes':len(blob),'triangles':len(decoded.faces),'boundsENH':{'min':v.min(0).tolist(),'max':v.max(0).tolist()},'supportTrianglesLocalENH':s,'boxesLocalENH':m.boxes,'details':details}
    return blob,r
if __name__=='__main__':
    b,r=build(sys.argv[1]);print(base64.b64encode(b).decode() if len(sys.argv)>2 else json.dumps(r))
