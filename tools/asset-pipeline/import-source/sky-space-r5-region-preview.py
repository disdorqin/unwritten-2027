"""Actual selected world placement preview pairs, no game host required.
CPU reference rasterizer reuses prior R5 shader approximation. Source
texture colors are sampled at vertices for imported multi-material models;
D one-mesh PBR/AO GLBs use actual UV/texture data. No GPU/engine claim."""
from sky_space_r2_common import *
from PIL import Image,ImageDraw
import io,subprocess
src=Path(__file__).with_name('sky-space-r5-preview.py')
exec(compile(src.read_text(encoding='utf8').split("P='models/world-v4/'")[0],str(src),'exec'))
OUT=BASE/'review-d-r5'/'region-previews';OUT.mkdir(parents=True,exist_ok=True)
BASELINE='4929ec51d'
def fromgit(path):
    return subprocess.check_output(['git','show',BASELINE+':'+path],cwd=ROOT)
def inventory(old):
    path='assets-source/world-v4/review-d-r3/selection.json'
    sel=json.loads(fromgit(path)) if old else load(ROOT/path)
    A={};I=[]
    for pkg,entries in sel['packages'].items():
        if pkg.endswith('-parent-r3') or pkg.endswith('orbital-proxies-r3'):continue
        for e in entries:
            p=ROOT/e['path'];c=load(p) if p.is_file() and sha(p)==e['sha256'] else json.loads(fromgit(e['path'])) if old else None
            assert c is not None
            for a in c['assets']:A[a['assetId']]=a
            for i in c['instances']:
                if e['includedInstances']=='all' or i['instanceId'] in e['includedInstances']:I.append((pkg,i))
    integrity='assets-source/world-v4/review-d-r3/integrity.json'
    inv=json.loads(fromgit(integrity)) if old else load(ROOT/integrity)
    return A,I,inv['visualFiles']
inventories=[inventory(True),inventory(False)]
mesh_cache={}
white=np.ones((1,1,3),np.float32);black=np.zeros((1,1,3),np.float32)
def parts(uri,expect):
    key=(uri,expect)
    if key in mesh_cache:return mesh_cache[key]
    p=PUBLIC/uri.lstrip('/')
    raw=p.read_bytes()
    if hashlib.sha256(raw).hexdigest()!=expect:raw=fromgit(p.relative_to(ROOT).as_posix())
    assert hashlib.sha256(raw).hexdigest()==expect
    try:
        t,a,tex,occ,em,st,h=read_glb(raw,p);out=[(t,a,tex,occ,em,st)]
    except (KeyError,AssertionError,ValueError,TypeError):
        # For source models keep actual source transforms and sample the
        # original materials at vertices; no fake replacement mesh.
        s=trimesh.load(io.BytesIO(raw),file_type='glb',force='scene',process=False,resolver=trimesh.resolvers.FilePathResolver(str(p.parent)))
        out=[]
        for node in s.graph.nodes_geometry:
            T,k=s.graph[node];m=s.geometry[k].copy();m.apply_transform(T)
            try:
                visual=m.visual.to_color() if m.visual.kind=='texture' else m.visual
                rgb=np.asarray(visual.vertex_colors)[:,:3].astype(float)/255.
            except Exception:
                rgb=np.tile([.5,.56,.59],(len(m.vertices),1))
            attrs=np.concatenate([rgb,np.zeros((len(rgb),4))],1)[m.faces]
            out.append((np.asarray(m.triangles),attrs,white,white,black,0.))
    mesh_cache[key]=out;return out
def render(shot,old):
    A,I,H=inventories[0 if old else 1]
    W,Hh=780,470;out=np.empty((Hh,W,3),np.uint8)
    for y in range(Hh):out[y,:,:]=np.array([35,48,64])+int(y/Hh*24)
    z=np.full((Hh,W),np.inf);eye=pc(shot['eye']).astype(float);f=norm(pc(shot['target'])-eye);right=norm(np.cross(f,np.array([0.,1.,0.])));up=np.cross(right,f)
    light=norm(np.array([-.48,.80,.35]) if not shot.get('inside') else np.array([.45,.80,.20]))
    focal=Hh*.5/math.tan(math.radians(shot['fov'])/2)
    lo=np.array(shot['box'][0]);hi=np.array(shot['box'][1]);count=tris=0;records=[]
    for pkg,i in I:
        if pkg not in shot['packages']:continue
        a=A[i['assetId']];t=i['transform'];q=t['rotation'];ang=2*math.atan2(q[1],q[3]);scale=t['scale']
        b=aabb(a['visual']['bounds'],t['position'],ang,(scale[0],scale[2],scale[1]))
        if np.any(np.array(b['min'])>hi) or np.any(np.array(b['max'])<lo):continue
        center=pc((np.array(b['min'])+b['max'])/2);radius=np.linalg.norm(np.array(b['max'])-b['min'])/2
        delta=center-eye;depth=delta@f
        if depth+radius<=.1:continue
        if abs(delta@right)>max(0,depth)*W/2/focal+radius*1.5 or abs(delta@up)>max(0,depth)*Hh/2/focal+radius*1.5:continue
        lod=min(len(a['visual']['lods'])-1,1 if np.linalg.norm(delta)>shot.get('far',95) else 0)
        uri=a['visual']['lods'][lod]['uri'];h=H[uri]['sha256']
        M=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
        M[:3,:3]@=np.diag(scale);M[:3,3]=pc(t['position'])
        for tri,attrs,tex,occ,em,st in parts(uri,h):
            v=tri@M[:3,:3].T+M[:3,3]
            draw(out,z,np.ascontiguousarray(v,np.float64),np.ascontiguousarray(attrs,np.float64),tex,occ,em,float(st),eye,right,up,f,light,focal,bool(shot.get('inside')))
            tris+=len(tri)
        records.append({'instanceId':i['instanceId'],'assetId':i['assetId'],'lod':lod,'sha256':h})
        count+=1
    assert count>0 and np.isfinite(z).sum()>1000
    return Image.fromarray(out),{'instances':count,'triangles':tris,'pixels':int(np.isfinite(z).sum()),'actualSelection':records}
sky=['sky/main-island-r2','sky/residential-island-main-link-v2','sky/functional-islands-v1','sky/core-link-r3','sky/civic-r3']
station=['space/weiyang-service-r2','space/weiyang-expedition-r3']
shots=[
 {'id':'main-east-ring','packages':sky,'eye':[101,-150,754.2],'target':[101,-83,751.0],'fov':62,'box':[[72,-180,720],[120,-60,790]]},
 {'id':'residential-craft-crossing','packages':sky,'eye':[240,64,758.0],'target':[330,64,751.0],'fov':54,'box':[[218,28,714],[430,100,790]]},
 {'id':'ecology-bridge-head','packages':sky,'eye':[192,180,754.5],'target':[174,221,752.0],'fov':65,'box':[[128,170,710],[256,260,790]]},
 {'id':'station-lower-spine','packages':station,'eye':[-20,0,-4.35],'target':[7,0,-4.3],'fov':68,'box':[[-25,-17,-6.6],[24,17,-2.3]],'inside':True,'far':80},
 {'id':'expedition-port-overview','packages':station,'eye':[65,45,22],'target':[94,0,-4.0],'fov':57,'box':[[64,-80,-8],[130,80,18]],'far':90},
 {'id':'garden-launch-island','packages':['alien/x04-garden-pillar-sanctuary'],'eye':[292,268,65],'target':[270,283,42],'fov':55,'box':[[238,235,15],[306,320,60]]},
 {'id':'fleet-escort-markers','packages':['space/fleet-r3'],'eye':[0,440,13],'target':[0,900,0],'fov':63,'box':[[-350,440,-150],[350,1500,150]],'far':170}]
import sys
names=sys.argv[1:];records=[]
for shot in shots:
    if names and shot['id'] not in names:continue
    a,aa=render(shot,True);b,bb=render(shot,False)
    pair=Image.new('RGB',(1560,514),(24,33,45));pair.paste(a,(0,44));pair.paste(b,(780,44))
    d=ImageDraw.Draw(pair);d.text((14,12),'BEFORE '+BASELINE+' | '+shot['id'],fill='white');d.text((794,12),'AFTER R5 close | identical camera',fill='white')
    p=OUT/(shot['id']+'.png');pair.save(p,optimize=True)
    records.append({'shot':shot,'path':p.relative_to(ROOT).as_posix(),'sha256':sha(p),'baseline':BASELINE,'before':aa,'after':bb,'meanPixelDelta':float(np.abs(np.asarray(a,float)-np.asarray(b,float)).mean())})
    print('region preview',shot['id'],aa['instances'],bb['instances'],aa['triangles'],bb['triangles'],round(records[-1]['meanPixelDelta'],3),flush=True)
if not names:dump(OUT/'index.json',{'status':'CPU reference render of actual selected assemblies, identical cameras; approximate source material sampling, no live engine/GPU','shots':records})
