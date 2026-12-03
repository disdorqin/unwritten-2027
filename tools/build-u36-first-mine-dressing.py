import bpy, math, random, sys, json, struct
from pathlib import Path
# Blender x/y/z maps to game x/z/y with north sign conversion by GLTF Y-up.
# Keep all authored pieces in production mine-root coordinates; standalone
# .blend parent remains identity so the exported scene attaches with no transform.
out=Path(sys.argv[sys.argv.index('--')+1]).resolve()
bpy.ops.wm.read_factory_settings(use_empty=True)
random.seed(214)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'

def mat(name, base, rough, emission=None):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*base,1)
    m.use_nodes=True
    nodes=m.node_tree.nodes
    bs=nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=(*base,1)
    bs.inputs['Roughness'].default_value=rough
    if emission:
        bs.inputs['Emission Color'].default_value=(*emission[0],1)
        bs.inputs['Emission Strength'].default_value=emission[1]
    else:
        v=nodes.new('ShaderNodeVertexColor');v.layer_name='Color'
        m.node_tree.links.new(v.outputs['Color'],bs.inputs['Base Color'])
    return m

stone=mat('Mine • baked rock/iron/timber',(.4,.4,.4),.93)
cyan=mat('Pool • turquoise residual crystals',(.025,.19,.24),.63,((.028,.25,.31),.63))
amber=mat('Wayfinding • warm mineral paint',(.42,.23,.08),.81,((.64,.34,.095),.43))
slots=[stone,cyan,amber]
class Batch:
    def __init__(self,name): self.name=name;self.v=[];self.f=[];self.p=[]
    def shape(self,v,f,color,i=0):
        offset=len(self.v); self.v+=v
        self.f += [tuple(offset+j for j in face) for face in f]
        for _ in f:
            scale=random.uniform(.82,1.12) if i==0 else 1
            self.p.append((i,tuple(max(0,min(1,c*scale)) for c in color)))
    def box(self,x,y,z,wx,wy,wz,color,i=0):
        self.shape([(x+a*wx/2,y+b*wy/2,z+c*wz/2) for a,b,c in [(-1,-1,-1),(1,-1,-1),(1,1,-1),(-1,1,-1),(-1,-1,1),(1,-1,1),(1,1,1),(-1,1,1)]],
          [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)],color,i)
    def panel(self,xwall,y0,z0,depth,heights,outline,color):
        # An irregular planar edge on z/y; the entire depth stays at wall.
        area2=sum(z*h2-z2*h for (z,h),(z2,h2) in zip(outline,outline[1:]+outline[:1]))
        if area2>0: outline=list(reversed(outline))
        v=[(xwall+dx,y0+h*heights,z0+z) for dx in (0,depth) for z,h in outline]
        n=len(outline); faces=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]
        faces +=[(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)]
        if depth<0: faces=[tuple(reversed(f)) for f in faces]
        self.shape(v,faces,color)
    def crystal(self,x,y,z,side,R,h,i):
        # x-attached faceted seed; off-wall projection <= 0.15m.
        v=[(x,y+math.cos(n*math.pi/3)*R,z+math.sin(n*math.pi/3)*R) for n in range(6)]
        v.append((x+side*h,y+R*.3,z-R*.21))
        fs=[tuple(reversed(range(6)))]+[(n,(n+1)%6,6)for n in range(6)]
        if side<0: fs=[tuple(reversed(f))for f in fs]
        self.shape(v,fs,(1,1,1),i)
    def finish(self):
        mesh=bpy.data.meshes.new(self.name);mesh.from_pydata([(x,-z,y) for x,y,z in self.v],[],self.f);mesh.update()
        obj=bpy.data.objects.new(self.name,mesh);scene.collection.objects.link(obj)
        used=sorted({i for i,_ in self.p})
        for i in used: mesh.materials.append(slots[i])
        color=mesh.color_attributes.new(name='Color',type='BYTE_COLOR',domain='CORNER')
        mesh.color_attributes.active_color=color
        for face,(i,col) in zip(mesh.polygons,self.p):
            face.material_index=used.index(i)
            for loop in face.loop_indices: color.data[loop].color=(*col,1)
        mesh.calc_loop_triangles()
        print('ART',self.name,len(mesh.loop_triangles),len(used))
        return obj

rock=(.092,.116,.125); timber=(.125,.08,.053); iron=(.14,.116,.093)
def courses(batch, x, side, yfloor, zmin,zmax, rows):
    # Four-sided rhythm with staggered courses, dark mortar, no random sand noise.
    colors=[(.085,.068,.059),(.147,.112,.088),(.134,.106,.087),(.085,.089,.083)]
    dz=.72
    batch.box(x+side*.018,yfloor+1.59,(zmin+zmax)/2,.034,3.18,zmax-zmin,(.055,.042,.035))
    for row in range(rows):
        z=zmin-(row%2)*.36
        while z<zmax:
            a=max(z,zmin); b=min(z+dz,zmax)
            if b-a>.08:
                yc=yfloor+.29+row*.445
                d=side*(.048+random.uniform(0,.027))
                co=colors[(row+int((z-zmin+dz)/dz))%4]
                batch.panel(x+side*.034,yc,(a+b)/2,d,1,[(-.5*(b-a)+.032,-.202),(-.5*(b-a)+.012,-.149),(-.5*(b-a)+.012,.168),(-.5*(b-a)+.058,.208),(.5*(b-a)-.045,.197),(.5*(b-a)-.012,.124),(.5*(b-a)-.012,-.171),(.5*(b-a)-.061,-.206)],co)
            z+=dz
    batch.box(x+side*.065,yfloor+2.94,(zmin+zmax)/2,.113,.24,zmax-zmin,(.15,.081,.043))
    batch.box(x+side*.093,yfloor+2.856,(zmin+zmax)/2,.081,.049,zmax-zmin,(.072,.046,.032))

pool=Batch('U36_pool_veins')
for x,s in [(-2.997,1),(2.997,-1)]:
    courses(pool,x,s,-90.31,.14,3.86,6)
    pool.box(x+s*.055,-90.13,2,.085,.22,3.75,(.042,.052,.05))
for x,side,z,dy in [(-2.988,1,2.14,.0),(2.988,-1,2.67,.16)]:
    pool.panel(x,-89.43+dy,z,side*.057,1,[(-.64,-.24),(-.32,-.43),(.25,-.32),(.66,.01),(.43,.37),(-.11,.45),(-.57,.23)],rock)
    pool.panel(x+side*.061,-89.3+dy,z,side*.033,.55,[(-.49,-.3),(-.28,-.46),(.25,-.28),(.51,.09),(.34,.27),(.02,.34),(-.31,.29)],(.06,.15,.17))
    for k in range(12):
        zp=z+random.uniform(-.49,.49)
        yp=-89.35+dy+random.uniform(-.27,.25)
        pool.crystal(x+side*.087,yp,zp,side,random.uniform(.019,.071),random.uniform(.027,.062),1)
    # Baked drip traces, above the water and entirely inside the wall band.
    for k in range(5):
        yp=-89.19+dy+random.uniform(-.1,.18)
        pool.box(x+side*.063,yp,z-.48+k*.205,.012,.2+random.random()*.32,.017,(.052,.128,.13))
pool.finish()

gal=Batch('U36_gallery_workmarks')
# Broad wall-course panels sit at the actual right wall, graded to its route.
for z0,z1 in [(19.28,21.95),(24.13,26.12),(28.26,30.02)]:
    ym=-90-((z0+z1)/2-12)*.05
    courses(gal,1.998,-1,ym,z0,z1,6)
# Main gallery beyond the existing return mouth ends at z=32. Right wall is x=2.
for z in [20.4,25.1,29.0]:
    y=-90-(z-12)*.05
    gal.panel(1.987,y+2.36,z,-.076,1,[(-.73,-.24),(-.48,-.37),(.42,-.34),(.75,-.14),(.58,.28),(.29,.38),(-.39,.34)],rock)
    gal.box(1.906,y+2.30,z,.033,.24,1.06,timber)
    gal.box(1.886,y+2.30,z,.023,.093,.84,iron)
    for q in [-.42,.42]:
        gal.box(1.874,y+2.30,z+q,.016,.24,.048,(.23,.171,.119))
    for q in [-.21,.0,.21]:
        gal.box(1.864,y+2.30,z+q,.013,.043,.063,(.43,.29,.122))
gal.finish()

ret=Batch('U36_return_route_notices')
# Thick oak frame, low masonry sill and warm iron edging across the fixed dock wall.
for y,w,h in [(-87.59,1.64,.18),(-86.70,1.64,.22)]:
    ret.box(-11.59,y,.623,w,h,.101,(.16,.085,.043))
for x in [-12.36,-10.82]:
    ret.box(x,-87.145,.619,.158,1.02,.123,(.121,.068,.043))
for i in range(5):
    ret.box(-12.28+i*.343,-87.87,.65,.318,.23,.066,(.131,.112,.095))
# z=+0.691655 is the surveyed relocated room wall. Outside shaft aperture.
# Turn notice on x=-8.526006, away from the existing lamp/cable and floor arrows.
ret.box(-11.59,-87.00,.634,1.01,.49,.082,timber)
ret.box(-11.59,-87.00,.584,.86,.35,.033,iron)
for x in [-11.985,-11.195]:
    for y in [-87.134,-86.866]:
        ret.box(x,y,.562,.051,.048,.016,(.27,.216,.16))
for x,y,w,h in [(-11.59,-87.004,.055,.17),(-11.59,-86.913,.05,.05),(-11.635,-86.951,.042,.042),(-11.545,-86.951,.042,.042),(-11.59,-87.082,.164,.031)]:
    ret.box(x,y,.561,w,h,.014,(1,1,1),2)
ret.box(-8.555,-87.46,10.84,.052,.305,.60,timber)
ret.box(-8.589,-87.46,10.84,.024,.229,.47,iron)
for z,y,w,h in [(10.91,-87.46,.16,.034),(10.80,-87.46,.044,.041),(10.843,-87.412,.04,.04),(10.843,-87.508,.04,.04)]:
    ret.box(-8.61,y,z,.014,h,w,(1,1,1),2)
ret.finish()

scene['authoring']='Original Blender-authored minor visual dressing. No collision, light objects or procedural frame logic.'
scene['units']='Meters, already positioned in the mounted first mine local frame.'
bpy.ops.wm.save_as_mainfile(filepath=str(out/'u36-first-mine-dressing.blend'),compress=True)
bpy.ops.export_scene.gltf(filepath=str(out/'u36-first-mine-dressing.glb'),export_format='GLB',export_yup=True,export_animations=False,export_lights=False,export_cameras=False,export_all_vertex_colors=True)
