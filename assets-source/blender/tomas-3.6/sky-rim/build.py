import bpy, math
from math import sin, cos, pi
from pathlib import Path
OUT=Path(__file__).parent
bpy.ops.wm.read_factory_settings(use_empty=True)
V,F,colors=[],[],[]
sectors=(25,26); cols=4
knot=((1,0),(1,-1.4),(.96,-5.5),(.87,-12))
def point(k,i):
    a=i*2*pi/48
    radius=57.5+1.25*cos(a*3+.65)+1.05*cos(a*5-.8)+max(0,(sin(a)-.79)/.21)*7.2
    s,z=knot[k]; r=radius*s
    if k>=2:
        ring=k-1; r+=sin(a*(5+ring)+ring*.65)*1.5
    return (r*cos(a),-r*sin(a),z)
def mix(a,b,t): return tuple(x+(y-x)*t for x,y in zip(a,b))
def lin(x): return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
def rgb(h): return tuple(lin(int(h[i:i+2],16)/255) for i in (0,2,4))
palette=list(map(rgb,('5d7850','71815c','70786b','626d66','828378','b2b9ad','8d9b92')))
for k,nrows in enumerate((2,3,3)):
  for i in sectors:
    offset=len(V)
    for j in range(nrows+1):
      v=j/nrows
      for n in range(cols+1):
        u=n/cols
        x,y,z=mix(mix(point(k,i),point(k,i+1),u),mix(point(k+1,i),point(k+1,i+1),u),v)
        t=sin(pi*u)*sin(pi*v) if 0<n<cols and 0<j<nrows else 0
        relief=t*(.34*sin(8.6*u+5.7*v+i*.83)+.13*cos(15.6*u-v))
        d=math.hypot(x,y)
        V.append((x+relief*x/d,y+relief*y/d,z+.18*t*sin(u*12+k+i)))
    for j in range(nrows):
      for n in range(cols):
        a=offset+j*(cols+1)+n; b=a+1; d=a+cols+1; c=d+1
        tris=((a,b,d),(b,c,d)) if (j+n+i)%2 else ((a,b,c),(a,c,d))
        for m,tri in enumerate(tris):
          F.append(tri)
          h=(47*i+19*n+17*j+5*m+23*k)%23
          colorid=(0 if h<11 else 1) if k==0 else 2+h%3
          if k==1 and j==1 and ((n==1 and i==25) or (n==2 and i==26)): colorid=5 if m==0 else 6
          if k==2 and j==1 and n==1 and i==26 and m==0: colorid=6
          tint=.9+.12*h/22
          colors.append(tuple(c*tint for c in palette[colorid])+(1,))
mesh=bpy.data.meshes.new('Sky rim original survey seams'); mesh.from_pydata(V,[],F); mesh.update()
assert len(F)==128 and all(face.area > .001 and face.normal.x*face.center.x+face.normal.y*face.center.y > 0 for face in mesh.polygons), 'inward or degenerate face'
obj=bpy.data.objects.new('sky-rim-northwest-s25-s26',mesh); bpy.context.collection.objects.link(obj)
obj['source']='Original Blender mesh; survey dimensions from sky-city-island.ts'
obj['pivot']='Island-local origin (0,0,0); world altitude is not baked'
obj['asset_role']='Visual-only replacement for lip and cliff rings 0–1, sectors 25–26; no collision changes'
obj['units']='metres, Blender X east / Y north / Z up'
obj['triangle_count']=len(F)
mat=bpy.data.materials.new('Muted shale / spring turf / frost'); mat.use_nodes=True; mat.diffuse_color=(.23,.28,.21,1); mat.use_backface_culling=True
node=mat.node_tree.nodes.get('Principled BSDF'); node.inputs['Roughness'].default_value=.94
col=mat.node_tree.nodes.new('ShaderNodeVertexColor'); col.layer_name='Terrain'; mat.node_tree.links.new(col.outputs['Color'],node.inputs['Base Color']); mesh.materials.append(mat)
attr=mesh.color_attributes.new(name='Terrain',type='BYTE_COLOR',domain='CORNER')
for poly,c in zip(mesh.polygons,colors):
  for idx in poly.loop_indices: attr.data[idx].color=c
bpy.context.view_layer.objects.active=obj; obj.select_set(True)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'sky-rim-s25-s26.blend'))
bpy.ops.export_scene.gltf(filepath=str(OUT/'sky-rim-s25-s26.glb'),export_format='GLB',use_selection=True,export_extras=True,export_yup=True,export_cameras=False,export_lights=False)
print('SKY_RIM_RESULT',len(V),len(F),[round(max(x[i] for x in V)-min(x[i] for x in V),3) for i in range(3)])
