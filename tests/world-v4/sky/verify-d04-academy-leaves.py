"""Actual original and independently revised leaf meshes.
Conservative full-height leaf footprint test + exact aperture rays.
The shell/jamb test checks added and original moving footprints against
the source shell's entrance-region triangle projections in height bands.
No state binding/production mounting."""
from pathlib import Path
import sys,importlib,io,json,math,hashlib
import numpy as np,trimesh
from shapely.geometry import Polygon,Point,box,LineString
from shapely.ops import unary_union
from shapely.affinity import rotate,translate
ROOT=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT/'tools/asset-pipeline/import-source'))
gen=importlib.import_module('sky-space-d04-academy-leaf')
pc=gen.pc;enh=gen.enh
BASE=ROOT/'public/models/world-v4/sky'
H=gen.H;HINGE={'left':-gen.HALF,'right':gen.HALF};OLD_HINGE={'left':-1.25,'right':1.25}
def load(b):return trimesh.load(io.BytesIO(b),file_type='glb',force='scene',process=False).to_mesh()
def project(mesh):
    # Conservative projection of ALL actual triangles; no omitted knob/brace.
    tris=enh(mesh.triangles)
    return unary_union([p for t in tris for p in [Polygon(t[:,:2])] if p.is_valid and p.area>1e-12])
def pose(poly,side,angle,hinges=HINGE):
    return translate(rotate(poly,angle if side=='left' else -angle,origin=(0,0),use_radians=False),hinges[side],H)
def meshpose(mesh,side,angle,hinges=HINGE):
    m=mesh.copy()
    a=math.radians(angle if side=='left' else -angle)
    m.apply_transform(trimesh.transformations.rotation_matrix(a,[0,1,0]))
    m.apply_translation(pc([hinges[side],H,.1]));return m
def rayhit(m,points,dirs,L):
    p,i,_=m.ray.intersects_location(points,dirs,multiple_hits=True)
    out=np.full(len(points),np.inf)
    for q,k in zip(p,i):
        d=float((q-points[k])@dirs[k])
        if -1e-6<=d<=L+1e-6:out[k]=min(out[k],max(0,d))
    return out
def clip(poly,z,above):
    out=[]
    for a,b in zip(poly,np.roll(poly,-1,axis=0)):
        aa=a[2]>=z if above else a[2]<=z;bb=b[2]>=z if above else b[2]<=z
        if aa:out.append(a)
        if aa!=bb:out.append(a+(b-a)*(z-a[2])/(b[2]-a[2]))
    return np.array(out)
def shell_bands():
    # Entrance jamb and stone trim from the actual original source, not AABB.
    import json
    a=json.loads((ROOT/'assets-source/world-v4/sky/academy-full-v1/assembly.json').read_text(encoding='utf8'))
    uri=next(x for x in a['assets'] if x['assetId']=='uw.sky.academy.shell')['visual']['lods'][0]['uri']
    m=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
    triangles=enh(m.triangles);lo=triangles.min(1);hi=triangles.max(1)
    use=np.all(hi>[-2.9,H-.3,.1001],axis=1)&np.all(lo<[2.9,H+1.6,4.5999],axis=1)
    triangles=triangles[use]
    bands=[]
    for low,high in zip(np.linspace(.10,4.60,46)[:-1],np.linspace(.10,4.60,46)[1:]):
        polys=[]
        for t in triangles:
            if t[:,2].max()<low or t[:,2].min()>high:continue
            q=clip(t,low,True)
            if len(q)<2:continue
            q=clip(q,high,False)
            if len(q)<2:continue
            a=Polygon(q[:,:2]) if len(q)>=3 else None
            if a is not None and a.is_valid and a.area>1e-12:polys.append(a)
            else:polys.append(LineString(q[:,:2]).buffer(.0005))
        bands.append((low,high,unary_union(polys)))
    return bands
source={};revised={};records={}
for s in HINGE:
    raw=(BASE/'academy-full-v1'/('door-'+s+'.glb')).read_bytes()
    source[s]=load(raw)
    data,rec=gen.revision(s);actual=BASE/'d04-academy-leaves'/('door-'+s+'.glb')
    if actual.exists():assert actual.read_bytes()==data;data=actual.read_bytes()
    revised[s]=load(data);records[s]=rec
jraw,jrec=gen.jamb();jp=BASE/'d04-academy-leaves'/'door-jamb.glb'
if jp.exists():assert jp.read_bytes()==jraw;jraw=jp.read_bytes()
jamb=load(jraw);jamb.apply_translation(pc([0,H,.1]));jpoly=project(jamb)
orig=trimesh.util.concatenate([meshpose(source[s],s,0,OLD_HINGE) for s in HINGE])
closed=trimesh.util.concatenate([meshpose(revised[s],s,0) for s in HINGE]+[jamb])
# Whole clear aperture except the intended hinge-side hardware margins.
points=np.array([pc([e,H-.5,h]) for e in np.linspace(-1.20,1.20,241) for h in np.linspace(.12,4.58,19)])
dirs=np.tile(pc([0,1,0]),(len(points),1))
oldhit=np.isfinite(rayhit(orig,points,dirs,1.0));newhit=np.isfinite(rayhit(closed,points,dirs,1.0))
assert newhit.all(),('closed actual gaps',enh(points[~newhit])[:10].tolist(),int((~newhit).sum()))
opened=trimesh.util.concatenate([meshpose(revised[s],s,90) for s in HINGE]+[jamb])
center=np.array([pc([e,H-.6,h]) for e in np.linspace(-.8,.8,17) for h in [.35,.95,1.65]])
assert not np.isfinite(rayhit(opened,center,np.tile(pc([0,1,0]),(len(center),1)),2.1)).any()
poly={s:project(revised[s]) for s in HINGE}
steps=np.linspace(0,90,181)
# Open left (astragal) first, then right. Closing reverses the exact poses.
interleaf=[];jambhits=[]
for stage in [0,1]:
    for a in steps:
        l,r=(a,0) if stage==0 else (90,a)
        overlap=pose(poly['left'],'left',l).intersection(pose(poly['right'],'right',r)).area
        if overlap>1e-8:interleaf.append([stage,float(a),float(overlap)])
        for side,ang in [('left',l),('right',r)]:
            z=pose(poly[side],side,ang).intersection(jpoly).area
            if z>1e-8:jambhits.append([stage,side,float(a),float(z)])
print('D04_LEAF_PAIR '+json.dumps({'closedRays':len(points),'oldBlocked':int(oldhit.sum()),'newBlocked':int(newhit.sum()),'openRays':len(center),'pairSweepSamples':len(steps)*2,'pairFailures':interleaf[:10],'pairFailureCount':len(interleaf),'jambFailureCount':len(jambhits),'jambExamples':jambhits[:10]}),flush=True)
# Survey shell bands. This is conservative along each 10cm band; actual
# frame contact can be more restrictive than leaf-to-leaf clearance.
bands=shell_bands();shellhits=[];maxarea=0;worst=None;maxOriginal=0;maxNewOnly=0
oldpoly={s:project(source[s]) for s in HINGE}
for side in HINGE:
    for a in steps:
        p=pose(poly[side],side,a)
        for low,high,b in bands:
            # Ignore only the original hinge-mount 20mm radius, not the doorway.
            contact=p.intersection(b).difference(Point(HINGE[side],H).buffer(.020))
            oldcontact=pose(oldpoly[side],side,a,OLD_HINGE).intersection(b).difference(Point(OLD_HINGE[side],H).buffer(.020))
            z=contact.area;maxOriginal=max(maxOriginal,oldcontact.area);maxNewOnly=max(maxNewOnly,contact.difference(oldcontact).area)
            if z>1e-6:
                if z>maxarea:worst=[side,float(a),float(low),float(z),list(contact.bounds),oldcontact.area];maxarea=z
                if len(shellhits)<15:shellhits.append([side,float(a),float(low),float(z)])
print('D04_LEAF_SHELL '+json.dumps({'bandCount':len(bands),'maxOverlapM2':maxarea,'maxOriginalM2':maxOriginal,'maxNewOnlyM2':maxNewOnly,'worst':worst,'examples':shellhits}),flush=True)
assert not interleaf
assert not jambhits
assert not shellhits
