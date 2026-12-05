"""D-F2 physical repair of the six frozen C donors.
Build reproducible candidate GLB bytes in memory; stdout only.
Original 347130b6 source and C sidecars are never modified.
"""
from pathlib import Path
import sys,io,math,json,base64,hashlib,importlib,struct,re
import numpy as np,trimesh
from shapely.geometry import Point,Polygon,LineString,box
from shapely.ops import nearest_points,unary_union
from shapely.affinity import rotate
m=importlib.import_module('diagnose-c-fixed-donor-leaves-r6')
B=m.ROOT/'assets-source/world-v4/review-d6-pre'
rev=json.loads((B/'r6-fixed-donor-leaf-diagnosis.json').read_text(encoding='utf8'))
rows={x['id']:x for x in rev['doors']}
def render(v):return np.asarray(v)[...,[0,2,1]]*[1,1,-1]
def painted(mesh,rgba):
    mesh.visual=trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(baseColorFactor=rgba,roughnessFactor=.84,metallicFactor=.05))
    return mesh
def cuboid(lo,hi,color):
    a,b=np.array(lo),np.array(hi)
    g=trimesh.creation.box(extents=b-a);g.apply_translation((a+b)/2)
    return painted(g,color)
def cylinder(r,z0,z1,color):
    g=trimesh.creation.cylinder(radius=r,height=z1-z0,sections=16);g.apply_translation([0,0,(z0+z1)/2]);return painted(g,color)
def ring(r0,r1,z0,z1,color):
    g=trimesh.creation.annulus(r_min=r0,r_max=r1,height=z1-z0,sections=16);g.apply_translation([0,0,(z0+z1)/2]);return painted(g,color)
def add(scene,name,g):
    g.vertices=render(g.vertices);scene.add_geometry(g,node_name=name,geom_name=name)
def load(b):return trimesh.load(io.BytesIO(b),file_type='glb',force='scene',process=False,skip_materials=True).to_mesh()
def export(s):
    # trimesh adds random six-character suffixes when importing multiple
    # primitives of one mesh. Canonicalize only those node labels.
    data=s.export(file_type='glb')
    n=struct.unpack_from('<I',data,12)[0];doc=json.loads(data[20:20+n])
    for i,node in enumerate(doc['nodes']):
        if re.fullmatch(r'door_leaf_[a-zA-Z0-9]{6}',node.get('name','')):
            node['name']=f'source-door-primitive-{i}'
    body=json.dumps(doc,separators=(',',':'),sort_keys=True).encode()
    body+=b' '*((-len(body))%4)
    remainder=data[20+n:]
    return struct.pack('<4sII',b'glTF',2,20+len(body)+len(remainder))+struct.pack('<I4s',len(body),b'JSON')+body+remainder
def create(id,validate=True):
    row=rows[id];best=row['best'];home=next(h for h in m.reg['donor']['homes'] if h['id']==row['home'])
    comp=next(c for c in home['components'] if c['instanceId']==id)
    t=best['closedTransform'];p=np.array(t['position']);R=m.rot(t['rotation']);sign=np.sign(best['openDeltaRadians'])
    asset=m.assets[comp['assetId']];uri=asset['visual']['lods'][0]['uri'];raw=m.blob(m.D,'public'+uri);assert m.sha(raw)==row['sourceSha256']
    leaf=trimesh.load(io.BytesIO(raw),file_type='glb',force='scene',process=False)
    wallv,wallf=m.mesh(home['components'][0])
    lo=np.array(best['candidateLeafCollisionLocalENH']['min']);hi=np.array(best['candidateLeafCollisionLocalENH']['max'])
    # Preserve texture/UV and source silhouette, but inset the original
    # jamb-side stile so the fixed knuckle cannot occupy the moving wood.
    scale=(hi[0]-.003-.016)/(hi[0]-lo[0]);transform=np.eye(4);transform[0,0]=scale;transform[0,3]=.016-scale*lo[0]
    leaf.apply_transform(transform)
    # Close decorative panel voids using an inset continuous wood backer. The
    # original textured geometry remains unchanged, including latch and frame.
    add(leaf,'revision-solid-wood-backer',cuboid([.017,-.018,.007],[hi[0]-.004,.018,hi[2]-.007],[.27,.15,.075,1]))
    fixed=trimesh.Scene();mounts=[]
    metal=[.13,.12,.105,1]
    for i,z in enumerate([.25,1.05,1.85]):
        wall=m.unary_union(m.section(wallv,wallf,p[2]+z))
        q=np.array(nearest_points(Point(p[:2]),wall)[1].coords[0])
        local=(np.r_[q,p[2]+z]-p)@R
        # Fixed pin + three genuine knuckles. The bracket seats against
        # the original wall with 4mm embedment; it is not a floating hinge.
        direction=local[:2]/np.linalg.norm(local[:2])
        end=local[:2]+direction*.004
        start=direction*.003
        v=end-start;mid=(end+start)/2
        g=trimesh.creation.box(extents=[np.linalg.norm(v),.004,.025])
        g.apply_transform(trimesh.transformations.rotation_matrix(math.atan2(v[1],v[0]),[0,0,1]))
        g.apply_translation([*mid,z]);add(fixed,f'jamb-bracket-{i}',painted(g,metal))
        add(fixed,f'jamb-pin-{i}',cylinder(.0025,z-.018,z+.075,metal))
        add(fixed,f'jamb-knuckle-{i}',ring(.0026,.008,z-.015,z+.010,metal))
        add(leaf,f'leaf-knuckle-{i}',ring(.0032,.013,z+.014,z+.07,metal))
        add(leaf,f'leaf-hinge-tab-{i}',cuboid([.010,-.006,z+.02],[.024,.006,z+.06],metal))
        mounts.append({'height':z,'sourceWallContactLocalENH':local.tolist(),'bracketEndLocalEN':end.tolist(),'seatDepthM':.004,'axisLocalENH':[0,0,z]})
    lbs,fbs=export(leaf),export(fixed)
    if not validate:return lbs,fbs,None
    lm=load(lbs);fm=load(fbs);lv=m.enh(lm.vertices);lf=lm.faces;fv=m.enh(fm.vertices);ff=fm.faces
    sc=m.read(m.C,'public'+home['sidecar'])
    boxes=[]
    for field in ['floors','colliders']:
        for j,b in enumerate(sc[field]):
            u,v=m.enh(b['min']),m.enh(b['max']);a,c=np.minimum(u,v)+.002,np.maximum(u,v)-.002
            if (c>a).all():boxes.append((field,j,a,c))
    def world(v,deg=0):
        a=math.radians(sign*deg);Q=np.array([[math.cos(a),-math.sin(a),0],[math.sin(a),math.cos(a),0],[0,0,1]])
        return v@Q.T@R.T+p
    # Check moving exact triangles against stationary original C boxes
    # at every half-degree. A conservative continuous envelope bounds
    # the panel/handle motion between samples (sagitta < 0.012 mm).
    hits=[];continuous=[]
    for deg in np.linspace(0,90,181):
        v=world(lv,deg);tri=v[lf]
        hit=[f'{field}[{j}]' for field,j,a,c in boxes if m.sat(tri,a,c)]
        if hit:hits.append([float(deg),hit])
    # Source leaf body envelope excludes only explicit narrow hinge axis
    # pieces; hinge clearance is independently checked in the sampled mesh.
    leafPoly=Polygon([[lo[0],lo[1]],[hi[0],lo[1]],[hi[0],hi[1]],[lo[0],hi[1]]])
    radius=math.hypot(hi[0],max(abs(lo[1]),abs(hi[1])))
    sag=radius*(1-math.cos(math.radians(.25)))
    def body(deg):
        xy=np.asarray(rotate(leafPoly,sign*deg,origin=(0,0)).exterior.coords)
        return Polygon(xy@R[:2,:2].T+p[:2])
    for i in range(180):
        poly=unary_union([body(i*.5),body((i+1)*.5)]).convex_hull.buffer(sag)
        hit=[f'{field}[{j}]' for field,j,a,c in boxes if p[2]+hi[2]>a[2] and p[2]+lo[2]<c[2] and poly.intersection(box(a[0],a[1],c[0],c[1])).area>1e-8]
        if hit:continuous.append([i,hit])
    # True closed/open geometry ray checks, no invisible collider as proxy.
    ray_checks=[];width=m.doors[id]['sourceFixedSpec']['width']
    def ray_hit(v,f,o,dr,L):
        tri=v[f];e1=tri[:,1]-tri[:,0];e2=tri[:,2]-tri[:,0]
        hvec=np.cross(dr,e2);det=np.einsum('ij,ij->i',e1,hvec)
        mask=abs(det)>1e-10;inv=np.divide(1,det,out=np.zeros_like(det),where=mask)
        rel=o-tri[:,0];u=np.einsum('ij,ij->i',rel,hvec)*inv;q=np.cross(rel,e1)
        vv=q@dr*inv;dist=np.einsum('ij,ij->i',e2,q)*inv
        return bool(np.any(mask&(u>=-1e-7)&(vv>=-1e-7)&(u+vv<=1+1e-7)&(dist>=0)&(dist<=L)))
    closed=world(lv);opened=world(lv,90);fw=R[:,0];normal=R[:,1]
    for z in np.linspace(.05,1.7,12):
        for dx in [-.28,-.14,0,.14,.28]:
            center=p+fw*(width/2+dx)+[0,0,z]
            origin=center-normal*.65
            ray_checks.append({'z':float(z),'dx':dx,'closed':ray_hit(closed,lf,origin,normal,1.3),'open':ray_hit(opened,lf,origin,normal,1.3),'wall':ray_hit(wallv,wallf,origin,normal,1.3),'bracket':ray_hit(world(fv),ff,origin,normal,1.3)})
    # Body-sized swept footprint in both directions through the opening.
    center=p+fw*width/2;ends=[center-normal*.65,center+normal*.65]
    path=LineString([e[:2] for e in ends]);capsule=path.buffer(.28)
    body_hits=[f'{field}[{j}]' for field,j,a,c in boxes if p[2]+1.7> a[2] and p[2]+.05<c[2] and capsule.intersects(box(a[0],a[1],c[0],c[1]))]
    open_body_hit=body(90).intersects(capsule)
    fixed_slice_hits=[]
    for z in [.25,1.05,1.85]:
        for dh in [-.01,0,.025,.045]:
            zs=p[2]+z+dh
            fx=m.unary_union(m.section(world(fv),ff,zs))
            if fx.is_empty:continue
            for deg in range(91):
                lx=m.unary_union(m.section(world(lv,deg),lf,zs))
                if not lx.is_empty and lx.intersects(fx):fixed_slice_hits.append([z,dh,deg])
    receipt={'id':id,'sourceAsset':comp['assetId'],'originalUri':uri,'originalSha256':m.sha(raw),'closedTransform':t,'openDeltaRadians':best['openDeltaRadians'],'mounts':mounts,'leafSha256':m.sha(lbs),'jambSha256':m.sha(fbs),'leafBytes':len(lbs),'jambBytes':len(fbs),'leafTriangles':len(lf),'jambTriangles':len(ff),'originalBoxHits':hits,'continuousBodyEnvelopeHits':continuous,'continuousEnvelopeSagittaM':sag,'sampledHingeIntersections':fixed_slice_hits,'closedRayPassed':sum(x['closed'] for x in ray_checks),'openRayPassed':sum(not(x['open'] or x['wall'] or x['bracket']) for x in ray_checks),'rayCount':len(ray_checks),'rayFailures':[x for x in ray_checks if not x['closed'] or x['open'] or x['wall'] or x['bracket']],'bodyRoute':{'endsENH':[x.tolist() for x in ends],'radius':.28,'height':1.7,'staticBoxHits':body_hits,'openLeafEnvelopeHit':bool(open_body_hit),'closedLeafEnvelopeHit':bool(body(0).intersects(capsule))},'leafCollisionLocalENH':{'min':lo.tolist(),'max':hi.tolist(),'semantic':'non-supporting closed door leaf; original envelope retained; hinge separately declared'},'candidateOnly':True,'mountAllowed':False}
    return lbs,fbs,receipt
if __name__=='__main__':
    id=sys.argv[1];l,f,r=create(id,validate=len(sys.argv)==2)
    if len(sys.argv)==2:print('D_F2 '+json.dumps(r,separators=(',',':'),allow_nan=False))
    else:
        b=l if sys.argv[2]=='leaf' else f
        start=int(sys.argv[3]);end=start+6000
        print('GLB_PART '+base64.b64encode(b[start:end]).decode())
