"""Per-room actual Cycles UV2 lightmap production with dependency cache.
Uses the existing C offline lighting adapter. Does not bind shader/authority.
"""
from pathlib import Path
import importlib.util,sys,json,hashlib,math
import numpy as np
from PIL import Image
spec=importlib.util.spec_from_file_location('lighting',Path(__file__).with_name('underground-native-lighting.py'))
L=importlib.util.module_from_spec(spec);spec.loader.exec_module(L)
bpy=L.bpy
ROOT=L.ROOT;PUBLIC=L.PUBLIC;SRC=L.SRC
BATCH=[
('camp-dormitory','lower'),('camp-dormitory','upper'),('camp-canteen','interior'),('camp-tool-house','interior'),('camp-infirmary','interior'),
('warrior-residence','lower'),('warrior-residence','upper'),('warrior-forge','interior'),('warrior-tavern','interior'),('warrior-market','interior'),
('return-cage-station','waiting'),('guard-vault-ring','arena'),('guard-vault-ring','vault-front'),
('palace-processional-hall','nave'),('palace-processional-hall','west-gallery'),('palace-processional-hall','east-gallery'),
('crystal-hall','west'),('crystal-hall','east'),('river-transfer','pump-room')]
def bake(name,region):
    manifest=L.read(PUBLIC/'native-fusion'/name/(name+'.chunk.json'));recipe=L.read(SRC/name/'recipe.json')
    a=next(x for x in manifest['assets'] if x['assetId'].endswith('.shell.'+region))
    assert a['kind']=='fixed-static',a['assetId']
    source=L.path_for(a['visual']['lods'][0]['uri'])
    root=PUBLIC/'native-lighting'/name;root.mkdir(parents=True,exist_ok=True)
    out=ROOT/'assets-source/world-v4/underground/native-lighting'/name
    dst=root/(region+'-uv2.glb');png=root/(region+'-lightmap-linear.png');receipt=out/(region+'-bake.json')
    # Scene geometry, all materials, lights and both adapter scripts included.
    dependencies=[str(bpy.app.version_string),L.sha(Path(__file__).read_bytes()),L.sha(Path(L.__file__).read_bytes()),L.sha(json.dumps(manifest,sort_keys=True).encode()),L.sha(json.dumps(recipe,sort_keys=True).encode())]
    for v in manifest['assets']:
        f=L.path_for(v['visual']['lods'][0]['uri'])
        dependencies.append(L.sha(f.read_bytes()))
    for f in sorted((PUBLIC/'native-materials').glob('*.png')):
        if f.name.endswith(('_BC.png','_N.png','_R.png')):dependencies.append(L.sha(f.read_bytes()))
    key=L.sha(json.dumps(dependencies).encode())
    if receipt.exists() and dst.exists() and png.exists():
        old=L.read(receipt)
        if old.get('dependencyHash')==key and old.get('uv2Sha256')==L.sha(dst.read_bytes()) and old.get('sha256')==L.sha(png.read_bytes()):
            print('ROOM_CACHE_HIT',name,region,flush=True);return
    mask,meta=L.uv2_asset(source,dst,1024)
    sc,m,r,shell,all_objects=L.assemble(name,{a['assetId']:dst})
    target_ids=[i['instanceId'] for i in m['instances'] if i['assetId']==a['assetId']]
    target=[o for o in shell if o.get('uwAssetId')==a['assetId'] and o.get('uwInstanceId') in target_ids]
    assert target,(name,region)
    # Bake only this immutable shell. All other actual meshes cast shadows;
    # movable gate/cage/door stays an independent object, never lightmapped.
    image=bpy.data.images.new('UW_room_irradiance',width=1024,height=1024,alpha=False,float_buffer=True,is_data=True)
    uv_names=set()
    for ob in target:
        assert len(ob.data.uv_layers)>=2
        uv=ob.data.uv_layers[1];ob.data.uv_layers.active=uv;uv.active_render=True;uv_names.add(uv.name)
        for ma in ob.data.materials:
            nodes=ma.node_tree.nodes;node=nodes.get('UW_OFFLINE_BAKE_TARGET') or nodes.new('ShaderNodeTexImage')
            node.name='UW_OFFLINE_BAKE_TARGET';node.image=image;nodes.active=node
    assert len(uv_names)==1
    bpy.ops.object.select_all(action='DESELECT')
    for ob in target:ob.select_set(True)
    bpy.context.view_layer.objects.active=target[0]
    sc.cycles.samples=16;sc.render.bake.target='IMAGE_TEXTURES';sc.render.bake.use_clear=True
    bpy.ops.object.bake(type='DIFFUSE',pass_filter={'DIRECT','INDIRECT'},margin=4,uv_layer=next(iter(uv_names)))
    pixels=np.empty(1024*1024*4,np.float32);image.pixels.foreach_get(pixels);rgb=pixels.reshape(1024,1024,4)[::-1,:,:3]
    assert np.isfinite(rgb).all()
    active=rgb[mask];nonzero=float(np.mean(np.max(active,axis=1)>1e-5))
    assert nonzero>.08 and active.std()>1e-5,(name,region,nonzero,active.std())
    scale=max(1.,float(np.max(active)))
    Image.fromarray(np.uint8(np.clip(rgb/scale,0,1)*255+.5),'RGB').save(png,optimize=True)
    meta.update(dependencyHash=key,texture=png.name,sha256=L.sha(png.read_bytes()),encoding='linear RGB8',linearScale=scale,texCoord=1,coveredPixels=int(mask.sum()),nonzeroIslandFraction=nonzero,irradianceMean=float(active.mean()),irradianceStd=float(active.std()),actualOccluderMeshes=len(all_objects)-len(target),lightCount=len([o for o in sc.objects if o.type=='LIGHT']),bakeEngine='Blender 4.4 Cycles DIFFUSE DIRECT+INDIRECT CPU 16 samples',sourceAssetId=a['assetId'],candidateOnly=True)
    L.dump(receipt,meta)
    print('ROOM_BAKED',name,region,meta['islands'],round(nonzero,3),png.stat().st_size,flush=True)
if __name__=='__main__':
    jobs=[tuple(x.split(':',1)) for x in sys.argv[1:]] or BATCH
    for job in jobs:bake(*job)
