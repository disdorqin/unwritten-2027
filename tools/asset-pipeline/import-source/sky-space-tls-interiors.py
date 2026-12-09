"""Build/test TLS interior and reusable facility candidates in actual ENH coordinates.
No exterior hull attachment, runtime domain, oxygen or boarding authority.
"""
from pathlib import Path
import json, hashlib, math, itertools
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/tls-v1'
import sys
BOARDING='--boarding' in sys.argv
OUT=SRC/('boarding-v1' if BOARDING else 'interiors-v1')
PUB=ROOT/'public/models/world-v4/space/tls-v1'/OUT.name
def read(p):return json.loads(p.read_text(encoding='utf8'))
def write(p,d):p.write_text(json.dumps(d,indent=2,allow_nan=False)+'\n',encoding='utf8')
def digest(p):return hashlib.sha256(p.read_bytes()).hexdigest()
idx=read(SRC/'index.json');layout=read(SRC/'cockpit-assembly.json')
records={r['id']:r for r in idx['records']}
def enh(a):return np.asarray(a)[...,[0,2,1]]*[1,-1,1]
def pc(a):return np.asarray(a)[...,[0,2,1]]*[1,1,-1]
def mesh(key):
    r=records[key];p=ROOT/'public'/r['uri'].lstrip('/')
    assert digest(p)==r['sha256']
    return trimesh.load(p,force='scene',process=False,skip_materials=True).to_mesh()
def new_mesh(name,boxes):
    pieces=[]
    for center,extent,col in boxes:
        m=trimesh.creation.box(extents=np.asarray(extent)[[0,2,1]])
        m.apply_translation(pc(center));m.visual.face_colors=np.tile(col,(len(m.faces),1));pieces.append(m)
    m=trimesh.util.concatenate(pieces);p=PUB/(name+'.glb');p.write_bytes(m.export(file_type='glb'))
    records[name]={'id':name,'uri':'/'+p.relative_to(ROOT/'public').as_posix(),'sha256':digest(p),'bytes':p.stat().st_size,'triangles':len(m.faces),'boundsENH':{'min':enh(m.vertices).min(0).tolist(),'max':enh(m.vertices).max(0).tolist()},'source':'project-authored physical enclosure'}
    return m
OUT.mkdir(exist_ok=True);PUB.mkdir(parents=True,exist_ok=True)
if BOARDING:
    refit=read(OUT/'refit.json')
    assert refit['retainedOriginalTriangles']==refit['originalTriangles']==43486
    records.update({x['id']:x for x in refit['assets']})
# A physical removable aperture cap is a separate new part. Dimensions
# match the source habitat cross-section, not a claim of pressure sealing.
dark=[55,65,75,255];trim=[128,143,151,255];accent=[175,92,38,255]
if not BOARDING:new_mesh('rear-endcap',[([0,0,1.30],[4.20,.16,2.60],dark),([0,.095,1.30],[3.82,.035,2.24],trim),([0,.12,.28],[3.82,.045,.15],accent)])
if not BOARDING:new_mesh('entry-frame',[
    ([-1.68,0,1.30],[.84,.22,2.60],dark),([1.68,0,1.30],[.84,.22,2.60],dark),
    ([0,0,2.43],[2.52,.22,.34],dark),([0,0,.034],[2.52,.22,.068],trim),
    ([-1.27,0,1.20],[.10,.29,2.28],trim),([1.27,0,1.20],[.10,.29,2.28],trim),
    ([-1.32,-.21,.35],[.16,.25,.13],trim),([-1.32,-.21,1.95],[.16,.25,.13],trim)])
if not BOARDING:new_mesh('entry-leaf',[
    ([0,0,1.20],[2.40,.12,2.26],dark),([0,-.07,1.20],[2.16,.035,1.94],trim),([0,-.095,1.20],[2.05,.02,.12],accent)])
if not BOARDING:new_mesh('entry-landing',[([0,0,.034],[3.16,2.90,.068],trim),([-1.55,0,.55],[.06,2.90,1.0],dark),([1.55,0,.55],[.06,2.90,1.0],dark)])
if BOARDING:
    # Physical aperture closure and docking apron, independent of the
    # original exterior hull datum. Existing refit door occupies 1.70m.
    new_mesh('aft-dock-apron',[
        ([0,-8.69,.034],[3.16,3.10,.068],trim),
        ([-1.55,-8.69,.55],[.06,3.10,1.0],dark),
        ([1.55,-8.69,.55],[.06,3.10,1.0],dark)])
    new_mesh('aft-dock-bulkhead',[
        ([-1.475,-7.23,1.30],[1.25,.16,2.60],dark),
        ([1.475,-7.23,1.30],[1.25,.16,2.60],dark),
        ([0,-7.23,2.39],[1.70,.16,.42],dark),
        ([0,-7.23,.034],[1.70,.16,.068],trim)])
# Cache source geometry, preserving exact triangle positions.
needed=['corr_bay','hab_bay','bulkhead','cockpit-body','cockpit-glazing','cabin_props','locker','rack','crate_a','crate_b','navtable','rear-endcap','entry-frame','entry-leaf','entry-landing']
if BOARDING:needed=['corr_bay','hab_bay','bulkhead','cockpit-body','cockpit-glazing','cabin-props-refit','aft-pressure-leaf','aft-dock-apron','aft-dock-bulkhead']
meshes={k:mesh(k) for k in needed}
tri={k:enh(m.triangles) for k,m in meshes.items()}
def inst(key,e,n,h=0,yaw=0,role=None):
    return {'assetId':key,'positionENH':[e,n,h],'yawRadians':yaw,'role':role or 'static'}
def transform(t,i):
    a=i['yawRadians'];r=np.array([[math.cos(a),-math.sin(a),0],[math.sin(a),math.cos(a),0],[0,0,1]])
    return t@r.T+np.asarray(i['positionENH'])
# Query exact triangles, finite ray, group nearby triangles by 0.5m EN
# cell on demand. No AABB is accepted as geometry.
class Query:
    def __init__(self,items,triangle_map=None):
        source=tri if triangle_map is None else triangle_map
        self.t=np.concatenate([transform(source[i['assetId']],i) for i in items]);self.lo=self.t.min(1);self.hi=self.t.max(1);self.cache={}
    def candidates(self,a,b):
        k=tuple(np.floor(np.r_[a[:2]-.00001,b[:2]+.00001]/.5).astype(int))
        if k not in self.cache:
            lo=np.array(k[:2])*.5;hi=(np.array(k[2:])+1)*.5
            self.cache[k]=np.flatnonzero(np.all(self.hi[:,:2]>=lo,1)&np.all(self.lo[:,:2]<=hi,1))
        ix=self.cache[k];return ix[np.all(self.hi[ix]>=a-.00001,1)&np.all(self.lo[ix]<=b+.00001,1)]
    def hits(self,o,d,L):
        o=np.asarray(o);d=np.asarray(d);end=o+d*L
        q=self.t[self.candidates(np.minimum(o,end),np.maximum(o,end))]
        if not len(q):return np.empty(0)
        a=q[:,0];u=q[:,1]-a;v=q[:,2]-a;p=np.cross(d,v);det=np.sum(u*p,1);good=abs(det)>1e-11
        inv=np.divide(1.,det,out=np.zeros_like(det),where=good);z=o-a;b=np.sum(z*p,1)*inv;w=np.cross(z,u);c=w@d*inv;s=np.sum(v*w,1)*inv
        return s[good&(b>=-1e-6)&(c>=-1e-6)&(b+c<=1+1e-6)&(s>=-.0005)&(s<=L+.0005)]
    def floor(self,e,n):
        t=self.hits([e,n,.32],[0,0,-1],.35)
        return .32-float(t.min()) if len(t) else None
def sample_route(points,step=.08):
    out=[]
    for a,b in zip(points,points[1:]):
        a=np.asarray(a,float);b=np.asarray(b,float);N=max(1,math.ceil(np.linalg.norm(b-a)/step))
        out.extend(a+(b-a)*k/N for k in range(N))
    return np.array(out+[np.asarray(points[-1],float)])
def verify(items,points):
    q=Query(items);route=sample_route(points);R=.28;H=1.8
    offsets=np.array([[0,0]]+[[R*math.cos(a),R*math.sin(a)] for a in np.arange(12)*math.pi/6])
    missing=[];blocked=[];levels=[];floors=0;clearance=0;sweep=0;steps=[]
    for p in route:
        ys=[]
        for off in offsets:
            e,n=p+off;y=q.floor(e,n);floors+=1
            if y is None:missing.append([float(e),float(n)]);continue
            ys.append(y)
            # Start just above the local measured surface. Includes
            # exact fixtures/door/ceiling geometry up through head height.
            if len(q.hits([e,n,y+.035],[0,0,1],H-.035)):blocked.append([float(e),float(n),float(y)])
            clearance+=1
        levels.append(max(ys) if len(ys)==len(offsets) else None)
        if ys:steps.append(max(ys)-min(ys))
    swept=[]
    for k,(a,b) in enumerate(zip(route,route[1:])):
        if levels[k] is None or levels[k+1] is None:continue
        delta=b-a;L=float(np.linalg.norm(delta))
        if L<1e-8:continue
        direction=delta/L;side=np.array([-direction[1],direction[0]])
        h=max(levels[k],levels[k+1])
        for x in [-R,0,R]:
            for y in [.18,.85,1.70]:
                p=a+side*x
                if len(q.hits([*p,h+y],[*direction,0],L)):swept.append([k,float(x),y])
                sweep+=1
    rises=[abs(b-a) for a,b in zip(levels,levels[1:]) if a is not None and b is not None]
    result={'routeEN':np.asarray(points).tolist(),'lengthMetres':float(np.linalg.norm(np.diff(np.asarray(points),axis=0),axis=1).sum()),'sampleCount':len(route),'floorProbes':floors,'missingFloor':len(missing),'clearanceProbes':clearance,'blockedClearance':len(blocked),'sweepRays':sweep,'blockedSweep':len(swept),'maxStepRise':max(rises,default=0),'maxFootprintRelief':max(steps,default=0),'missingExamples':missing[:8],'blockedExamples':blocked[:8],'sweepExamples':swept[:8]}
    result['pass']=not missing and not blocked and not swept and result['maxStepRise']<=.19 and result['maxFootprintRelief']<=.19
    return result
ship=[inst(i['assetId'],*i['positionENH']) for k in ['corridorInstances','habitatInstances','bulkheadInstances'] for i in layout[k]]
ship += [inst('cockpit-body',0,0),inst('cockpit-glazing',0,0),inst('cabin_props',0,0)]
# Original aft hatch frame remains intact; its 0.415m sill blocks an
# ordinary boarding step. Start INSIDE the aft compartment. This proves
# interior transit to the seat-side aisle, not exterior boarding.
ship_route=[[0,-6.4],[0,4.05],[.92,4.05],[.92,4.53]]
if BOARDING:
    ship=[i for i in ship if i['assetId']!='cabin_props']
    ship += [inst('cabin-props-refit',0,0),inst('aft-dock-apron',0,0),inst('aft-dock-bulkhead',0,0)]
    ship_route=[[0,-9.88],[0,-6.4],[0,4.05],[.92,4.05],[.92,4.53]]
# Same actual kit creates distinct first-person facility layouts with a
# real entrance threshold and rear end cap. These are local candidates
# for later approved planet terrain placement, not existing planet IDs.
def facility(kind):
    items=[inst('hab_bay',0,1.1*k) for k in range(8)]
    items += [inst('entry-frame',0,-.55),inst('entry-landing',0,-2.0),inst('rear-endcap',0,8.25)]
    if kind=='research':
        items += [inst('navtable',-.98,5.5,.068),inst('locker',-1.55,2.2,.068),inst('crate_b',1.5,2.2,.068)]
        route=[[0,-3.05],[0,2.9],[.8,3.7],[.8,7.6]]
    elif kind=='industrial':
        items += [inst('rack',-1.5,2.0,.068,math.pi/2),inst('locker',1.55,4.4,.068),inst('crate_a',-1.5,6.3,.068),inst('crate_b',-1.5,7.0,.068)]
        route=[[0,-3.05],[0,7.6]]
    else:
        items += [inst('locker',-1.5,1.8,.068),inst('locker',1.5,3.3,.068),inst('rack',1.45,6.2,.068,-math.pi/2),inst('crate_a',-1.5,6.6,.068)]
        route=[[0,-3.05],[0,7.6]]
    return items,route
packs=[]
for kind,items,route in ([('ship-boarding',ship,ship_route)] if BOARDING else [('ship-interior',ship,ship_route)]+[(k,*facility(k)) for k in ['research','industrial','habitat']]):
    print('verify',kind,flush=True)
    if kind=='ship-boarding':
        e,n,h=refit['hingeENH']
        leaf=inst('aft-pressure-leaf',e,n,h,role='dynamic-entry-leaf')
        opened=inst('aft-pressure-leaf',e,n,h,refit['openYawRadians'],role='dynamic-entry-leaf-open')
        report=verify(items+[opened],route)
        reverse=verify(items+[opened],route[::-1])
        leafquery=Query([leaf]);closed=sum(bool(len(leafquery.hits([x,n-.6,z],[0,1,0],1.2))) for x in [-.60,-.28,0,.28,.60] for z in [.25,.9,1.7])
        report.update(closedLeafRays=15,closedLeafBlocked=closed,returnRoute=reverse)
        report['pass'] &= closed==15 and reverse['pass']
        packs.append({'id':kind,'instances':items+[leaf],'openLeafPose':opened,'hingeENH':refit['hingeENH'],'report':report,'scope':'docking apron to pilot-side aisle and return; no exterior hull attachment or live occupancy'})
    elif kind=='ship-interior':
        report=verify(items,route)
        packs.append({'id':kind,'instances':items,'originalAftHatch':'retained, boarding not certified; route starts inside','report':report})
    else:
        # Hinge at x=-1.2, outward opening 90 degrees. Test the actual
        # transformed leaf in the open pose, not removal of door geometry.
        frame=next(i for i in items if i['assetId']=='entry-frame');e,n,h=frame['positionENH']
        leaf=inst('entry-leaf',e,n-.25,h,role='dynamic-entry-leaf')
        opened=inst('entry-leaf',e-1.2,n-.25-1.2,h,-math.pi/2,role='dynamic-entry-leaf-open')
        report=verify(items+[opened],route)
        leafquery=Query([leaf]);closed=sum(bool(len(leafquery.hits([x,n-.6,z],[0,1,0],1.2))) for x in [-.85,-.28,0,.28,.85] for z in [.22,.9,1.7])
        report['closedLeafRays']=15;report['closedLeafBlocked']=closed;report['pass'] &= closed==15
        packs.append({'id':kind,'instances':items+[leaf],'openLeafPose':opened,'hingeENH':[e-1.2,n-.25,h],'openState':'actual leaf at outward 90deg pose; motion/interlock not certified','report':report})
    print(json.dumps(report),flush=True)
write(OUT/'route-report.json',{'packs':packs,'state':'offline exact exported triangles; not controller acceptance'})
assert all(p['report']['pass'] for p in packs),'failed geometry: see route-report'
# Exact source floor triangle subsets, compact indices; no fabricated
# plane. Source mesh is retained as collision geometry input for other
# obstacles. Floor subset intentionally excludes all elevated furniture.
support={}
for k in (['corr_bay','hab_bay','bulkhead','cockpit-body','cabin-props-refit','aft-dock-apron','aft-dock-bulkhead'] if BOARDING else ['corr_bay','hab_bay','bulkhead','cockpit-body','entry-frame','entry-landing']):
    t=tri[k];norm=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]);mag=np.linalg.norm(norm,axis=1)
    # Preserve low structural step/bevel triangles that intersect the
    # exact floor-ray slab, including sloped threshold facets. Runtime
    # must still apply its slope policy; this is source geometry, not a
    # declaration that every retained face is walkable.
    ok=(t[:,:,2].min(1)<=.32)&(t[:,:,2].max(1)>=-.03)&(abs(norm[:,2])>1e-10)&(mag>1e-10)
    v,ix=np.unique(np.round(t[ok].reshape(-1,3),6),axis=0,return_inverse=True)
    support[k]={'sourceSha256':records[k]['sha256'],'verticesENH':v.tolist(),'triangles':ix.reshape(-1,3).tolist()}
(OUT/'support-triangles.json').write_text(json.dumps(support,separators=(',',':'),allow_nan=False)+'\n',encoding='utf8')
# Re-read the actual serialized floor sidecar and compare every footprint
# probe to the full source meshes in the validated configuration.
loaded=read(OUT/'support-triangles.json')
support_map={k:np.asarray(v['verticesENH'])[np.asarray(v['triangles'])] for k,v in loaded.items()}
for pack in packs:
    items=[i for i in pack['instances'] if i['role']!='dynamic-entry-leaf']
    if 'openLeafPose' in pack:items.append(pack['openLeafPose'])
    full=Query(items);floor=Query([i for i in items if i['assetId'] in support_map],support_map)
    probes=0;err=0.
    for p in sample_route(pack['report']['routeEN']):
        for off in [[0,0]]+[[.28*math.cos(a),.28*math.sin(a)] for a in np.arange(12)*math.pi/6]:
            a=full.floor(*(p+off));b=floor.floor(*(p+off));assert a is not None and b is not None
            err=max(err,abs(a-b));probes+=1
    assert err<=.002,(pack['id'],err)
    pack['report']['serializedSupportProbes']=probes;pack['report']['serializedSupportMaxError']=err
    print('serialized support',pack['id'],probes,err,flush=True)
write(OUT/'route-report.json',{'packs':packs,'state':'offline exact exported triangles; not controller acceptance'})
used={i['assetId'] for p in packs for i in p['instances']}
write(OUT/'assembly.json',{'sourceRevision':idx['sourceRevision'],'assets':[records[k] for k in sorted(used)],'packs':packs,'supportTriangles':'support-triangles.json','supportPolicy':'exact low-structural ray candidates; not all faces walkable; canonical slope and capsule validation pending','state':'offline; source ship hull attachment, dynamic hatch opening and pressure/weather sealing not certified','runtime':'none; candidate for A/B mapping; no domain or authorized transport','license':'MIT source plus project-authored physical entrance/endcap'})
print('PASS',len(packs),'actual interior layouts',sum(p['report']['floorProbes'] for p in packs),'floor probes',flush=True)
