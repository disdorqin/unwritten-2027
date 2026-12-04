"""Actual Blender Cycles offline preview and UV2 lightmap proof.
Uses D's shared bpy44 environment read-only. No engine or runtime light changes.
"""
from pathlib import Path
import sys,json,math,struct,hashlib,copy,collections
import numpy as np
from PIL import Image,ImageDraw
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/underground/native-fusion'
PUBLIC=ROOT/'public/models/world-v4/underground'
sys.path.insert(0,str(ROOT.parent/'window-d/.evidence/v4-sources/bpy44'))
import bpy
from mathutils import Vector,Matrix,Quaternion
def read(p):return json.loads(p.read_text(encoding='utf8'))
def dump(p,d):
    p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
def sha(data):return hashlib.sha256(data).hexdigest()
def glb_parse(data):
    n=struct.unpack_from('<I',data,12)[0];j=json.loads(data[20:20+n]);size=struct.unpack_from('<I',data,20+n)[0]
    assert data[24+n:28+n]==b'BIN\0'
    return j,bytearray(data[28+n:28+n+size])
def glb_pack(j,payload):
    j['buffers'][0]['byteLength']=len(payload);js=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode()
    js+=b' '*((-len(js))%4);payload+=b'\0'*((-len(payload))%4)
    return struct.pack('<4sII',b'glTF',2,28+len(js)+len(payload))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(payload),b'BIN\0')+payload
def uv2_asset(path,dst,size=512):
    data=path.read_bytes();j,buf=glb_parse(data)
    # The authored C shell has independent face vertices. Enumerate connected
    # triangle islands and pack each into a padded atlas cell, preserving
    # original per-face aspect ratio and every original position/normal/index.
    groups=[];prims=[];mask=Image.new('L',(size,size));draw=ImageDraw.Draw(mask)
    def arr(idx):
        a=j['accessors'][idx];v=j['bufferViews'][a['bufferView']]
        n={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']];dt={5126:'<f4',5125:'<u4',5123:'<u2'}[a['componentType']]
        assert not v.get('byteStride')
        return np.frombuffer(buf,dtype=dt,count=a['count']*n,offset=v.get('byteOffset',0)+a.get('byteOffset',0)).copy().reshape((-1,n))
    for mesh in j['meshes']:
        for p in mesh['primitives']:
            uv=arr(p['attributes']['TEXCOORD_0']);idx=arr(p['indices']).reshape(-1,3);adj=collections.defaultdict(set)
            for a,b,c in idx:
                adj[int(a)].update([int(b),int(c)]);adj[int(b)].update([int(a),int(c)]);adj[int(c)].update([int(a),int(b)])
            unseen=set(range(len(uv)));pnum=len(prims);prims.append((p,uv,idx,np.zeros_like(uv)))
            while unseen:
                seed=min(unseen);stack=[seed];component=[]
                while stack:
                    k=stack.pop()
                    if k not in unseen:continue
                    unseen.remove(k);component.append(k);stack.extend(adj[k])
                component.sort();groups.append((pnum,component))
    cols=math.ceil(math.sqrt(len(groups)));cell=size/cols;padding=5.
    assert cell>padding*2+2
    for i,(pnum,component) in enumerate(groups):
        p,uv,idx,out=prims[pnum];v=uv[component];lo=v.min(0);span=np.maximum(v.max(0)-lo,1e-6)
        scale=(cell-2*padding)/max(span)
        center=np.array([(i%cols+.5)*cell,(i//cols+.5)*cell])
        out[component]=((v-lo-span/2)*scale+center)/size
        ids=set(component)
        for tri in idx:
            if int(tri[0]) in ids:
                draw.polygon([tuple(out[k]*size) for k in tri],fill=255)
    original_length=len(buf)
    for p,uv,idx,out in prims:
        start=len(buf);raw=out.astype('<f4').tobytes();buf.extend(raw)
        j['bufferViews'].append(dict(buffer=0,byteOffset=start,byteLength=len(raw),target=34962))
        j['accessors'].append(dict(bufferView=len(j['bufferViews'])-1,componentType=5126,count=len(out),type='VEC2'))
        p['attributes']['TEXCOORD_1']=len(j['accessors'])-1
    final=glb_pack(j,buf)
    # Verify the original geometry payload is byte-identical.
    _,orig=glb_parse(data);_,new=glb_parse(final);assert orig==new[:original_length]
    dst.parent.mkdir(parents=True,exist_ok=True);dst.write_bytes(final)
    return np.array(mask)>0,dict(islands=len(groups),atlasSize=size,cellPixels=cell,paddingPixels=padding,geometryBufferBytes=original_length,sourceSha256=sha(data),uv2Sha256=sha(final))
def init():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc=bpy.context.scene;sc.render.engine='CYCLES';sc.cycles.device='CPU';sc.cycles.samples=12
    sc.cycles.use_denoising=True;sc.cycles.max_bounces=4;sc.cycles.diffuse_bounces=3
    sc.render.resolution_x=800;sc.render.resolution_y=480;sc.render.resolution_percentage=100
    sc.render.threads_mode='FIXED';sc.render.threads=4
    sc.render.image_settings.file_format='PNG';sc.render.image_settings.color_mode='RGB'
    sc.view_settings.view_transform='AgX'
    w=bpy.data.worlds.new('UW underground ambient');w.use_nodes=True
    w.node_tree.nodes['Background'].inputs['Color'].default_value=(.14,.18,.24,1)
    w.node_tree.nodes['Background'].inputs['Strength'].default_value=.18;sc.world=w
    return sc
def path_for(uri):return ROOT/'public'/uri.lstrip('/')
def assemble(name,override=None):
    sc=init()
    if name in ('mine-camp-connected','mine-camp-finished'):
        pack='mine-camp-finished' if name.endswith('finished') else 'mine-camp'
        assembly=read(ROOT/'assets-source/world-v4/underground/native-assembly'/pack/'assembly.json')
        m={'assets':[a for c in assembly['chunks'] for a in c['assets']],'instances':[i for c in assembly['chunks'] for i in c['instances']]}
        lamps=[]
        for p in assembly['placements']:
            base=SRC if p['source']=='native-fusion' else ROOT/'assets-source/world-v4/underground'
            recipe=read(base/p['pack']/'recipe.json')
            lamps.extend([[x+d for x,d in zip(l,p['offsetENH'])] for l in recipe['lamps']])
        r={'lamps':lamps}
    else:m=read(PUBLIC/'native-fusion'/name/(name+'.chunk.json'));r=read(SRC/name/'recipe.json')
    assets={a['assetId']:a for a in m['assets']}
    templates={};shell_objs=[];placed=[]
    for inst in m['instances']:
        aid=inst['assetId'];a=assets[aid];uri=a['visual']['lods'][0]['uri']
        path=override.get(aid,path_for(uri)) if override else path_for(uri)
        if aid not in templates:
            before=set(bpy.data.objects)
            bpy.ops.import_scene.gltf(filepath=str(path))
            bpy.context.view_layer.update()
            added=[o for o in bpy.data.objects if o not in before]
            templates[aid]=[(o.data,o.matrix_world.copy()) for o in added if o.type=='MESH']
            # Datablocks have no users briefly; Blender does not purge them.
            for o in added:bpy.data.objects.remove(o,do_unlink=True)
        tr=inst['transform'];q=tr['rotation'];s=tr['scale']
        transform=Matrix.Translation(Vector(tr['position']))@Quaternion((q[3],q[0],q[1],q[2])).to_matrix().to_4x4()@Matrix.Diagonal((s[0],s[2],s[1],1))
        for i,(mesh,mat) in enumerate(templates[aid]):
            ob=bpy.data.objects.new(inst['instanceId']+'.'+str(i),mesh);sc.collection.objects.link(ob);ob.matrix_world=transform@mat
            ob['uwAssetId']=aid;ob['uwInstanceId']=inst['instanceId']
            placed.append(ob)
            if '.shell.' in aid:shell_objs.append(ob)
    bpy.context.view_layer.update()
    for i,l in enumerate(r['lamps']):
        # Physical source locations, warm point light, not a runtime emitter.
        # The previous point lay INSIDE the opaque lamp box/flame mesh.
        # Offset the actual light source into the aisle (or above the coals),
        # retaining the fixture itself and keeping direct visibility honest.
        e,n,h=l
        if name=='mine-m1':loc=[e,n-.48,h-.10];energy=195
        elif name in ('mine-camp-link','mine-camp-connected','mine-camp-finished'):loc=[e,n-.40,h-.08];energy=150
        elif name=='dwarf-column-hall':loc=[e,n,h+.55];energy=250
        else:loc=[e,n-.35,h+.10];energy=150
        point(sc,'lantern-'+str(i),loc,energy,(1.,.70,.40),.23)
    if name=='cave-falls':
        # Offline art illumination for the scene's visible water and stone.
        for i,p in enumerate(((3.5,5.25,3.8),(9.0,5.25,3.7),(15.5,5.25,3.6),(20.5,9.75,3.5),(1.5,7.6,3.2),(6.75,12.7,4.4))):
            point(sc,'cave-fill-'+str(i),p,135,(.55,.80,1.),.35)
    return sc,m,r,shell_objs,placed
def point(sc,name,loc,energy,color,radius):
    data=bpy.data.lights.new(name,'POINT');data.energy=energy;data.color=color;data.shadow_soft_size=radius
    ob=bpy.data.objects.new(name,data);sc.collection.objects.link(ob);ob.location=loc
    return ob
def camera(sc,eye,target,name='near'):
    cam=bpy.data.cameras.new(name);cam.lens=23;cam.clip_start=.04;cam.clip_end=160
    ob=bpy.data.objects.new(name,cam);sc.collection.objects.link(ob);ob.location=eye
    ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler();sc.camera=ob
    return ob
def render(name):
    sc,m,r,shell,all_objects=assemble(name)
    shots={'mine-m1':([1.3,10.5,1.65],[17,10.5,1.65]),'cave-falls':([4.1,5.25,1.65],[1.5,8.25,1.4]),'dwarf-column-hall':([24,10.2,1.65],[24,18.2,2.05]),'mine-camp-link':([.65,0,1.65],[5.7,0,1.65]),'mine-camp-connected':([36.65,10.5,1.65],[50,13.8,1.85])}
    shots.update({'mine-camp-finished':([36.65,10.5,1.65],[50,13.8,1.85]),
        'camp-dormitory':([4,.9,1.65],[3.3,7.8,1.45]),'camp-canteen':([4.5,.9,1.65],[4.5,7.6,1.45]),
        'camp-tool-house':([4.5,.9,1.65],[1.65,6,1.2]),'camp-infirmary':([4.5,.9,1.65],[7.6,6.2,1.3]),
        'warrior-forge':([4.5,.9,1.65],[1.6,6.7,1.4]),'warrior-tavern':([4.5,.9,1.65],[2,7.6,1.4]),
        'warrior-market':([4.5,.9,1.65],[4.5,7.6,1.4]),'warrior-residence':([4,.9,1.65],[3.3,7.8,1.45]),
        'return-cage-station':([9,4.2,1.65],[9,12,1.7]),'guard-vault-ring':([18,12,1.65],[18,34,2.1]),
        'warrior-wall-loop':([4.1,17.6,4.65],[25.9,17.6,4.8]),'palace-processional-hall':([14,5,1.65],[14,31.5,2.3]),
        'crystal-hall':([5,6,1.65],[14,9,1.4]),'river-transfer':([6.5,8,1.65],[14,8,.35])})
    eye,target=shots[name];camera(sc,eye,target)
    point(sc,'preview-only-camera-fill',[eye[0],eye[1],eye[2]+.1],65,(.76,.84,1),.35)
    # Only art preview fill lights (not present in the actual bake).
    if name=='mine-m1':
        for x in (1.4,7.5,15.,23.,30.5):
            point(sc,'preview-bounce-'+str(x),[x,10.5,3.45],65,(.78,.86,1),.40)
    if name=='dwarf-column-hall':
        for p in ([24,10.0,5.2],[24,18.0,5.2],[31.2,14,5.2]):
            point(sc,'preview-hall-bounce-'+str(p),p,130,(.76,.84,1),.55)
    if name in ('mine-camp-connected','mine-camp-finished'):
        for p in ([40.2,10.5,3.7],[45.2,10.5,4.4],[52,12,4.4],[55,19,5.5]):
            point(sc,'preview-camp-fill-'+str(p),p,240,(.84,.88,1),.6)
        dst=ROOT/'assets-source/world-v4/underground/native-assembly'/('mine-camp-finished' if name.endswith('finished') else 'mine-camp')/'connected-cycles-preview.png'
    else:
        if name in ('guard-vault-ring','palace-processional-hall'):
            for p in ([18 if name=='guard-vault-ring' else 14,12,6.2],[18 if name=='guard-vault-ring' else 14,25,6.2]):
                point(sc,'preview-vault-fill-'+str(p),p,180,(.72,.85,1),.6)
        dst=SRC/name/'textured-cycles-preview.png'
    sc.render.filepath=str(dst)
    bpy.ops.render.render(write_still=True)
    assert dst.exists()
    im=np.array(Image.open(dst));assert im.std()>3
    print('CYCLES_PREVIEW',name,len(all_objects),dst.name,im.shape,round(float(im.mean()),2),flush=True)
def bake_link():
    name='mine-camp-link';root=PUBLIC/'native-lighting'/name;root.mkdir(parents=True,exist_ok=True)
    manifest=read(PUBLIC/'native-fusion'/name/(name+'.chunk.json'))
    a=next(a for a in manifest['assets'] if '.shell.' in a['assetId']);source=path_for(a['visual']['lods'][0]['uri'])
    dst=root/'passage-uv2.glb';mask,meta=uv2_asset(source,dst)
    sc,m,r,shell,all_objects=assemble(name,{a['assetId']:dst})
    # All imported shell objects use the disjoint UV2 atlas. Keep the
    # original native timber/rock instance meshes as actual ray occluders.
    assert shell
    image=bpy.data.images.new('UW_C_Link_LinearIrradiance',width=512,height=512,alpha=False,float_buffer=True,is_data=True)
    uv_names=set()
    for ob in shell:
        assert len(ob.data.uv_layers)>=2,(ob.name,[u.name for u in ob.data.uv_layers])
        uv=ob.data.uv_layers[1];ob.data.uv_layers.active=uv;uv.active_render=True;uv_names.add(uv.name)
        for ma in ob.data.materials:
            assert ma and ma.use_nodes
            nodes=ma.node_tree.nodes
            node=nodes.get('UW_OFFLINE_BAKE_TARGET') or nodes.new('ShaderNodeTexImage')
            node.name='UW_OFFLINE_BAKE_TARGET';node.image=image;nodes.active=node
    assert len(uv_names)==1,uv_names
    bpy.ops.object.select_all(action='DESELECT')
    for ob in shell:ob.select_set(True)
    bpy.context.view_layer.objects.active=shell[0]
    sc.cycles.samples=32
    sc.render.bake.target='IMAGE_TEXTURES';sc.render.bake.use_clear=True
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=4,uv_layer=next(iter(uv_names)))
    pixels=np.empty(512*512*4,np.float32);image.pixels.foreach_get(pixels)
    rgb=pixels.reshape(512,512,4)[::-1,:,:3]
    assert np.isfinite(rgb).all()
    active=rgb[mask];nonzero=float(np.mean(np.max(active,axis=1)>1e-5))
    assert nonzero>.25 and active.std()>1e-5,(nonzero,active.std(),active.min(),active.max())
    linear_scale=max(1.,float(np.max(active)))
    ldr=np.uint8(np.clip(rgb/linear_scale,0,1)*255+.5)
    png=root/'passage-lightmap-linear.png';Image.fromarray(ldr,'RGB').save(png,optimize=True)
    meta.update(texture=png.name,sha256=sha(png.read_bytes()),encoding='linear RGB8; multiply sampled values by linearScale',linearScale=linear_scale,texCoord=1,nonzeroIslandFraction=nonzero,coveredPixels=int(mask.sum()),irradianceMean=float(active.mean()),irradianceStd=float(active.std()),actualOccluderMeshes=len(all_objects)-len(shell),lightCount=len(r['lamps']),bakeLightPositions=[list(o.location) for o in sc.objects if o.type=='LIGHT'],bakeEngine='Blender 4.4 Cycles DIFFUSE DIRECT+INDIRECT, CPU, 32 samples',sourceAssetId=a['assetId'],candidateOnly=True,authority='not bound by engine; original support unchanged')
    dump(ROOT/'assets-source/world-v4/underground/native-lighting/mine-camp-link/bake.json',meta)
    print('REAL_LIGHTMAP',json.dumps(meta),flush=True)
if __name__=='__main__':
    if len(sys.argv)==2 and sys.argv[1]=='bake-link':bake_link()
    else:
        for n in sys.argv[1:] or ['mine-m1','cave-falls','dwarf-column-hall','mine-camp-link']:render(n)
