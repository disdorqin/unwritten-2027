"""Adapt original TLS aft hatch to a full-height, low-threshold boarding port.
Retain original meshes/materials; no edits to the original asset. Separate
source stencil on a new solid door, and reprofile only the lower door frame
and lock fittings within the measured aperture. Source ENH/Blender XYZ.
"""
from pathlib import Path
import sys,math,json,hashlib
import numpy as np
ROOT=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT/'.evidence/v4-sources/bpy50'))
import bpy
from mathutils import Vector
SRC=ROOT/'assets-source/world-v4/space/tls-v1'
PUB=ROOT/'public/models/world-v4/space/tls-v1'
OUT=PUB/'boarding-v1'
META=SRC/'boarding-v1'
OUT.mkdir(exist_ok=True);META.mkdir(exist_ok=True)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
source=next(x for x in json.loads((SRC/'index.json').read_text())['records'] if x['id']=='cabin_props')
original=PUB/'cabin_props.glb';assert sha(original)==source['sha256']
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=str(original))
objs=[o for o in bpy.context.scene.objects if o.type=='MESH']
def info(o):
    pts=np.array([list(o.matrix_world@v.co) for v in o.data.vertices])
    return pts.min(0).tolist(),pts.max(0).tolist()
def triangles(o):
    o.data.calc_loop_triangles()
    return len(o.data.loop_triangles)
base_count=sum(triangles(o) for o in objs)
# Measured original frame sill top .565m (bottom .415); lower the
# physical sill + its associated latches. Preserve original header.
# Floor .068m; final sill top .15m. Deform only within lower aperture
# and taper into the stationary door jamb by z=.92m.
def remap_height(z):
    return float(np.interp(z,[0.,.279,.415,.565,.92,3.0],[0.,.075,.082,.15,.92,3.0]))
moves=[];leaf_parts=[]
for o in objs:
    old=info(o);changed=0
    if o.name.startswith('aft_stencil'):
        # Existing markings belong to the new moving pressure door;
        # retain the complete original material and UV. Translate to
        # its exterior face instead of leaving text floating in aperture.
        for v in o.data.vertices:
            p=o.matrix_world@v.co;p.y=-7.365;p.z=.20+(p.z-.279)*.85;v.co=o.matrix_world.inverted()@p
        leaf_parts.append(o);moves.append({'object':o.name,'operation':'relocated-to-door','originalBounds':old,'adaptedBounds':info(o),'triangles':triangles(o)})
        continue
    if o.name in ['aft_frame','aft_dogs','aft_levers','aft_hardware','aft_bosses','aft_clamps','aft_hinges']:
        inv=o.matrix_world.inverted()
        for v in o.data.vertices:
            p=o.matrix_world@v.co
            if abs(p.x)<=.94 and -7.12<=p.y<=-6.78 and p.z<.92:
                z=remap_height(p.z)
                if abs(z-p.z)>1e-7:p.z=z;v.co=inv@p;changed+=1
        if changed:
            o.data.update();moves.append({'object':o.name,'operation':'low-sill-reprofile','changedVertices':changed,'originalBounds':old,'adaptedBounds':info(o),'triangles':triangles(o)})
# Actual pressure leaf, overlaps measured jamb. Closed bounds X ±.85,
# N -7.31; lower edge .155 and upper edge 2.17; pivot X=-.85.
def mat(name,color,metal,rough):
    m=bpy.data.materials.new(name);m.use_nodes=True;b=m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value=(*color,1);b.inputs['Metallic'].default_value=metal;b.inputs['Roughness'].default_value=rough
    return m
dark=mat('UW_AftPressureLeaf',(.18,.22,.26),.65,.55)
trim=mat('UW_AftTrim',(.42,.45,.46),.5,.45)
accent=mat('UW_AftCaution',(.65,.29,.06),.35,.65)
def box(name,p,d,material):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p);o=bpy.context.object;o.name=name;o.dimensions=d
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(material);leaf_parts.append(o)
box('aft-pressure-leaf',(0,-7.31,1.1625),(1.70,.10,2.015),dark)
box('aft-inner-panel',(0,-7.25,1.1625),(1.52,.035,1.84),trim)
box('aft-caution-strip',(0,-7.374,.335),(1.54,.017,.075),accent)
box('aft-handle',(.59,-7.38,1.18),(.14,.09,.21),dark)
# Export at independent source world origin, with a real local pivot
# embedded by translating door components into hinge-local ENH.
body=[o for o in objs if o not in leaf_parts]
def export(key,items,source_path):
    bpy.ops.object.select_all(action='DESELECT')
    for o in items:o.select_set(True)
    bpy.context.view_layer.objects.active=items[0];bpy.context.view_layer.update()
    p=OUT/(key+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(p),export_format='GLB',use_selection=True,export_yup=True,export_extras=True)
    bounds=np.array([list(o.matrix_world@v.co) for o in items for v in o.data.vertices])
    return {'id':key,'uri':'/'+p.relative_to(ROOT/'public').as_posix(),'bytes':p.stat().st_size,'sha256':sha(p),'triangles':sum(triangles(o) for o in items),'boundsENH':{'min':bounds.min(0).tolist(),'max':bounds.max(0).tolist()},'source':source_path}
body_rec=export('cabin-props-refit',body,'TLS original cabin props, lower sill reprofiled')
hinge=Vector((-.85,-7.31,0))
for o in leaf_parts:o.location-=hinge
bpy.context.view_layer.update()
leaf_rec=export('aft-pressure-leaf',leaf_parts,'D solid pressure leaf plus original TLS stencil')
assert sum(triangles(o) for o in objs)==base_count
report={'sourceSha256':source['sha256'],'originalTriangles':base_count,'retainedOriginalTriangles':sum(triangles(o) for o in objs),'adaptations':moves,'hingeENH':list(hinge),'closedYawRadians':0,'openYawRadians':-math.pi/2,'assets':[body_rec,leaf_rec],'status':'offline; no actual hull seal or runtime door authority'}
(META/'refit.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
print('refit',len(moves),'source components',base_count,'original triangles retained',flush=True)
