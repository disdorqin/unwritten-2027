"""Evaluate selected real IRCSS Geometry Nodes in Blender 5.0.1.
Original scene remains untouched; output is offline visual only.
"""
from pathlib import Path
import sys,json,hashlib,shutil
ROOT=Path(__file__).resolve().parents[3]
CACHE=ROOT/'.evidence/v4-sources'
sys.path.insert(0,str(CACHE/'bpy50'))
import bpy
import bmesh
from mathutils import Vector
from collections import Counter
FILE=CACHE/'ircss/Demo-MagicSchoolV2.blend'
full_academy='--academy-full' in sys.argv
pack='academy-full-v1' if full_academy else 'magic-school-v1'
OUT=ROOT/'public/models/world-v4/sky'/pack
SRC=ROOT/'assets-source/world-v4/sky'/pack
OUT.mkdir(parents=True,exist_ok=True);SRC.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(FILE))
original=bpy.context.scene
jobs=[
 ('academy-wing','BuildingB-sides.003','GenerateChurchBuildingB'),
 ('gothic-tower','TowerOne.002','Generate Square Tower'),
 ('wooden-bridge','Wooden Bridge','Wooden Bridge'),
 ('terrace-rock','Landscape.043','GenerateTerrace')]
if full_academy:jobs=[('academy-shell','BuildingB-sides.003','GenerateChurchBuildingB')]
# One source geometry at a time in a new scene. Referenced collections remain
# available to the original node graph, but unrelated Demo objects aren't drawn.
scene=bpy.data.scenes.new('UW offline export')
bpy.context.window.scene=scene
results=[]
for id,name,group in jobs:
    source=original.objects.get(name)
    assert source is not None,name
    obj=source.copy();obj.data=source.data.copy();scene.collection.objects.link(obj)
    mod=next(m for m in obj.modifiers if m.type=='NODES' and m.node_group.name==group)
    ng=mod.node_group.copy();mod.node_group=ng
    if full_academy:
        # Source enum order confirmed: WholeBuilding, Nothing.
        # Rebuild the missing back from the exact same graph.
        mod['Socket_16']=0
        mod['Socket_22']=True
        obj.update_tag()
    # Geometry Nodes may output instance components. Realize in the copied graph only.
    out=next(n for n in ng.nodes if n.bl_idname=='NodeGroupOutput' and n.is_active_output)
    geo=next(s for s in out.inputs if s.type=='GEOMETRY')
    link=geo.links[0];socket=link.from_socket
    ng.links.remove(link);real=ng.nodes.new('GeometryNodeRealizeInstances')
    ng.links.new(socket,real.inputs['Geometry']);ng.links.new(real.outputs['Geometry'],geo)
    bpy.context.view_layer.update()
    dg=bpy.context.evaluated_depsgraph_get()
    ev=obj.evaluated_get(dg)
    mesh=bpy.data.meshes.new_from_object(ev,preserve_all_data_layers=True,depsgraph=dg)
    assert len(mesh.vertices)>0,name
    # Retain source object scale/rotation, eliminate scene translation.
    basis=obj.matrix_world.copy();basis.translation=Vector((0,0,0))
    if not full_academy:mesh.transform(basis)
    lo=Vector(tuple(min(v.co[i] for v in mesh.vertices) for i in range(3)))
    hi=Vector(tuple(max(v.co[i] for v in mesh.vertices) for i in range(3)))
    origin=Vector(((lo.x+hi.x)/2,(lo.y+hi.y)/2,lo.z))
    for v in mesh.vertices:v.co-=origin
    mesh.update()
    vis=bpy.data.objects.new(id,mesh);scene.collection.objects.link(vis)
    bpy.data.objects.remove(obj,do_unlink=True)
    mesh.calc_loop_triangles()
    tri=len(mesh.loop_triangles)
    # Export native evaluated geometry. Blender glTF cannot represent all
    # original procedural shaders: retain source vertex attributes and mark
    # shader baking outstanding, don't claim final PBR or playable interior.
    bpy.ops.object.select_all(action='DESELECT');vis.select_set(True);bpy.context.view_layer.objects.active=vis
    glb=OUT/(id+'.glb')
    raw_hash=None;lods=None
    if full_academy:
        raw_dir=CACHE/'academy-full-raw';raw_dir.mkdir(exist_ok=True)
        raw=raw_dir/'academy-source.glb'
        bpy.ops.export_scene.gltf(filepath=str(raw),export_format='GLB',use_selection=True,export_yup=True,export_extras=True)
        raw_hash=hashlib.sha256(raw.read_bytes()).hexdigest()
        # Central door panel is one quad of the BeamFakeTextureVertical
        # material. Preserve the two side decorative panels and all original
        # source wall, window, roof and upper-floor geometry.
        bm=bmesh.new();bm.from_mesh(mesh)
        slots=[m.name if m else None for m in mesh.materials]
        selected=[f for f in bm.faces if slots[f.material_index]=='BeamFakeTextureVertical'
                  and max(abs(v.co.x) for v in f.verts)<1.251
                  and max(abs(v.co.y-14.6232) for v in f.verts)<.005]
        assert len(selected)==1,[(f.material_index,len(f.verts)) for f in selected]
        bmesh.ops.delete(bm,geom=selected,context='FACES')
        bm.to_mesh(mesh);bm.free();mesh.update();mesh.calc_loop_triangles()
        tri=len(mesh.loop_triangles)
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format='GLB',use_selection=True,export_yup=True,export_extras=True)
    if full_academy:
        lod=vis.copy();lod.data=vis.data.copy();scene.collection.objects.link(lod);lod.name='academy-shell-lod1'
        dec=lod.modifiers.new('offline distant shell simplification','DECIMATE');dec.ratio=.22
        bpy.ops.object.select_all(action='DESELECT');lod.select_set(True);bpy.context.view_layer.objects.active=lod
        bpy.ops.object.modifier_apply(modifier=dec.name)
        # Blender's decimator can leave invalid/zero-area faces in this
        # source. Clean the distant copy only; authoritative near source
        # geometry and separate collision never use the simplified mesh.
        lod.data.validate(verbose=False,clean_customdata=False)
        bm=bmesh.new();bm.from_mesh(lod.data)
        deg=[f for f in bm.faces if f.calc_area()<=1e-10]
        if deg:bmesh.ops.delete(bm,geom=deg,context='FACES')
        bm.to_mesh(lod.data);bm.free();lod.data.validate(verbose=False,clean_customdata=False)
        lod.data.update()
        lod.data.calc_loop_triangles();lp=OUT/'academy-shell-lod1.glb'
        bpy.ops.export_scene.gltf(filepath=str(lp),export_format='GLB',use_selection=True,export_yup=True,export_extras=True)
        lods=[{'level':0,'uri':'/models/world-v4/sky/'+pack+'/'+glb.name,'triangles':tri,'bytes':glb.stat().st_size,'sha256':hashlib.sha256(glb.read_bytes()).hexdigest()},
              {'level':1,'uri':'/models/world-v4/sky/'+pack+'/'+lp.name,'triangles':len(lod.data.loop_triangles),'bytes':lp.stat().st_size,'sha256':hashlib.sha256(lp.read_bytes()).hexdigest()}]
        bpy.data.objects.remove(lod,do_unlink=True)
    lo2=lo-origin;hi2=hi-origin
    info={'id':id,'sourceObject':name,'nodeGroup':group,'sourceRevision':'b49b3c1dca15a57f3696e23c6f3ba8badf1fa6a3','license':'MIT','vertices':len(mesh.vertices),'triangles':tri,'sourceDimensions':[float(v) for v in hi-lo],'boundsENH':{'min':list(lo2),'max':list(hi2)},'uri':'/models/world-v4/sky/magic-school-v1/'+glb.name,'sha256':hashlib.sha256(glb.read_bytes()).hexdigest(),'bytes':glb.stat().st_size,'materialSlots':[m.name if m else None for m in mesh.materials],'classification':'P2 visual prototype; no playable interior or support','shaderStatus':'native glTF translation; procedural bake pending'}
    if full_academy:
        info.update(uri='/models/world-v4/sky/'+pack+'/'+glb.name,classification='full source graph, original center door quad separated; floor and interior validation in assembly',rawSourceSha256=raw_hash,lods=lods,doorSource={'material':'BeamFakeTextureVertical','centerQuadRemoved':True,'spanMetres':2.5,'heightMetres':4.56664393,'baseHeight':.08793476,'north':14.6232},nodeOverrides={'BackBuildingType':'WholeBuilding','Spawn Door':True},sourceAligned=True,sourceMeshOrigin=list(origin))
    results.append(info)
    print('UW_MAGIC',json.dumps(info),flush=True)
    bpy.data.objects.remove(vis,do_unlink=True)
(SRC/'index.json').write_text(json.dumps(results,indent=2)+'\n',encoding='utf-8')
shutil.copy2(CACHE/'ircss/LICENSE',SRC/'LICENSE-MIT.txt')
