"""Offline TLS ship/cabin production. Native source meshes, no Three runtime.
Author confirms no third-party game files in README. MIT code/mesh provenance.
"""
from pathlib import Path
import sys,math,json,hashlib,shutil,struct
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[3]
CACHE=ROOT/'.evidence/v4-sources'
sys.path.insert(0,str(CACHE/'bpy50'))
import bpy
from mathutils import Vector, Euler, Matrix
REV='69b3296b4b6ecb3ca75ed6193e4b785c4c791c0f'
UP=CACHE/'long-silence'
MODELS=UP/'public/models'
SRC=ROOT/'assets-source/world-v4/space/tls-v1'
PUB=ROOT/'public/models/world-v4/space/tls-v1'
ALIEN=ROOT/'public/models/world-v4/alien/tls-rocks-v1'
for p in [SRC,PUB,ALIEN,PUB/'shared']:p.mkdir(parents=True,exist_ok=True)
def reset():bpy.ops.wm.read_factory_settings(use_empty=True)
def import_glb(name):
    bpy.ops.import_scene.gltf(filepath=str(MODELS/name))
    return [o for o in bpy.context.scene.objects if o.type=='MESH']
def mat(name,rgb,metal=.3,rough=.6,alpha=1,emission=None):
    m=bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes=True;bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*rgb,alpha);bs.inputs['Metallic'].default_value=metal;bs.inputs['Roughness'].default_value=rough
    bs.inputs['Alpha'].default_value=alpha
    if emission:bs.inputs['Emission Color'].default_value=(*emission,1);bs.inputs['Emission Strength'].default_value=.6
    m.diffuse_color=(*rgb,alpha)
    if alpha<1:m.surface_render_method='DITHERED'
    m.use_backface_culling=False
    return m
def select(objects):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects:o.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
def export(name,objects,directory=PUB,ao=False,vertex_color=False):
    assert objects
    bpy.context.view_layer.update();select(objects)
    p=directory/(name+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(p),export_format='GLB',use_selection=True,export_yup=True,export_extras=True,**({'export_vertex_color':'ACTIVE'} if vertex_color else {}))
    if ao:
        # Retain original AO atlas, one shared external PNG across assets.
        # The original TEXCOORD_0 is baked AO, not tiling/albedo UV.
        b=p.read_bytes();n=struct.unpack_from('<I',b,12)[0];doc=json.loads(b[20:20+n]);tail=b[20+n:]
        ims=doc.setdefault('images',[]);ims.append({'uri':'shared/kit_ao.png'});tex=doc.setdefault('textures',[]);tex.append({'source':len(ims)-1})
        for m in doc.get('materials',[]):
            if m.get('name','').startswith('KIT_'):m['occlusionTexture']={'index':len(tex)-1,'texCoord':0,'strength':.9}
        js=json.dumps(doc,separators=(',',':')).encode();js+=b' '*((-len(js))%4)
        p.write_bytes(struct.pack('<4sII',b'glTF',2,20+len(js)+len(tail))+struct.pack('<I4s',len(js),b'JSON')+js+tail)
    bounds=np.array([list(o.matrix_world@Vector(v)) for o in objects for v in o.bound_box])
    triangles=0
    for o in objects:o.data.calc_loop_triangles();triangles+=len(o.data.loop_triangles)
    record={'id':name,'uri':'/'+p.relative_to(ROOT/'public').as_posix(),'triangles':triangles,'boundsENH':{'min':bounds.min(axis=0).tolist(),'max':bounds.max(axis=0).tolist()},'sha256':hashlib.sha256(p.read_bytes()).hexdigest(),'bytes':p.stat().st_size,'sourceRevision':REV,'license':'MIT'}
    print('UW_TLS',json.dumps(record),flush=True);return record
def mesh(name,verts,faces,material):
    data=bpy.data.meshes.new(name);data.from_pydata(verts,[],faces);data.update()
    o=bpy.data.objects.new(name,data);bpy.context.scene.collection.objects.link(o);data.materials.append(material);return o
def pc_to_bl(p):return (p[0],-p[2],p[1])
def cube(name,center,size,material):
    bpy.ops.mesh.primitive_cube_add(size=1,location=pc_to_bl(center));o=bpy.context.object;o.name=name;o.dimensions=(size[0],size[2],size[1]);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(material);return o

# Upstream generated source material maps (shared, no logo/decal assets).
for name in ['kit_ao','panel_albedo','panel_normal','panel_orm','deck_albedo','deck_normal','deck_orm','soft_albedo','soft_normal','soft_orm']:
    if name=='kit_ao':Image.open(MODELS/(name+'.webp')).save(PUB/'shared'/f'{name}.png')
    else:shutil.copy2(MODELS/(name+'.webp'),PUB/'shared'/(name+'.webp'))
records=[]
reset()
hull=import_glb('hull.glb')
hull_palette={'paint':(.63,.66,.69),'paint_big':(.54,.57,.60),'paint_fine':(.46,.49,.52),'structure':(.16,.19,.22),'metal':(.32,.36,.40),'machinery':(.15,.17,.18),'accent':(.71,.40,.16),'trim':(.22,.25,.29),'glass':(.15,.32,.42),'lit':(.75,.88,.98)}
for o in hull:
    key=o.name.split('.')[0];rgb=hull_palette.get(key,(.42,.45,.48))
    material=mat('UW_TLS_HULL_'+key,rgb,metal=.62,rough=.42,alpha=.32 if key=='glass' else 1,emission=rgb if key=='lit' else None)
    o.data.materials.clear();o.data.materials.append(material)
records.append(export('hull-lod0',hull))
# Decimate each original material group independently; preserve glass and lit.
for level,ratio in [(1,.5),(2,.18)]:
    copies=[]
    for o in hull:
        p=o.copy();p.data=o.data.copy();bpy.context.scene.collection.objects.link(p)
        if o.name.split('.')[0] not in ('glass','lit'):
            bpy.context.view_layer.objects.active=p
            mod=p.modifiers.new('offline lod','DECIMATE');mod.ratio=ratio
            bpy.ops.object.modifier_apply(modifier=mod.name)
        copies.append(p)
    records.append(export('hull-lod'+str(level),copies))
    for p in copies:bpy.data.objects.remove(p,do_unlink=True)

reset()
kit=import_glb('interior_kit.glb')
by={o.name:o for o in kit}
palette={'KIT_HULL':(.55,.59,.64),'KIT_DARK':(.13,.16,.19),'KIT_ACCENT':(.70,.37,.14),'KIT_DECK':(.25,.28,.30),'KIT_RAIL':(.34,.39,.44),'KIT_SEAT':(.22,.26,.29),'KIT_RUBBER':(.055,.065,.075),'KIT_SHELL':(.40,.44,.48)}
for m in list(bpy.data.materials):
    if m.name in palette:mat(m.name,palette[m.name],metal=.4 if m.name not in ('KIT_SEAT','KIT_RUBBER') else .05,rough=.65)
cp_names=['cp_tub','cp_coaming','cp_pedestal','cp_seat','cp_controls','cp_overhead','cp_canopy','cp_stow','cp_loom']
cp=[by[n] for n in cp_names]
# Actual reusable corridor / habitat / hatch / equipment masters.
for name in ['corr_bay','hab_bay','bulkhead','locker','rack','crate_a','crate_b','port','wallbox','pipe_run','toolboard','netcargo']:
    if name in by:records.append(export(name,[by[name]],ao=True))
# Source exact NOSE cross-sections; lower pan and roof/canopy geometry
# reconstructed from the source loft contract rather than inventing a shell.
NOSE=[(-3.4,2.05,2.55,.55,1.34),(-5.25,1.97,2.44,.57,1.20),(-6.45,1.78,2.10,.60,1.02),(-7.6,1.24,1.62,.52,.88)]
shell=mat('UW_TLS_shell',(.32,.36,.40),.5,.64)
glass=mat('UW_TLS_glass',(.33,.60,.68),.05,.18,.19)
screen=mat('UW_TLS_screen',(.025,.11,.15),.05,.38,1,(.06,.32,.44))
def profile(s,upper):
    z,w,h,r,y=s;out=[(w,y)]
    if upper:
        for a in np.linspace(0,math.pi/2,13):out.append((w-r+r*math.cos(a),h-r+r*math.sin(a)))
        for a in np.linspace(math.pi/2,math.pi,13):out.append((-w+r+r*math.cos(a),h-r+r*math.sin(a)))
    else:
        for a in np.linspace(0,-math.pi/2,13):out.append((w-r+r*math.cos(a),r+r*math.sin(a)))
        out.extend([(w-r,-.012),(-w+r,-.012)])
        for a in np.linspace(-math.pi/2,-math.pi,13):out.append((-w+r+r*math.cos(a),r+r*math.sin(a)))
    out.append((-w,y));return [pc_to_bl((x,h,z)) for x,h in out]
def loft(name,sections,upper,material):
    v=[];f=[];n=len(profile(sections[0],upper))
    for s in sections:v.extend(profile(s,upper))
    for j in range(len(sections)-1):
        for i in range(n-1):
            a=j*n+i;f.append((a,a+n,a+n+1,a+1))
    return mesh(name,v,f,material)
shells=[loft('lower-pressure-skin',NOSE,False,shell),loft('aft-roof',NOSE[:2],True,shell),cube('nose-bulkhead',(0,.50,-7.58),(2.42,.92,.09),shell)]
panes=[loft('glazed-canopy',NOSE[1:],True,glass)]
rim=profile(NOSE[-1],True);center=pc_to_bl((0,(NOSE[-1][2]+NOSE[-1][4])*.5,-7.655))
panes.append(mesh('nose-pane',rim+[center],[(i,(i+1)%len(rim),len(rim)) for i in range(len(rim))],glass))
# Explicit original screen recess anchors and static dark illuminated inserts.
screens=[('main',.86,.42,0,.805,-6.30,-.60,0),('left',.44,.28,-.735,.775,-6.24,-.60,.42),('right',.44,.28,.735,.775,-6.24,-.60,-.42),('radarLabel',.30,.088,0,.762,-5.62,-1.30,0),('lower',.28,.044,.125,.87212,-5.48991,-.534,0)]
screen_anchors=[]
for name,w,h,x,y,z,rx,ry in screens:
    # Original plane basis: R_y * R_x, and offset at bezel recess.
    R=np.array([[math.cos(ry),0,math.sin(ry)],[0,1,0],[-math.sin(ry),0,math.cos(ry)]])@np.array([[1,0,0],[0,math.cos(rx),-math.sin(rx)],[0,math.sin(rx),math.cos(rx)]])
    vv=[pc_to_bl(np.array([x,y,z])+R@np.array([u,v,.001])) for u,v in [(-w/2,-h/2),(w/2,-h/2),(w/2,h/2),(-w/2,h/2)]]
    o=mesh('screen-'+name,vv,[(0,1,2,3)],screen);shells.append(o)
    screen_anchors.append({'id':name,'positionENH':[x,-z,y],'width':w,'height':h,'rotationPC_Euler':[rx,ry,0],'stateBindingCandidate':'space/ship/screen/'+name})
records.append(export('cockpit-body',cp+shells,ao=True))
records.append(export('cockpit-glazing',panes))
# Geometry witness: the original deck at 0.08m; exact source-local seat eye.
# Rays test real exported source meshes in Blender coordinates, not a fake AABB.
from mathutils.bvhtree import BVHTree
bpy.context.view_layer.update()
def make_bvh(objs):
    vertices=[];polys=[]
    for o in objs:
        off=len(vertices);vertices.extend([o.matrix_world@v.co for v in o.data.vertices])
        polys.extend([[off+i for i in p.vertices] for p in o.data.polygons])
    return BVHTree.FromPolygons(vertices,polys,all_triangles=False)
tree=make_bvh(cp+shells)
eye=Vector(pc_to_bl((0,1.34,-5.26)))
# Side-of-seat boarding anchor and short path into the original 4m corridor.
witness=[]
for x,z in [(.62,-4.72),(.9,-4.35),(.9,-3.8),(0,-3.45)]:
    p=Vector(pc_to_bl((x,1.0,z)));hit,normal,index,d=tree.ray_cast(p,Vector((0,0,-1)),2)
    witness.append({'sourceENH':[x,-z,1.0],'hitHeight':float(hit.z) if hit is not None else None,'clearToDeck':hit is not None and abs(hit.z-.08)<.025})
# Full cockpit is an offline assembled visual; actual walk/seat simulation deferred.
layout={'origin':'TLS interior datum; distinct from TLS exterior hull datum','seatEyeENH':[0,5.26,1.34],'boardAnchorENH':[.62,4.72,1.0],'screenAnchors':screen_anchors,'deckTop':.08,'noseSectionsPC':NOSE,'structuralSupport':{'type':'deck polygon from original cockpit pan; exact footprint pending capsule validation','corridorHalfWidth':1.15,'corridorHeight':2.25,'height':.08},'deckRayWitness':witness,'corridorInstances':[{'assetId':'corr_bay','positionENH':[0,-z,0]} for z in [-2.9,-1.9,-.9,.1]],'habitatInstances':[{'assetId':'hab_bay','positionENH':[0,-z,0]} for z in [1.15,2.25,3.35,4.45,5.55,6.65]],'bulkheadInstances':[{'assetId':'bulkhead','positionENH':[0,3.4,0]},{'assetId':'bulkhead','positionENH':[0,-.60,0]}],'state':'offline; no crew controller or ship binding'}
(SRC/'cockpit-assembly.json').write_text(json.dumps(layout,indent=2)+'\n',encoding='utf-8')
# Source-authored star map and cabin fittings, no borrowed interface/code.
for name in ['navtable.glb','cabin_props.glb']:
    reset();objs=import_glb(name)
    records.append(export(name.removesuffix('.glb'),objs))
# Separate original rock master LODs, remove only source gallery translations.
reset();rocks=import_glb('rocks.glb');rock_records=[]
for o in rocks:
    name=o.name;matrock=mat('UW_TLS_rock',(.42,.35,.31),.02,.9);o.data.materials.clear();o.data.materials.append(matrock)
    # Original Surface.js normRock rotates +pi/2 around X after import.
    # Blender's source-local Y is vertical. Bake that conversion here,
    # then retain the shared LOD0 ground datum (LOD drift < 1 cm).
    o.location=(0,0,0)
    o.data.transform(Matrix.Rotation(math.pi/2,4,'X'))
    for attribute in o.data.color_attributes:
        for c in attribute.data:
            v=c.color[0];c.color=(v,v,v,1)
    bpy.context.view_layer.update()
    rock_records.append(export(name,[o],directory=ALIEN,vertex_color=True))
(SRC/'index.json').write_text(json.dumps({'sourceRevision':REV,'license':'MIT','records':records,'sharedMaps':[{'uri':'/'+f.relative_to(ROOT/'public').as_posix(),'sha256':hashlib.sha256(f.read_bytes()).hexdigest()} for f in sorted((PUB/'shared').glob('*'))],'materialPolicy':'AO atlas actually bound to original kit UV; other source tiling PBR textures retained as shared inputs, not bound to AO UV; hull paint approximation, standard PBR; no runtime shader','rockPrototypes':rock_records,'state':'offline content; not mounted'},indent=2)+'\n',encoding='utf-8')
shutil.copy2(UP/'LICENSE',SRC/'LICENSE-MIT.txt')
(SRC/'NOTICE.md').write_text('The Long Silence by Anshu Chimala, '+REV+'. https://github.com/achimala/TheLongSilence. Original generated meshes and maps; upstream README explicitly states no third-party game files. Used MIT geometry and source-local layout, replaced custom shader with standard PBR, decoded Draco offline and exported independent modules; added original-profile canopy/skin and static screen inserts. Original game, title/logo, decals, music, physics and source runtime are excluded. Exterior and interior datums are independent; no authorized docking or flight.\n',encoding='utf-8')
