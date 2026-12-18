"""Bake the original linked Blender facade base-color without editing any source.

The reviewed collider and raw GLB stay immutable. This preview is not a
replacement asset until its exact render geometry and in-game view are reviewed.
"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import sys

args=argparse.ArgumentParser()
args.add_argument('source',type=Path)
args.add_argument('bpy_dir',type=Path)
args.add_argument('destination',type=Path)
args.add_argument('--size',type=int,choices=(512,1024,2048),default=1024)
cfg=args.parse_args()
expected='BuildingB-sides.003'
destination=cfg.destination.resolve()
destination.mkdir(parents=True,exist_ok=True)
out=destination/'academy-shell-baked-preview.glb'
if out.exists():raise FileExistsError(out)
sys.path.insert(0,str(cfg.bpy_dir.resolve()))
import bpy
import bmesh
from mathutils import Vector

def sha(p):return hashlib.file_digest(p.open('rb'),'sha256').hexdigest()
source=cfg.source.resolve(strict=True)
source_digest=sha(source)
bpy.ops.wm.open_mainfile(filepath=str(source),use_scripts=False)
original=bpy.context.scene
scene=bpy.data.scenes.new('Isolated original material bake')
bpy.context.window.scene=scene
obj=original.objects[expected].copy()
obj.data=obj.data.copy()
scene.collection.objects.link(obj)
mod=next(m for m in obj.modifiers if m.type=='NODES' and m.node_group.name=='GenerateChurchBuildingB')
ng=mod.node_group.copy();mod.node_group=ng
mod['Socket_16']=0  # WholeBuilding (same pinned source exporter)
mod['Socket_22']=True  # exact original center leaf, separated below
obj.update_tag()
group_output=next(n for n in ng.nodes if n.bl_idname=='NodeGroupOutput' and n.is_active_output)
geo=next(s for s in group_output.inputs if s.type=='GEOMETRY')
link=geo.links[0];parent=link.from_socket;ng.links.remove(link)
real=ng.nodes.new('GeometryNodeRealizeInstances');ng.links.new(parent,real.inputs['Geometry']);ng.links.new(real.outputs['Geometry'],geo)
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get()
mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(dg),preserve_all_data_layers=True,depsgraph=dg)
lo=Vector(tuple(min(v.co[i] for v in mesh.vertices) for i in range(3)))
hi=Vector(tuple(max(v.co[i] for v in mesh.vertices) for i in range(3)))
origin=Vector(((lo.x+hi.x)/2,(lo.y+hi.y)/2,lo.z))
for v in mesh.vertices:v.co-=origin
bm=bmesh.new();bm.from_mesh(mesh)
slots=[m.name if m else None for m in mesh.materials]
doors=[f for f in bm.faces if slots[f.material_index]=='BeamFakeTextureVertical'
       and max(abs(v.co.x) for v in f.verts)<1.251
       and max(abs(v.co.y-14.6232) for v in f.verts)<.005]
assert len(doors)==1
bmesh.ops.delete(bm,geom=doors,context='FACES')
bm.to_mesh(mesh);bm.free();mesh.update();mesh.calc_loop_triangles()
assert len(mesh.loop_triangles)==129693, 'source hull differs from checked-in showcase'
vis=bpy.data.objects.new('academy-shell',mesh);scene.collection.objects.link(vis)
bpy.data.objects.remove(obj,do_unlink=True)
bpy.ops.object.select_all(action='DESELECT');vis.select_set(True);bpy.context.view_layer.objects.active=vis
original_uv=next((u.name for u in mesh.uv_layers if u.active_render),None)
atlas=mesh.uv_layers.new(name='UW_OriginalBaseAtlas')
mesh.uv_layers.active=atlas;atlas_name=atlas.name
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT')
bpy.ops.uv.smart_project(angle_limit=1.1519173,island_margin=0.002)
bpy.ops.object.mode_set(mode='OBJECT')
if original_uv:mesh.uv_layers[original_uv].active_render=True
atlas=bpy.data.images.new('UW exact original procedural base color',width=cfg.size,height=cfg.size,alpha=False)
atlas.colorspace_settings.name='sRGB'
material_meta=[]
used=sorted({polygon.material_index for polygon in mesh.polygons})
print('UW_ACADEMY_USED_SLOTS',json.dumps([(i,slots[i]) for i in used]),flush=True)
for i in used:
 original_mat=mesh.materials[i]
 assert original_mat and original_mat.node_tree,f'missing material graph at occupied slot {i}'
 mat=original_mat.copy();mesh.materials[i]=mat
 tree=mat.node_tree;ns=tree.nodes;l=tree.links
 output=next(n for n in ns if n.type=='OUTPUT_MATERIAL' and n.is_active_output)
 bsdf=next(n for n in ns if n.type=='BSDF_PRINCIPLED')
 base=bsdf.inputs['Base Color'];emit=ns.new('ShaderNodeEmission')
 if base.is_linked:l.new(base.links[0].from_socket,emit.inputs['Color'])
 else:emit.inputs['Color'].default_value=base.default_value
 l.new(emit.outputs[0],output.inputs['Surface'])
 # Preserve old unnamed UV inputs. The new atlas is only a bake destination.
 if original_uv:
  for coord in [n for n in ns if n.type=='TEX_COORD']:
   targets=[x.to_socket for x in list(coord.outputs['UV'].links)]
   if targets:
    source_uv=ns.new('ShaderNodeUVMap');source_uv.uv_map=original_uv
    for target in targets:l.new(source_uv.outputs['UV'],target)
 image=ns.new('ShaderNodeTexImage');image.image=atlas;ns.active=image
 material_meta.append((i,original_mat.name,bsdf.inputs['Metallic'].default_value,bsdf.inputs['Roughness'].default_value,list(bsdf.inputs['Emission Color'].default_value),bsdf.inputs['Emission Strength'].default_value))
scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=1
scene.render.threads_mode='FIXED';scene.render.threads=min(4,os.cpu_count() or 1)
scene.render.bake.target='IMAGE_TEXTURES'
print('UW_ACADEMY_BAKE_BEGIN',json.dumps({'source':source_digest,'resolution':cfg.size,'triangles':len(mesh.loop_triangles),'slots':slots}),flush=True)
result=bpy.ops.object.bake(type='EMIT',uv_layer=atlas_name,margin=3,use_clear=True)
assert 'FINISHED' in result
from array import array
pixels=array('f',[0])*(cfg.size*cfg.size*4)
atlas.pixels.foreach_get(pixels)
colored=sum(pixels[i]+pixels[i+1]+pixels[i+2]>.035 for i in range(0,len(pixels),4))
assert colored>cfg.size*cfg.size*.1, colored
atlas.pack()
# The original shader has consumed these source attributes during baking.
# The delivered surface uses the atlas only; don't transport unused UV/RGBA
# streams or trigger another vertex-color multiplier on the sampled result.
for name in [uv.name for uv in mesh.uv_layers if uv.name!=atlas_name]:
 mesh.uv_layers.remove(mesh.uv_layers[name])
for name in [colors.name for colors in mesh.color_attributes]:
 mesh.color_attributes.remove(mesh.color_attributes[name])
mesh.uv_layers[atlas_name].active_render=True
for i,name,metallic,rough,color,strength in material_meta:
 mat=bpy.data.materials.new(name+' - original base bake');mat.use_nodes=True
 mesh.materials[i]=mat;ns=mat.node_tree.nodes;l=mat.node_tree.links
 bsdf=next(n for n in ns if n.type=='BSDF_PRINCIPLED')
 image=ns.new('ShaderNodeTexImage');image.image=atlas
 uv=ns.new('ShaderNodeUVMap');uv.uv_map=atlas_name
 l.new(uv.outputs['UV'],image.inputs['Vector']);l.new(image.outputs['Color'],bsdf.inputs['Base Color'])
 bsdf.inputs['Metallic'].default_value=metallic;bsdf.inputs['Roughness'].default_value=rough
 # Keep imported original round-window emissive treatment unchanged while
 # its modulation and original facade bump remain separate bake gates.
 if name=='RoundWindwos':
  bsdf.inputs['Emission Color'].default_value=color;bsdf.inputs['Emission Strength'].default_value=max(1,strength)
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',use_selection=True,export_yup=True,export_extras=True)
assert sha(source)==source_digest
receipt={'scope':'original procedural base color only; no normal/emission parity or playable acceptance','sourceSha256':source_digest,'outputSha256':sha(out),'bytes':out.stat().st_size,'resolution':cfg.size,'triangles':len(mesh.loop_triangles),'coloredTexels':colored,'materialSlots':slots}
(destination/'original-academy-bake-receipt.json').write_text(json.dumps(receipt,ensure_ascii=False,indent=2),encoding='utf-8')
print('UW_ACADEMY_BAKE_END',json.dumps(receipt),flush=True)

