"""Same-camera CPU reference of old and corrected actual house body GLBs.
Geometry and original surface colors only (not a runtime or final lighting
preview). The stair aperture and retained actual room surfaces are visible."""
from pathlib import Path
import sys,math,json
import numpy as np,trimesh
from PIL import Image,ImageDraw
P=Path(__file__).with_name('sky-space-r5-preview.py')
exec(compile(P.read_text(encoding='utf8').split("P='models/world-v4/'")[0],str(P),'exec'))
S=BASE/'sky/three-source-v1';R=BASE/'review-d-r5/housing'
D=load(S/'prototypes.json');receipt=load(R/'receipt.json');A={x['assetId']:x for x in D['assets']}
OUT=R/'previews';OUT.mkdir(parents=True,exist_ok=True)
def preview(path,eye,target):
    W,H=640,416;out=np.full((H,W,3),[38,48,56],np.uint8);z=np.full((H,W),np.inf)
    eye=pc(eye).astype(float);forward=norm(pc(target)-eye);right=norm(np.cross(forward,np.array([0.,1.,0.])));up=np.cross(right,forward)
    light=norm(np.array([.45,.8,.2]));white=np.ones((1,1,3),np.float32);black=np.zeros((1,1,3),np.float32)
    scene=trimesh.load(path,force='scene',process=False)
    faces=0
    for node in scene.graph.nodes_geometry:
        transform,key=scene.graph[node];m=scene.geometry[key].copy();m.apply_transform(transform)
        try:
            visual=m.visual.to_color() if m.visual.kind=='texture' else m.visual
            rgb=np.asarray(visual.vertex_colors)[:,:3].astype(float)/255.
        except Exception:rgb=np.tile([.55,.46,.33],(len(m.vertices),1))
        attrs=np.concatenate([rgb,np.zeros((len(rgb),4))],axis=1)[m.faces]
        tri=np.asarray(m.triangles,dtype=np.float64)
        draw(out,z,tri,attrs,white,white,black,0.,eye,right,up,forward,light,H*.5/math.tan(math.radians(63)/2),True)
        faces+=len(tri)
    assert np.isfinite(z).sum()>1000
    return Image.fromarray(out),faces
records=[]
for r in receipt['masters']:
    id=r['master'];s=load(S/id/'support.json');t=s['stairs'][0];u=np.array(t['up'],float);u/=np.linalg.norm(u)
    q=np.array(t['footprint']);e=(q[:,:2]@u).min();v=np.array([-u[1],u[0]]);mid=u*e+v*(q[:,:2]@v).mean()
    eye=[*(mid-u*1.15),1.60];target=[*(mid+u*1.6),1.45]
    if id=='house-220':
        # Narrow stair landing: use an actual verified route waypoint.
        route=np.asarray(r['route']['pointsENH']);lower=route[route[:,2]==0.]
        d=np.linalg.norm(lower[:,:2]-mid,axis=1)
        k=np.argmin(np.abs(d-.85)+np.where((mid-lower[:,:2])@u>.1,0.,10.))
        eye=[*lower[k,:2],1.6]
        target=[*(mid+u*.75),1.45]
    old=PUBLIC/A[r['oldAssetId']]['visual']['lods'][0]['uri'].lstrip('/')
    new=PUBLIC/'models/world-v4/sky/three-source-v1'/id/'d-r5-aligned/static.glb'
    a,ac=preview(old,eye,target);b,bc=preview(new,eye,target)
    pair=Image.new('RGB',(1280,456),(22,29,40));pair.paste(a,(0,40));pair.paste(b,(640,40))
    d=ImageDraw.Draw(pair);d.text((14,12),id+' | ORIGINAL stair aperture',fill='white');d.text((654,12),'ALIGNED aperture | same camera',fill='white')
    path=OUT/(id+'.png');pair.save(path,optimize=True)
    records.append({'house':id,'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'eyeENH':eye,'targetENH':target,'sourceTriangles':[ac,bc],'sourceHashes':[sha(old),sha(new)],'meanAbsolutePixelChange':float(np.abs(np.asarray(a,float)-np.asarray(b,float)).mean())})
    print('housing preview',id,ac,bc,round(records[-1]['meanAbsolutePixelChange'],3),flush=True)
dump(OUT/'index.json',{'renderer':'CPU reference render of actual static body meshes; same camera, original surface color; independent furniture and door leaf omitted from this aperture-only comparison; not game screenshots','shots':records})
