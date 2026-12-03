import bpy, math
from pathlib import Path
OUT=Path(__file__).parent
bpy.ops.wm.read_factory_settings(use_empty=True)
v=[]; faces=[]; colorids=[]
shards=((-0.48,.090,.079,.030,.40),(-.213,-.025,.116,.044,-.49),(.087,-.144,.071,.026,-.55),(.452,-.163,.046,.021,-.68))
for i,(x,z,a,b,rot) in enumerate(shards):
    n=len(v); c,s=math.cos(rot),math.sin(rot)
    rim=((-.94*a,-.18*b),(-.19*a,b),(.97*a,.16*b),(.47*a,-.88*b),(-.52*a,-.68*b))
    for u,w in rim: v.append((x+u*c-w*s,0,z+u*s+w*c))
    v.extend(((x+.12*a,-.0015,z+.16*b),(x-.14*a,.0015,z-.2*b)))
    for j in range(5):
        k=(j+1)%5;faces.extend(((n+5,n+k,n+j),(n+6,n+j,n+k)))
        colorids.extend(((j+i+1)%3,(j+i)%2))
mesh=bpy.data.meshes.new('Five-facet weathered ice flakes');mesh.from_pydata(v,[],faces);mesh.update()
assert len(faces)==40 and all(p.area>0.00001 for p in mesh.polygons)
obj=bpy.data.objects.new('weiyang-forward-window-distant-ice',mesh);bpy.context.collection.objects.link(obj)
obj['source']='Self-made low-poly decorative Blender mesh'
obj['pivot']='Attach to bridgeArt at Three local (-2.95,1.92,-6.858).'
obj['role']='Distant-only. Hold starfield, homeworld, camera and support unchanged.'
obj['triangle_count']=len(faces)
mat=bpy.data.materials.new('Unlit muted viewport shale');mat.use_nodes=True;nt=mat.node_tree;nt.nodes.clear()
output=nt.nodes.new('ShaderNodeOutputMaterial');tint=nt.nodes.new('ShaderNodeVertexColor');tint.layer_name='DistantTone'
shader=nt.nodes.new('ShaderNodeBackground');shader.inputs['Strength'].default_value=1
nt.links.new(tint.outputs['Color'],shader.inputs['Color']);nt.links.new(shader.outputs['Background'],output.inputs['Surface']);mesh.materials.append(mat)
palette=((.035,.052,.073,1),(.052,.07,.089,1),(.074,.098,.117,1))
attr=mesh.color_attributes.new(name='DistantTone',type='BYTE_COLOR',domain='CORNER')
for poly,k in zip(mesh.polygons,colorids):
    for j in poly.loop_indices: attr.data[j].color=palette[k]
bpy.context.view_layer.objects.active=obj;obj.select_set(True)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'weiyang-distant-ice.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(OUT/'weiyang-distant-ice.glb'),export_format='GLB',use_selection=True,export_extras=True,export_yup=True,export_cameras=False,export_lights=False)
print('WEIYANG_ICE_RESULT',len(v),len(faces))
