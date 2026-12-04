"""Offline verification of the original Tremor cargo platform and its 4-point loop.
No passenger controller, network binding or canonical placement is installed.
"""
from pathlib import Path
import hashlib,json,math
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/usstremor-v1'
SP=SRC/'spatial-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def dump(p,x):p.write_text(json.dumps(x,indent=2,allow_nan=False)+'\n',encoding='utf8')
index=read(SRC/'index.json'); col=read(SRC/'collision.json'); dynamic=read(SP/'dynamic-geometry.json')
source=dynamic['cargoLift'];model=next(m for m in index['dynamicModels'] if m['model']==source['model'])
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
def asset(record):
    f=ROOT/'public'/record['uri'].lstrip('/')
    assert hashlib.sha256(f.read_bytes()).hexdigest()==record['sha256']
    return trimesh.load(f,force='scene',process=False).to_mesh()
car=asset(model['asset'])
paths={p['id']:p for p in source['sourcePath']}
order=['lift6']
while paths[order[-1]]['next']!=order[0]:order.append(paths[order[-1]]['next'])
assert len(order)==4
positions=np.array([paths[k]['sourceENH'] for k in order])
# All static meshes near the source track; dynamic doors remain in their
# translated open-candidate pose. Use source geometry, not mesh AABBs.
lo=positions.min(axis=0)+[-12,-12,-2];hi=positions.max(axis=0)+[12,12,5]
objects=[]
for c in index['staticChunks']:
    p=np.array(c['originENH']);a=p+c['boundsENH']['min'];b=p+c['boundsENH']['max']
    if np.any(b<lo) or np.any(a>hi):continue
    m=asset(c);m.apply_translation(pc(p));objects.append(m)
for d in dynamic['doors']:
    if not d['visualAsset']:continue
    r=next(m['asset'] for m in index['dynamicModels'] if m['model']==d['model'])
    p=np.array(d['openPlacementENH']);a=p+r['boundsENH']['min'];b=p+r['boundsENH']['max']
    if np.any(b<lo) or np.any(a>hi):continue
    m=asset(r);m.apply_translation(pc(p));objects.append(m)
# Restrict to triangles whose actual bounding boxes overlap the entire
# passenger/dock sweep envelope; no triangle is replaced or decimated.
station_full=trimesh.util.concatenate(objects)
low=pc([lo[0],hi[1],lo[2]]);high=pc([hi[0],lo[1],hi[2]])
tri=station_full.triangles
keep=np.all(tri.max(axis=1)>=low,axis=1)&np.all(tri.min(axis=1)<=high,axis=1)
station=trimesh.Trimesh(vertices=tri[keep].reshape(-1,3),faces=np.arange(3*keep.sum()).reshape(-1,3),process=False)
print('lift query triangles',len(station.faces),'of',len(station_full.faces),flush=True)
# Exact segment intersections using vectorized Moller-Trumbore in local
# 2m spatial bins. Finite rays only; no traversal through unrelated mesh.
from collections import defaultdict
class TriangleQuery:
    def __init__(self,mesh):
        self.tri=mesh.triangles
        self.bins=defaultdict(list)
        mins=np.floor(self.tri.min(axis=1)/2).astype(int)
        maxs=np.floor(self.tri.max(axis=1)/2).astype(int)
        for i,(a,b) in enumerate(zip(mins,maxs)):
            for x in range(a[0],b[0]+1):
                for y in range(a[1],b[1]+1):
                    for z in range(a[2],b[2]+1):self.bins[x,y,z].append(i)
        self.bins={k:np.asarray(v,int) for k,v in self.bins.items()}
    def segment(self,o,d,L):
        # Batch by origin spatial cell. Query every overlapped cell,
        # including epsilon at exact cell seams.
        e=o+d*L[:,None];a=np.floor((np.minimum(o,e)-.002)/2).astype(int);b=np.floor((np.maximum(o,e)+.002)/2).astype(int)
        groups=defaultdict(list)
        for i,(u,v) in enumerate(zip(a,b)):groups[tuple(u)+tuple(v)].append(i)
        best=np.full(len(o),np.inf)
        for key,indices in groups.items():
            candidates=[self.bins[k] for k in __import__('itertools').product(*(range(key[i],key[i+3]+1) for i in range(3))) if k in self.bins]
            if not candidates:continue
            t=self.tri[np.unique(np.concatenate(candidates))]
            p0=t[:,0];e1=t[:,1]-p0;e2=t[:,2]-p0
            for j in range(0,len(indices),64):
                ids=np.array(indices[j:j+64]);D=d[ids,None,:];P=np.cross(D,e2[None,:,:])
                det=np.sum(e1[None,:,:]*P,axis=2)
                good=abs(det)>1e-10
                inv=np.divide(1.,det,out=np.zeros_like(det),where=good)
                T=o[ids,None,:]-p0[None,:,:]
                u=np.sum(T*P,axis=2)*inv;Q=np.cross(T,e1[None,:,:])
                v=np.sum(D*Q,axis=2)*inv;dist=np.sum(e2[None,:,:]*Q,axis=2)*inv
                good&=(u>=-1e-6)&(v>=-1e-6)&(u+v<=1+1e-6)&(dist>=-.001)&(dist<=L[ids,None]+.001)
                best[ids]=np.min(np.where(good,dist,np.inf),axis=1)
        return best
station_query=TriangleQuery(station)
planes=np.asarray(col['planes'])
by_model={m['model']:m['brushes'] for m in col['models']}
R=.28;H=1.8
def brush_bound(q):
    low=np.full(3,-np.inf);high=np.full(3,np.inf)
    for n,d in zip(q[:,:3],q[:,3]):
        k=int(np.argmax(abs(n)))
        if abs(abs(n[k])-1)<1e-6 and np.linalg.norm(np.delete(n,k))<1e-6:
            if n[k]>0:high[k]=min(high[k],d)
            else:low[k]=max(low[k],-d)
    assert np.isfinite(low).all() and np.isfinite(high).all()
    return low,high
br=[]
def add_brush(b,offset):
    q=planes[b['planes']].copy();q[:,3]+=q[:,:3]@offset
    a,c=brush_bound(q)
    if np.any(c<lo) or np.any(a>hi):return
    br.append((b['brush'],q,a,c))
for b in by_model[0]:add_brush(b,np.zeros(3))
for d in dynamic['doors']:
    for b in by_model[d['model']]:add_brush(b,np.asarray(d['openOffsetENH']))
for d in index['dynamicModels']:
    if d['entityClass']=='func_button':
        for b in by_model[d['model']]:add_brush(b,np.zeros(3))
def clear(points):
    """Conservative expanded-plane cylinder test, including invisible clip."""
    p=np.asarray(points)+[0,0,H/2+.025]
    blocked=np.full(len(p),-1,int)
    for bid,q,a,b in br:
        ids=np.flatnonzero(np.all(p>=a-[R,R,H/2],axis=1)&np.all(p<=b+[R,R,H/2],axis=1))
        if not len(ids):continue
        d=q[:,3]+R*np.linalg.norm(q[:,:2],axis=1)+(H/2)*abs(q[:,2])
        hits=np.all(p[ids]@q[:,:3].T<=d+1e-5,axis=1)
        blocked[ids[hits]]=bid
    return blocked
def floor(mesh,pts):
    # Each point holds expected floor height; only accept near-floor hits.
    pts=np.asarray(pts,float);o=pc(pts+[0,0,.32]);d=np.tile([0,-1,0],(len(pts),1))
    hit,ids,_=mesh.ray.intersects_location(o,d,multiple_hits=True)
    y=np.full(len(pts),-np.inf)
    for v,i in zip(hit,ids):
        if pts[i,2]-.32<=v[1]<=pts[i,2]+.32:y[i]=max(y[i],v[1])
    return y
# Exact platform top in car-local coordinates, no fabricated passenger plane.
local=np.array([[x,n,.75] for x in np.arange(-2.5,2.51,.5) for n in np.arange(-2.5,2.51,.5)])
assert np.allclose(floor(car,local),.75,atol=.003)
# Sample each source leg at <=0.15m; preserve the loop and source speed.
samples=[]
for i,p in enumerate(positions):
    q=positions[(i+1)%len(positions)];count=math.ceil(np.linalg.norm(q-p)/.15)
    for j in range(count+1 if i==len(positions)-1 else count):
        samples.append(p+(q-p)*j/count)
poses=np.array(samples)
# Candidate rider footprints, report failing offsets rather than hide them.
slots=[];passed=[]
for e in [-2.,-1.,0.,1.,2.]:
    for n in [-2.,-1.,0.,1.,2.]:
        points=poses+[e,n,.75]
        bad=clear(points)
        # Static mesh swept rays at 3 lateral offsets and 3 heights. Also
        # reject ceiling/wall intersections during diagonal translation.
        start=points[:-1];end=points[1:];delta=end-start;L=np.linalg.norm(delta,axis=1)
        use=L>1e-8;start=start[use];delta=delta[use];L=L[use]
        o=np.concatenate([start+[de,dn,h] for de,dn in [(0,0),(-R,0),(R,0),(0,-R),(0,R)] for h in [.22,.95,1.7]])
        d=np.tile(delta/L[:,None],(15,1));lens=np.tile(L,15)
        oo=pc(o);dd=pc(d)
        hit=int(np.count_nonzero(np.isfinite(station_query.segment(oo,dd,lens))))
        rec={'offsetEN':[e,n],'brushBlockedSamples':int(np.count_nonzero(bad>=0)),'visualHits':hit,'brushIds':sorted(set(map(int,bad[bad>=0])))}
        slots.append(rec)
        if rec['brushBlockedSamples']==0 and hit==0:passed.append([e,n])
print('rider slots',len(passed),'of',len(slots),passed,flush=True)
# At source top and bottom stops, seek actual boarding lanes in four
# cardinal directions; require continuous visible support for 0.28m radius,
# no >22cm step and conservative body clearance. No lift granted by result.
docks=[];plates=[];adapted=[]
pub=ROOT/'public/models/world-v4/space/usstremor-v1/dock-plates-v1';pub.mkdir(exist_ok=True)
# Actual seam measurements above: source car slopes down outside its
# central deck, stationary bevel slopes down before the gap. Two hinged
# metal sill plates overlap both solid tops, never float over a missing
# station slab. Hinge is fixed at the outer (station) edge.
def make_plate(label,pose,axis):
    u=np.array([*axis,0.]);v=np.array([-axis[1],axis[0],0.])
    inner,outer=3.65,4.95;width=2.8 if label=='upper' else 2.1;offset=0. if label=='upper' else -.5;top=pose[2]+.75
    a=pose+u*inner+v*offset+[0,0,.75];b=pose+u*outer+v*offset+[0,0,.75]
    # Real mesh floor at both endpoints for all three widths.
    car_floor=floor(car,np.array([a-pose+k*v for k in [-width/2,0,width/2]]))
    assert np.allclose(car_floor,.75,atol=.003),car_floor
    fixed=floor(station,np.array([b+k*v for k in [-width/2,0,width/2]]))
    assert np.isfinite(fixed).all() and max(fixed)-min(fixed)<.01
    inner_z=top+.025;outer_z=float(fixed.mean())+.025
    anchor=b.copy();anchor[2]=outer_z
    corners=np.array([a-v*width/2,a+v*width/2,b+v*width/2,b-v*width/2])
    corners[:2,2]=inner_z;corners[2:,2]=outer_z
    lower=corners-[0,0,.06];local=np.concatenate([corners,lower])-anchor
    faces=np.array([[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[1,2,6],[1,6,5],[2,3,7],[2,7,6],[3,0,4],[3,4,7]])
    mesh=trimesh.Trimesh(vertices=pc(local),faces=faces,process=False)
    mesh.fix_normals()
    mesh.visual.face_colors=np.array([[152,164,174,255]]*len(faces))
    file=pub/(label+'.glb');file.write_bytes(trimesh.Scene(mesh).export(file_type='glb'))
    world_mesh=mesh.copy();world_mesh.apply_translation(pc(anchor))
    # Stowed 90 degree rotation lifts the inner edge away from car sweep.
    rec={'id':'cargo-dock-'+label,'uri':'/'+file.relative_to(ROOT/'public').as_posix(),'sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'hingeENH':anchor.tolist(),'hingeAxisEN':v[:2].tolist(),'supportVerticesENH':local[:4].tolist(),'supportTriangles':[[0,2,1],[0,3,2]],'thicknessMetres':.06,'widthMetres':width,'lateralOffsetMetres':offset,'lengthMetres':outer-inner,'innerSupportHeight':top,'outerSupportHeight':float(fixed.mean()),'deployedTopEndpoints':[inner_z,outer_z],'deploymentRule':'stationary at matching source stop only; retract and verify before departure; no support when stowed or in transit','stowedAngleDegrees':90,'authority':'not bound'}
    # Check the actual retracted mesh against the *whole* moving car
    # envelope at all 409 poses, conservatively using AABB separation.
    # This does not certify moving hinge actuation (must happen docked).
    hinge=np.array([*v[:2],0.])
    rot=trimesh.transformations.rotation_matrix(math.pi/2,pc(hinge))
    stowed=mesh.copy();stowed.apply_transform(rot);stowed.apply_translation(pc(anchor))
    aabb=stowed.bounds;car_lo,car_hi=car.bounds
    clear_envelope=[]
    for pose_i in poses:
        p=pc(pose_i)
        separated=np.maximum(aabb[0]-(car_hi+p),(car_lo+p)-aabb[1])
        clear_envelope.append(float(separated.max()))
    assert min(clear_envelope)>.1,(label,min(clear_envelope))
    rec['stowedCarEnvelopeMinSeparationMetres']=min(clear_envelope)
    plates.append(rec)
    return world_mesh,rec
for label,pose in [('upper',positions[0]),('lower',positions[2])]:
    top=pose[2]+.75;mounted=car.copy();mounted.apply_translation(pc(pose))
    geometry=trimesh.util.concatenate([station,mounted]);dock_query=TriangleQuery(geometry)
    for axis in [(-1,0),(1,0),(0,-1),(0,1)]:
        for lateral in [-2.,-1.,0.,1.,2.]:
            u=np.array([*axis,0.]);v=np.array([-axis[1],axis[0],0.])
            ts=np.linspace(6.,0.,61)
            p=pose+[0,0,.75]+ts[:,None]*u+lateral*v
            allp=np.concatenate([p+off*v for off in [-R,0,R]])
            oo=pc(allp+[0,0,.32]);dd=np.tile([0,-1.,0],(len(oo),1));dist=dock_query.segment(oo,dd,np.full(len(oo),.64))
            hh=(allp[:,2]+.32-dist).reshape(3,-1)
            if lateral==0 and (label=='upper' and axis==(0,-1) or label=='lower' and axis==(1,0)):
                print('dock seam',label,[(round(float(t),2),[round(float(h-top),4) if np.isfinite(h) else None for h in hh[:,k]]) for k,t in enumerate(ts) if 3.8<=t<=5.6],flush=True)
            valid=np.isfinite(hh).all()
            row={'stop':label,'directionEN':list(axis),'lateral':lateral,'missingSupport':int(np.count_nonzero(~np.isfinite(hh))), 'status':'blocked'}
            if valid:
                path=p.copy();path[:,2]=hh[1]
                rise=float(np.max(abs(np.diff(hh,axis=1))))
                shoulder=float(np.max(abs(hh-hh[1])))
                bad=clear(path)
                row.update({'maxRise':rise,'maxShoulderDelta':shoulder,'brushBlockedSamples':int(np.count_nonzero(bad>=0))})
                if rise<=.22 and shoulder<=.22 and not np.any(bad>=0):
                    # Validate actual visual geometry on all three body rails.
                    st=path[:-1];delta=path[1:]-st;L=np.linalg.norm(delta,axis=1)
                    o=np.concatenate([st+off*v+[0,0,h] for off in [-R,0,R] for h in [.22,.95,1.7]])
                    d=np.tile(delta/L[:,None],(9,1));lens=np.tile(L,9);oo=pc(o);dd=pc(d)
                    hits=int(np.count_nonzero(np.isfinite(dock_query.segment(oo,dd,lens))))
                    row['meshHits']=hits
                    if not hits:row.update(status='offline-dock-witness',pathENH=path.tolist())
            docks.append(row)
    print(label,'raw dock',[(r['directionEN'],r['lateral']) for r in docks if r['stop']==label and r['status']=='offline-dock-witness'],flush=True)
    axis=(0,-1) if label=='upper' else (1,0)
    plate,rec=make_plate(label,pose,axis)
    combined=trimesh.util.concatenate([geometry,plate]);query=TriangleQuery(combined)
    u=np.array([*axis,0.]);v=np.array([-axis[1],axis[0],0.])
    # Certified two-way boarding path on actual plate. Use 5cm spacing
    # and full shoulder support, not just endpoints.
    for lateral in ([-1.,0.,1.] if label=='upper' else [-1.,0.]):
        ts=np.linspace(6.,0.,121);p=pose+[0,0,.75]+ts[:,None]*u+lateral*v
        allp=np.concatenate([p+off*v for off in [-R,0,R]])
        oo=pc(allp+[0,0,.32]);dd=np.tile([0,-1.,0],(len(oo),1));dist=query.segment(oo,dd,np.full(len(oo),.64))
        hh=(allp[:,2]+.32-dist).reshape(3,-1)
        assert np.isfinite(hh).all(),(label,lateral,'support gap')
        path=p.copy();path[:,2]=hh[1]
        rise=float(np.max(abs(np.diff(hh,axis=1))));shoulder=float(np.max(abs(hh-hh[1])))
        bad=clear(path)
        print(label,'plate lane',lateral,'max rise',rise,'shoulder',shoulder,'brush hits',int(np.count_nonzero(bad>=0)),flush=True)
        assert rise<=.22 and shoulder<=.08 and not np.any(bad>=0),(label,lateral,sorted(set(bad[bad>=0])))
        st=path[:-1];delta=path[1:]-st;L=np.linalg.norm(delta,axis=1)
        o=np.concatenate([st+off*v+[0,0,h] for off in [-R,0,R] for h in [.22,.95,1.7]])
        d=np.tile(delta/L[:,None],(9,1));lens=np.tile(L,9)
        hits=int(np.count_nonzero(np.isfinite(query.segment(pc(o),pc(d),lens))))
        assert not hits,(label,lateral,hits)
        assert any(np.allclose([lateral*v[0],lateral*v[1]],slot) for slot in passed)
        adapted.append({'stop':label,'plate':rec['id'],'lateral':lateral,'pathENH':path.tolist(),'supportProbes':len(allp),'maxRise':rise,'maxShoulderDelta':shoulder,'meshClearanceRays':len(o),'meshClearanceFailures':hits,'status':'offline-plate-dock-witness'})
report={'sourceBspSha256':index['bspSha256'],'carSha256':model['asset']['sha256'],'sourceWaypoints':order,'posesENH':positions.tolist(),'platformTopLocal':.75,'platformSupportProbes':len(local),'loopDistanceMetres':float(sum(np.linalg.norm(positions[(i+1)%len(positions)]-p) for i,p in enumerate(positions))),'sweepSamples':len(poses),'sourceSpeedMetresPerSecond':source['sourceSpeedMetresPerSecond'],'riderSlots':slots,'clearRiderOffsetsEN':passed,'dockProbes':docks,'adaptedDockProbes':adapted,'plates':plates,'status':'offline only; no live passenger controller or authority'}
dump(SP/'cargo-lift-probes.json',report)
print('loop',report['loopDistanceMetres'],'m',len(poses),'samples;',sum(r['status']=='offline-dock-witness' for r in docks),'raw dock lanes;',len(adapted),'adapted lanes',flush=True)
