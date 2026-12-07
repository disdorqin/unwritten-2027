"""Actual incremental lightmaps in the retained base room context.
CPU-only existing Blender adapter. Reuse source lamp points and occluders;
no stand-alone floating-room bake, no runtime material binding."""
from pathlib import Path
import importlib.util,sys,json,math
import numpy as np
from PIL import Image
s=importlib.util.spec_from_file_location('lighting',Path(__file__).with_name('underground-native-lighting.py'))
L=importlib.util.module_from_spec(s);s.loader.exec_module(L)
bpy=L.bpy;from mathutils import Vector,Matrix,Quaternion
ROOT=L.ROOT;BASE=ROOT/'assets-source/world-v4/underground/c6-pre'
R=L.read(BASE/'registry-candidate.json')
OVER={x['pack']:x for x in L.read(BASE/'f1-interiors.json')['overlays']};x=L.read(BASE/'f1-upper-ring.json');OVER[x['pack']]=x
JOBS={
 'f1-west-warehouse-rooms':('store-partitions',[8,22,1.65],[8,28,1.65]),
 'f1-ship-compartments':('bulkheads',[35.5,36,1.65],[35.5,29.5,1.65]),
 'f1-upper-wall-loop':('new-gallery',[8,15,4.65],[20,10.5,4.65]),
}
def digest(f):return L.sha(f.read_bytes())
def q(q):return Quaternion((q[3],q[0],q[1],q[2]))
def pose(t):return Matrix.Translation(Vector(t['position']))@q(t['rotation']).to_matrix().to_4x4()@Matrix.Diagonal((*t['scale'],1))
def job(name):
    o=OVER[name];region,eye,target=JOBS[name]
    base=next(c for c in R['registryPayload']['chunks'] if c['chunkId']==o['baseChunk'])
    bname=next(c['pack'] for g in R['regions'] for c in g['rooms'] if c['chunkId']==o['baseChunk'])
    baseRecipe=L.read(L.SRC/bname/'recipe.json');overlay=L.read(ROOT/o['manifest'])
    assert digest(ROOT/o['manifest'])==o['manifestSha256']
    asset=next(a for a in overlay['assets'] if a['assetId'].endswith('.shell.'+region))
    assert asset['kind']=='fixed-static';source=L.path_for(asset['visual']['lods'][0]['uri'])
    out=L.PUBLIC/'native-lighting'/name;out.mkdir(parents=True,exist_ok=True)
    ev=ROOT/'assets-source/world-v4/underground/native-lighting'/name;ev.mkdir(parents=True,exist_ok=True)
    uv2=out/(region+'-uv2.glb');png=out/(region+'-lightmap-linear.png')
    mask,meta=L.uv2_asset(source,uv2,512)
    sc=L.init();sc.cycles.samples=12;sc.render.resolution_x=480;sc.render.resolution_y=300
    O={'position':o['worldOrigin'],'rotation':o['rotation'],'scale':[1,1,1]};inv=pose(O).inverted()
    basePose=base['instances'][0]['transform'];assert np.linalg.norm(np.array(basePose['position'])-np.array(O['position']))<1e-6
    # Exact world ENH placement of retained base and overlay, converted once to
    # the overlay local frame. Blender importer has already converted glTF XYZ.
    defs={a['assetId']:a for a in base['assets']+overlay['assets']}
    templates={};placed=[];targets=[];baseObjs=[];overlayObjs=[];retiredObjs=[];deps={}
    def file(p):
        p=Path(p);deps[p.relative_to(ROOT).as_posix()]=dict(sha256=digest(p),bytes=p.stat().st_size)
    def instantiate(i,t,isOverlay):
        aid=i['assetId'];a=defs[aid];p=L.path_for(a['visual']['lods'][0]['uri']);file(p)
        gltf,_=L.glb_parse(p.read_bytes())
        for image in gltf.get('images',[]):
            if image.get('uri') and not image['uri'].startswith('data:'):file((p.parent/image['uri']).resolve())
        if aid not in templates:
            actual=uv2 if aid==asset['assetId'] else p
            before=set(bpy.data.objects);bpy.ops.import_scene.gltf(filepath=str(actual));bpy.context.view_layer.update()
            added=[o for o in bpy.data.objects if o not in before]
            templates[aid]=[(ob.data,ob.matrix_world.copy()) for ob in added if ob.type=='MESH']
            for ob in added:bpy.data.objects.remove(ob,do_unlink=True)
        for k,(mesh,m) in enumerate(templates[aid]):
            ob=bpy.data.objects.new(i['instanceId']+'.'+str(k),mesh);sc.collection.objects.link(ob)
            ob.matrix_world=inv@t@m;ob['uwAssetId']=aid;ob['uwInstanceId']=i['instanceId'];placed.append(ob)
            (overlayObjs if isOverlay else baseObjs).append(ob)
            if isOverlay and aid==asset['assetId']:targets.append(ob)
    for i in base['instances']:
        if i['assetId']==o.get('omitAsset'):continue
        instantiate(i,pose(i['transform']),False)
    for i in overlay['instances']:instantiate(i,pose(O)@pose(i['transform']),True)
    assert targets and baseObjs and overlayObjs
    bpy.context.view_layer.update()
    lamps=[]
    for j,l in enumerate(baseRecipe['lamps']):
        p=inv@pose(basePose)@Vector([l[0],l[1]-.35,l[2]+.10])
        lamps.append(list(p));L.point(sc,'source-lantern-'+str(j),p,150,(1.,.70,.40),.23)
    assert lamps
    image=bpy.data.images.new('UW_C10_actual_irradiance',width=512,height=512,alpha=False,float_buffer=True,is_data=True)
    uvnames=set()
    for ob in targets:
        assert len(ob.data.uv_layers)>=2
        uv=ob.data.uv_layers[1];ob.data.uv_layers.active=uv;uv.active_render=True;uvnames.add(uv.name)
        for ma in ob.data.materials:
            nodes=ma.node_tree.nodes;n=nodes.get('UW_OFFLINE_BAKE_TARGET') or nodes.new('ShaderNodeTexImage')
            n.name='UW_OFFLINE_BAKE_TARGET';n.image=image;nodes.active=n
    assert len(uvnames)==1
    bpy.ops.object.select_all(action='DESELECT')
    for ob in targets:ob.select_set(True)
    bpy.context.view_layer.objects.active=targets[0];sc.render.bake.target='IMAGE_TEXTURES';sc.render.bake.use_clear=True
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=4,uv_layer=next(iter(uvnames)))
    pix=np.empty(512*512*4,np.float32);image.pixels.foreach_get(pix);rgb=pix.reshape(512,512,4)[::-1,:,:3];active=rgb[mask]
    assert np.isfinite(active).all();fraction=float(np.mean(np.max(active,axis=1)>1e-5));std=float(active.std())
    assert fraction>.08 and std>1e-5,(name,fraction,std)
    scale=max(1.,float(active.max()));Image.fromarray(np.uint8(np.clip(rgb/scale,0,1)*255+.5),'RGB').save(png,optimize=True)
    # Same camera and physical light inputs; base-only vs actual overlay.
    # No preview fill, no runtime claims. Restore original UV0 for materials.
    for ob in targets:ob.data.uv_layers.active=ob.data.uv_layers[0];ob.data.uv_layers[0].active_render=True
    L.camera(sc,eye,target);sc.cycles.samples=8
    before=ev/'base-context-preview.png';after=ev/'overlay-context-preview.png'
    for i in base['instances']:
        if i['assetId']==o.get('omitAsset'):
            start=len(placed);instantiate(i,pose(i['transform']),False);retiredObjs.extend(placed[start:]);del baseObjs[-len(placed[start:]):];del placed[start:]
    for ob in overlayObjs:ob.hide_render=True
    sc.render.filepath=str(before);bpy.ops.render.render(write_still=True)
    for ob in retiredObjs:ob.hide_render=True
    for ob in overlayObjs:ob.hide_render=False
    sc.render.filepath=str(after);bpy.ops.render.render(write_still=True)
    a=np.array(Image.open(before).convert('RGB'),dtype=float);b=np.array(Image.open(after).convert('RGB'),dtype=float)
    assert a.std()>1 and b.std()>1
    for f in [ROOT/o['manifest'],L.SRC/bname/'recipe.json',L.SRC/name/'recipe.json',Path(__file__),Path(L.__file__)]:
        file(f)
    for p in sorted((L.PUBLIC/'native-materials').glob('*.png')):
        if p.name.endswith(('_BC.png','_N.png','_R.png')):file(p)
    meta.update(candidateOnly=True,mountAllowed=False,sourceAssetId=asset['assetId'],sourceUri=asset['visual']['lods'][0]['uri'],uv2Uri='/'+uv2.relative_to(ROOT/'public').as_posix(),textureUri='/'+png.relative_to(ROOT/'public').as_posix(),textureSha256=digest(png),encoding='linear RGB8',linearScale=scale,texCoord=1,coveredPixels=int(mask.sum()),nonzeroIslandFraction=fraction,irradianceMean=float(active.mean()),irradianceStd=std,actualBaseMeshes=len(baseObjs),retiredMeshesBeforeOnly=len(retiredObjs),actualOverlayMeshes=len(overlayObjs),targetMeshes=len(targets),actualOccluderMeshes=len(placed)-len(targets),baseChunk=o['baseChunk'],omitOldAsset=o.get('omitAsset'),physicalLampPositions=lamps,previewCamera={'eye':eye,'target':target},previews=[dict(path=f.relative_to(ROOT).as_posix(),sha256=digest(f),bytes=f.stat().st_size) for f in [before,after]],previewImageMeanBefore=float(a.mean()),previewImageMeanAfter=float(b.mean()),previewMeanAbsPixelDiff=float(np.abs(a-b).mean()),sourceDeps=deps,sourceDepsSha256=L.sha(json.dumps(deps,sort_keys=True).encode()),bakeEngine='Blender '+bpy.app.version_string+' Cycles CPU diffuse DIRECT+INDIRECT 12 samples; same-camera before/after 8 samples',scope='UV2 matched static LOD0 only; old and overlay source lights, actual base retained occluders; no runtime bind, no gameplay unlock')
    L.dump(ev/(region+'-context-bake.json'),meta)
    print('C10_CONTEXT',json.dumps(dict(pack=name,asset=asset['assetId'],islands=meta['islands'],nonzero=fraction,baseMeshes=len(baseObjs),overlayMeshes=len(overlayObjs),lampCount=len(lamps),diff=meta['previewMeanAbsPixelDiff'],beforeMean=meta['previewImageMeanBefore'],afterMean=meta['previewImageMeanAfter'],uv2Bytes=uv2.stat().st_size,mapBytes=png.stat().st_size),ensure_ascii=False),flush=True)
if __name__=='__main__':
    for n in sys.argv[1:]:job(n)
