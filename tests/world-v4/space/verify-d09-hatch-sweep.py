"""Conservative cross-section sweep of original TLS aft hatch, all four
real hull/berth assemblies. Uses exact source triangle slices per H band.
Report contacts rather than silently excluding furniture/frame."""
from pathlib import Path
p=Path(__file__).with_name('verify-station-expedition-r3.py')
exec(compile(p.read_text(encoding='utf8').split('import sys\ncounts=[]')[0],str(p),'exec'))
from shapely.geometry import Polygon,LineString,Point
from shapely.ops import unary_union
from shapely.affinity import rotate,translate
from shapely.geometry import box
import sys
def clip(poly,z,above):
    out=[]
    for a,b in zip(poly,np.roll(poly,-1,axis=0)):
        aa=a[2]>=z if above else a[2]<=z;bb=b[2]>=z if above else b[2]<=z
        if aa:out.append(a)
        if aa!=bb:out.append(a+(b-a)*(z-a[2])/(b[2]-a[2]))
    return np.asarray(out)
def projection(T,low,high):
    polys=[]
    for t in T[(T[:,:,2].max(1)>=low)&(T[:,:,2].min(1)<=high)]:
        q=clip(t,low,True)
        if len(q)<2:continue
        q=clip(q,high,False)
        if len(q)<2:continue
        a=Polygon(q[:,:2]) if len(q)>=3 else None
        if a is not None and a.is_valid and a.area>1e-12:polys.append(a)
        else:polys.append(LineString(q[:,:2]).buffer(.0003))
    return unary_union(polys)
out=[];opens.clear()
SHIFT=float(__import__('os').environ.get('D09_HINGE_SHIFT','0.06'))
def solid_boxes(m,inv):
    m=m.copy();m.apply_transform(inv);m.merge_vertices(merge_tex=True,merge_norm=True);res=[]
    for g in m.split(only_watertight=True):
        if len(g.faces)!=12:continue
        v=enh(g.vertices);a=v.min(0);b=v.max(0)
        if abs(abs(g.volume)-np.prod(b-a))<1e-6:res.append((a,b))
    return res
for key in ['interceptor','escort','expedition','transport-engineering']:
    if len(sys.argv)>1 and key not in sys.argv[1:]:continue
    id='port-'+key+'-cabin-17';i=I[id]
    inv=np.linalg.inv(mat(i,i['transform']))
    moving=mesh(i,i['transform']);moving.apply_transform(inv);T=enh(moving.triangles)
    low,high=T[:,:,2].min(),T[:,:,2].max()
    rad=float(np.linalg.norm(T[:,:,:2],axis=2).max())
    origin=np.array(i['transform']['position'])
    # Get nearby actual obstacles before reading detailed GLBs.
    near=[]
    for x in I.values():
        if x['instanceId']==id:continue
        a,b=bounds(x)
        if np.any(a>origin+[rad+.1,rad+.1,high+.01]) or np.any(b<origin+[-rad-.1,-rad-.1,low-.01]):continue
        m=mesh(x,x['transform']);m.apply_transform(inv);tt=enh(m.triangles)
        mask=np.all(tt.max(1)>[-rad-.1,-rad-.1,low-.001],1)&np.all(tt.min(1)<[rad+.1,rad+.1,high+.001],1)
        if mask.any():near.append((x['instanceId'],tt[mask]))
    leaf=solid_boxes(mesh(i,i['transform']),inv);frame=solid_boxes(mesh(I['port-'+key+'-cabin-16'],I['port-'+key+'-cabin-16']['transform']),inv)
    assert len(leaf)==len(frame)==4
    maxsolid=0;maxold=0;maxvol=0;volChecks=0
    for angle in np.linspace(0,-90,901):
        for a,b in leaf:
            pa=rotate(box(a[0],a[1],b[0],b[1]),float(angle),origin=(0,0))
            for c,d in frame:
                height=max(0,min(b[2],d[2])-max(a[2],c[2]))
                if height==0:continue
                pb=box(c[0],c[1],d[0],d[1]);maxold=max(maxold,pa.intersection(pb).area)
                overlap=translate(pa,yoff=-SHIFT).intersection(pb).area
                maxsolid=max(maxsolid,overlap);maxvol=max(maxvol,overlap*height);volChecks+=1
    v=read(B/'d09-hatch-mount/variant.json');mount=v['mountAsset']
    f=ROOT/'public'/mount['uri'].lstrip('/');assert hashlib.sha256(f.read_bytes()).hexdigest()==mount['sha256']
    m=trimesh.load(f,force='scene',process=False).to_mesh();near.append(('d09-hinge-mount',enh(m.triangles)))
    # Pins deliberately engage the pivot; brackets must not enter moving volume.
    sidecar=read(ROOT/mount['sidecar'])
    for angle in np.linspace(0,-90,901):
        for a,b in leaf:
            pa=translate(rotate(box(a[0],a[1],b[0],b[1]),float(angle),origin=(0,0)),yoff=-SHIFT)
            for c in sidecar['colliders']:
                x,y=c['min'],c['max'];height=max(0,min(b[2],y[2])-max(a[2],x[2]))
                if height<=0:continue
                pb=box(x[0],x[1],y[0],y[1])
                assert pa.intersection(pb).difference(Point(0,-SHIFT).buffer(.025)).area*height<1e-10
    bands=np.linspace(low,high,22)
    checks=0;maxarea=0.;examples=[];worst=None;contacts=0
    # Source TLS hinge rotation is -90 degrees. Tiny hinge-axis contact is
    # recorded separately; do not exclude an entire frame or leaf body.
    hinge=Point(0,0).buffer(.025)
    for l,h in zip(bands,bands[1:]):
        movingBand=projection(T,l,h)
        fixed=[(k,projection(t,l,h)) for k,t in near]
        for deg in np.linspace(0,-90,181):
            a=translate(rotate(movingBand,float(deg),origin=(0,0)),yoff=-SHIFT).difference(translate(hinge,yoff=-SHIFT))
            for k,b in fixed:
                checks+=1
                if b.is_empty or not a.intersects(b):continue
                contact=a.intersection(b)
                if contact.area>1e-6:
                    contacts+=1
                    if contact.area>maxarea:maxarea=contact.area;worst=[k,float(deg),float(l),float(h),float(contact.area),list(contact.bounds)]
                    if len(examples)<6:examples.append([k,float(deg),float(l),float(contact.area)])
    record={'shipId':key,'hingeShiftLocalNorth':-SHIFT,'exactBoxChecks':volChecks,'oldSolidOverlapM2':maxold,'revisedSolidOverlapM2':maxsolid,'revisedSolidOverlapM3':maxvol,'heightBands':len(bands)-1,'poses':181,'nearMeshCount':len(near),'checks':checks,'contactsOutsideHinge':contacts,'maxProjectedOverlapM2':maxarea,'worst':worst,'examples':examples}
    print('D09_HATCH '+json.dumps(record),flush=True);out.append(record)
print('D09_HATCH_TOTAL '+json.dumps({'ships':len(out),'contacts':sum(x['contactsOutsideHinge'] for x in out),'checks':sum(x['checks'] for x in out)}),flush=True)
assert not any(x['revisedSolidOverlapM3']>1e-10 or x['contactsOutsideHinge'] for x in out),'hatch contact needs physical revision or exact contact classification'
