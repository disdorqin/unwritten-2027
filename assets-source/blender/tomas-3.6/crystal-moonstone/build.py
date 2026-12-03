import bpy, math, json, struct, pathlib, random
from mathutils import Vector
out=pathlib.Path(__file__).resolve().parent; out.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.unit_settings.scale_length=1.0
assetcol=bpy.data.collections.new('GAME — Moonstone wall relief'); scene.collection.children.link(assetcol)
preview=bpy.data.collections.new('PREVIEW ONLY — do not export'); scene.collection.children.link(preview)
def lin(hex):
    c=tuple(int(hex[i:i+2],16)/255 for i in (0,2,4))
    return tuple(x/12.92 if x <= .04045 else ((x+.055)/1.055)**2.4 for x in c)
def mat(name,hex,rough=.9,metal=0):
    m=bpy.data.materials.new(name); m.use_nodes=True
    c=(*lin(hex),1); m.diffuse_color=c
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=c; bs.inputs['Roughness'].default_value=rough; bs.inputs['Metallic'].default_value=metal
    return m
mats=[mat('R30 | graphite slate', '414B52',.96),mat('R30 | moonstone host rock', '687476',.92),mat('R30 | cold silver split-face','929FA0',.86),mat('R30 | muted mineral seam','6F9C9A',.73)]
verts=[]; faces=[]; mids=[]
def stratum(poly,dist,idx,rear=-.024):
    # Independent solids share one mesh and four materials. No modifiers or UV/texture dependencies.
    start=len(verts); ln=len(poly)
    if isinstance(dist,(float,int)): dist=[dist]*ln
    verts.extend((rear,y,z) for y,z in poly); verts.extend((d,y,z) for (y,z),d in zip(poly,dist))
    faces.append(tuple(start+i for i in reversed(range(ln)))); mids.append(idx)
    # Fan triangulation avoids non-planar n-gon export; profiles are convex.
    for i in range(1,ln-1):
        faces.append((start+ln,start+ln+i,start+ln+i+1)); mids.append(idx)
    for i in range(ln):
        j=(i+1)%ln; faces.append((start+i,start+j,start+ln+j,start+ln+i)); mids.append(idx)
def slab(y0,y1,z0,z1,lean,deep,mi,phase,jitter=True):
    w=y1-y0; h=z1-z0
    profile=[(y0,z0+.18*h),(y0+.16*w,z0),(y1-.16*w+lean,z0+.06*h),(y1+lean,z0+.49*h),
             (y1-.11*w,z1-.12*h),(y1-.35*w,z1),(y0+.10*w,z1-.16*h)]
    depths=[deep+(0.028*math.sin(phase+k*1.33) if jitter else 0) for k in range(7)]
    stratum(profile,depths,mi)
def back_panel(sign):
    profile=[(1.37,.26),(2.13,.18),(2.60,.46),(2.61,4.63),(2.40,4.89),(1.49,4.74),(1.34,3.62),(1.39,1.82)]
    points=[(sign*y,z) for y,z in profile]
    # Guarantee winding facing +east on both shoulders.
    if sign<0: points.reverse()
    stratum(points,.078,0)
back_panel(-1); back_panel(1)
# Stepped metamorphic bands, offset between both walls rather than mirrored noise.
rng=random.Random(36)
for col,sgn in enumerate((-1,1)):
    for i in range(10):
        z=.39+i*.421+(col*.06 if i%3 else -.055)
        inner=1.49+.17*math.sin(i*.76+col*.81)+(.10 if i in (3,7) else 0)
        outer=2.55-.10*math.sin(i*1.1+col*.5)-(.095 if i in (0,9) else 0)
        center=(sgn*inner,sgn*outer); y0,y1=sorted(center)
        slab(y0,y1,z,z+(.28 if i%4!=1 else .33),sgn*.10,(.19,.31,.23,.34,.19)[(i+2*col)%5],[1,2,1,0,1,2][(i+col)%6],i+col)
        if i in (1,3,6,9):
            y0,y1=sorted((sgn*(inner+.12),sgn*(outer-.12)))
            slab(y0,y1,z+.303,z+.34,sgn*.08,.344 if i%2 else .383,2 if i%3 else 3,i+.3)
# Thin discontinuous crossbeds knit shoulders to the existing pale face.
# Do not cover the center sightline, sockets, top crown or foot path.
for y0,y1,z0,d,idx in [(-1.57,-.87,.35,.28,1),(-.83,-.23,.46,.19,2),(.07,.88,.28,.21,1),
                       (.88,1.60,.46,.29,2),(-1.60,-1.00,4.69,.21,1),(.98,1.60,4.65,.24,1)]:
    slab(y0,y1,z0,z0+.13,.09,d,idx,y0)
# Three mineral lenticles hug existing shoulders. No emission, reflective map or new light.
for y,z,h,d in [(-1.84,1.47,.14,.405),(1.76,2.74,.11,.405),(-2.13,3.65,.12,.403)]:
    stratum([(y-.28,z),(y-.07,z-.036),(y+.19,z+.015),(y+.31,z+h*.43),
             (y+.14,z+h*.68),(y-.09,z+h)], [d-.020,d-.015,d,d,d-.014,d-.02],3,rear=.16)
mesh=bpy.data.meshes.new('Moonstone stratified relief — combined')
mesh.from_pydata(verts,[],faces); mesh.update(); mesh.validate(verbose=True)
for m in mats: mesh.materials.append(m)
for p,m in zip(mesh.polygons,mids): p.material_index=m; p.use_smooth=False
obj=bpy.data.objects.new('R30_Crystal_Moonstone_Aperture_Veneer',mesh);assetcol.objects.link(obj)
obj['description']='Original 3.6 Blender asset, side-trail visual-only wall relief. One unit is one metre. No collider or lights.'
obj['game_anchor_local_ENH']='east=-53.24, north=56, height=crystalCavernTrailHeight(56); attach to cavern visual root. glTF local axes X east, Y up, Z minus north.'
obj['game_scope']='Existing physical end stop is retained; shared host collision and cave lights remain untouched.'
bpy.context.view_layer.objects.active=obj; obj.select_set(True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'moonstone-aperture-veneer.blend'))
bpy.ops.export_scene.gltf(filepath=str(out/'moonstone-aperture-veneer.glb'),export_format='GLB',use_selection=True,export_apply=True,export_extras=True)
aabb={'min':[round(min(v[i] for v in verts),5) for i in range(3)],'max':[round(max(v[i] for v in verts),5) for i in range(3)]}
mesh.calc_loop_triangles()
glb=(out/'moonstone-aperture-veneer.glb').read_bytes(); jn,typ=struct.unpack_from('<II',glb,12); gltf=json.loads(glb[20:20+jn])
assert glb[:4]==b'glTF' and typ==0x4E4F534A
assert len(gltf['meshes'])==1 and len(gltf['materials'])==4 and not gltf.get('animations') and not gltf.get('images')
triangles=sum(gltf['accessors'][p['indices']]['count']//3 for p in gltf['meshes'][0]['primitives'])
assert triangles==len(mesh.loop_triangles)
note={'asset':'moonstone-aperture-veneer','source_blender_version':bpy.app.version_string,'mesh_objects':len(gltf['meshes']),'triangles':triangles,'materials':len(gltf['materials']),'gltf_primitives':len(gltf['meshes'][0]['primitives']),'blender_aabb_xyz_metres':aabb,'gltf_y_up_xyz_mapping':['east','up','-north'],'terrain_assets_modified':0,'gameplay_collision_lights':0,'glb_bytes':len(glb),'target_anchor':{'e':-53.24,'n':56,'h':-.064 + (-2.96+.064)*55/97},'scope':'Original geometry; existing R30 natural mirror bands remain visible. The render has a neutral mock backing and offline lights; not in-game.'}
(out/'asset-metrics.json').write_text(json.dumps(note,indent=2),encoding='utf8')
print('DOT_ASSET',json.dumps(note))
# Offline studio stage, never in .blend/.glb above.
def shift_collection(o,c):
    for p in list(o.users_collection): p.objects.unlink(o)
    c.objects.link(o)
def cube(name,loc,scale,material):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name; o.scale=scale; o.data.materials.append(material); shift_collection(o,preview); return o
mockA=mat('studio mock backing','76898C'); mockB=mat('studio mock backing subdued','667C82')
sec=mat('studio stage slate','222B33')
for i in range(9):
    for j in range(10):
        cube('Stage only | placeholder backdrop tile',(-.166,-2.43+.54*j,.42+.55*i),(.286,.525,.535),mockA if (i+j)%7 else mockB)
cube('Stage only | floor',(.7,0,-.21),(5.3,9.0,.22),sec)
def point_at(o,target):o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
def lamp(name,loc,color,energy,size):
    d=bpy.data.lights.new(name,'AREA'); d.color=color; d.energy=energy; d.shape='DISK'; d.size=size; o=bpy.data.objects.new(name,d);preview.objects.link(o);o.location=loc;point_at(o,(0,0,2.45))
lamp('Studio_Key',(4.8,-3.5,6),(0.83,.92,1),520,3.0)
lamp('Studio_Warm_edge',(2.9,4.5,4.9),(1,.83,.67),300,2.4)
lamp('Studio_Cool_bounce',(5.0,1.2,1.3),(.49,.77,1),110,3.5)
world=bpy.data.worlds.new('Studio muted atmosphere');scene.world=world;world.use_nodes=True; world.node_tree.nodes['Background'].inputs[0].default_value=(.11,.17,.21,1);world.node_tree.nodes['Background'].inputs[1].default_value=.27
camera=bpy.data.cameras.new('Studio camera');lens=bpy.data.objects.new('Studio camera',camera);preview.objects.link(lens);scene.camera=lens;lens.location=(10.6,2.5,4.9);point_at(lens,(-.07,0,2.61));camera.type='ORTHO';camera.ortho_scale=7.1
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=32;scene.cycles.use_denoising=False
scene.render.resolution_x=860;scene.render.resolution_y=720;scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX';scene.render.image_settings.file_format='PNG';scene.render.filepath=str(out/'moonstone-veneer-preview.png')
bpy.ops.render.render(write_still=True)
