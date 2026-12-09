"""Same-camera actual exterior LOD dependency comparison. CPU only,
approximate source material sampling; not game performance or screenshot."""
from sky_space_r2_common import *
from PIL import Image,ImageDraw
import io
src=Path(__file__).with_name('sky-space-r5-preview.py')
exec(compile(src.read_text(encoding='utf8').split("P='models/world-v4/'")[0],str(src),'exec'))
OUT=BASE/'review-d6-pre';P=OUT/'ship-previews';P.mkdir(exist_ok=True)
E=load(OUT/'registry-candidate.json');R=load(OUT/'room-streaming-candidate.json')
cache={};white=np.ones((1,1,3),np.float32);black=np.zeros((1,1,3),np.float32)
def geometry(v):
    u=v['uri']
    if u in cache:return cache[u]
    file=PUBLIC/u.lstrip('/');raw=file.read_bytes();assert sha(file)==E['resourceIndex'][u]['sha256']
    try:
        t,a,tex,occ,em,st,h=read_glb(raw,file);out=[(t,a,tex,occ,em,st)]
    except (KeyError,AssertionError,ValueError,TypeError):
        s=trimesh.load(io.BytesIO(raw),file_type='glb',force='scene',process=False,resolver=trimesh.resolvers.FilePathResolver(str(file.parent)))
        out=[]
        for node in s.graph.nodes_geometry:
            T,k=s.graph[node];m=s.geometry[k].copy();m.apply_transform(T)
            try:
                visual=m.visual.to_color() if m.visual.kind=='texture' else m.visual
                rgb=np.asarray(visual.vertex_colors)[:,:3].astype(float)/255.
            except Exception:rgb=np.tile([.5,.56,.59],(len(m.vertices),1))
            attrs=np.concatenate([rgb,np.zeros((len(rgb),4))],1)[m.faces]
            out.append((np.asarray(m.triangles),attrs,white,white,black,0.))
    cache[u]=out;return out
def render(vis,eye,target,fov):
    W,H=740,460;out=np.empty((H,W,3),np.uint8)
    for y in range(H):out[y,:,:]=np.array([32,46,62])+int(y/H*16)
    z=np.full((H,W),np.inf);eye=pc(eye).astype(float);f=norm(pc(target)-eye);r=norm(np.cross(f,[0.,1.,0.]));up=np.cross(r,f);light=norm(np.array([-.48,.80,.35]))
    tris=0
    for v in vis:
        t=v['transform'];x,y,zq,w=t['rotation'];# AB inverse ENH->PC
        q=[x,zq,-y,w];s=t['scale']
        M=trimesh.transformations.quaternion_matrix([q[3],*q[:3]])
        M[:3,:3]@=np.diag([s[0],s[2],s[1]]);M[:3,3]=pc(t['position'])
        for tri,at,tex,occ,em,st in geometry(v):
            tri=tri@M[:3,:3].T+M[:3,3]
            draw(out,z,np.ascontiguousarray(tri,np.float64),np.ascontiguousarray(at,np.float64),tex,occ,em,float(st),eye,r,up,f,light,H*.5/math.tan(math.radians(fov)/2),False);tris+=len(tri)
    return Image.fromarray(out),np.isfinite(z),tris
records=[]
for ship in R['ships']:
    k=ship['id'];near=ship['fullNear'];far=ship['exteriorFar']
    # Before: actual old far policy loads ALL original instances at their last LOD.
    old=[]
    for v in near:
        a=E['assetDefinitions'][v['assetId']];lod=a['visual']['lods'][-1]
        old.append({**v,'uri':lod['uri'],'level':lod['level']})
    # same exterior camera >128m from ship; narrow fov to inspect actual silhouettes.
    origin=np.array(next(v['transform']['position'] for v in near if v['placementId']=='port-'+k+'-exterior'))
    eye=(origin+[108,108,65]).tolist();target=(origin+[0,0,1.3]).tolist();fov=12
    a,ma,ta=render(old,eye,target,fov);b,mb,tb=render(far,eye,target,fov)
    union=(ma|mb).sum();iou=float((ma&mb).sum()/union);assert union>1000 and iou>.90,(k,iou)
    pair=Image.new('RGB',(1480,504),(23,31,42));pair.paste(a,(0,44));pair.paste(b,(740,44))
    dr=ImageDraw.Draw(pair);dr.text((15,14),'BEFORE: full cabin loaded by far tier',fill='white');dr.text((755,14),'AFTER: actual hull + glazing + existing nose proxy',fill='white')
    file=P/(k+'.png');pair.save(file,optimize=True)
    records.append({'ship':k,'path':file.relative_to(ROOT).as_posix(),'sha256':sha(file),'eyeENH':eye,'targetENH':target,'fov':fov,'beforeTriangles':ta,'afterTriangles':tb,'silhouetteIoU':iou,'beforePixels':int(ma.sum()),'afterPixels':int(mb.sum()),'fullNearUnchanged':ship['nearVisualIdentical'],'status':'same camera CPU rasterized mesh; approximate color and opaque glass; no runtime or GPU claim'})
    print('PASS',k,ta,tb,round(iou,4),flush=True)
dump(P/'index.json',{'candidateOnly':True,'mountAllowed':False,'records':records,'rule':'far visual approximation only; original near body and S untouched, all close glass/open hatch interior visibility retained'})
