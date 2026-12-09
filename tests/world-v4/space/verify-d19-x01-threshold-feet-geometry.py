"""Validate actual AB accepted foot trajectory against full source GLBs.
Reuses D19 source geometry assembly and exact mesh ray routine, not old ideal
waypoints. Five-point support matches the actual controller convention.
Finite support/head/sweep witnesses only; not continuous capsule CCD or host."""
from pathlib import Path
import json,hashlib
p=Path(__file__).with_name('verify-d19-x01-cockpit-ground.py')
exec(compile(p.read_text(encoding='utf8').split('total=heads=sweeps=0;maxStep=maxError=0.')[0],str(p),'exec'))
v2=read(ROOT/'assets-source/world-v4/space/d19-threshold-v2/variant.json')
assert v2['candidateOnly'] and not v2['mountAllowed']
vp=ROOT/('public'+v2['uri']);sp=ROOT/v2['sidecar']
assert hashlib.sha256(vp.read_bytes()).hexdigest()==v2['sha256']
assert hashlib.sha256(sp.read_bytes()).hexdigest()==v2['sidecarSha256']
vm=trimesh.load(vp,force='mesh',process=False)
local=np.asarray(vm.vertices)[:,[0,2,1]]*[1,-1,1]
solid=trimesh.Trimesh(vertices=local,faces=vm.faces,process=True)
solid.merge_vertices(merge_tex=True,merge_norm=True)
assert solid.is_watertight and solid.is_winding_consistent and solid.volume>0, (solid.is_watertight,solid.volume)
def tri_key(t):return tuple(sorted(tuple(np.round(x,5)) for x in t))
top={tri_key(local[f]) for f,n in zip(vm.faces,solid.face_normals) if n[2]>.9}
side=read(sp)
expected={tri_key(np.array(x['vertices'])[f]) for x in side['surfaces'] for f in x['triangles']}
assert top==expected and len(top)==4, (top,expected)
meshes.append(('threshold-v2',trimesh.Trimesh(vertices=local+root,faces=vm.faces,process=False)))
vv,ff=load(hv['sourceLeaf']['uri'],hv['sourceLeaf']['sha256'])
clear=[]
for name in ['closedAssemblyPose','openAssemblyPoseCandidate']:
    t=source[name]
    assert abs(t['rotation'][0])+abs(t['rotation'][1])<1e-7
    leaf=transform(vv,t)-stationOrigin+root
    clear.append(float(leaf[:,2].min()-(local[:,2].max()+root[2])))
assert abs(clear[0]-clear[1])<1e-7 and min(clear)>0,clear
feetPath=B/'d19-x01-threshold-v2-feet.json'
paths=read(feetPath);assert paths['zeroResidual']
total=0;maxSupportResidual=0.;maxCenterGap=0.;maxVerticalStep=0.;headChecks=0;sweepChecks=0
failures=[]
for key in ['out','back']:
    feet=np.array(paths[key]);assert len(feet)==463
    total+=len(feet);maxVerticalStep=max(maxVerticalStep,float(np.max(abs(np.diff(feet[:,2])))))
    # Actual five probe footprints used by LocalWalkSim (radius 0.27m).
    # Test the highest nearby original-mesh support rather than requiring
    # the centre to lie on a slope, because the controller follows max probe.
    probe=np.concatenate([feet+[x,y,.08] for x,y in [(0,0),(-.27,0),(.27,0),(0,-.27),(0,.27)]])
    z=np.full(len(probe),np.inf)
    for id,m in meshes:z=np.minimum(z,ray(m,probe,np.tile([0.,0.,-1.],(len(probe),1)),.50))
    heights=probe[:,2]-z;heights=heights.reshape(5,-1)
    best=heights.max(axis=0);err=abs(best-feet[:,2]);center=feet[:,2]-heights[0]
    if not np.isfinite(err).all() or np.max(err)>.035:
        print('SUPPORT_DETAIL',key,[(feet[i].tolist(),heights[:,i].tolist()) for i in np.flatnonzero(err>.035)],flush=True)
        failures.append({'leg':key,'kind':'five-probe support','max':float(np.max(err)),'samples':np.flatnonzero(err>.035)[:20].tolist()})
    maxSupportResidual=max(maxSupportResidual,float(np.max(err)));maxCenterGap=max(maxCenterGap,float(np.max(abs(center))))
    # Same body clearance as full source geometry witness, now on actual
    # accepted poses. Eight angular footprint directions plus centre.
    offsets=[[0.,0.,0.]]+[[.27*math.cos(k*math.pi/4),.27*math.sin(k*math.pi/4),0.] for k in range(8)]
    heads=np.concatenate([feet+off+[0,0,.045] for off in offsets]);headChecks+=len(heads)
    for id,m in meshes:
        h=ray(m,heads,np.tile([0.,0.,1.],(len(heads),1)),1.755)
        if np.isfinite(h).any():
            print('HEAD_DETAIL',key,id,[(x.tolist(),float(t)) for x,t in zip(heads[np.isfinite(h)],h[np.isfinite(h)])][:12],flush=True)
            failures.append({'leg':key,'kind':'head','mesh':id,'count':int(np.isfinite(h).sum()),'first':heads[np.isfinite(h)][0].tolist()})
    O=[];V=[];L=[]
    for a,b in zip(feet,feet[1:]):
        d=b-a;l=np.linalg.norm(d)
        assert 0<l<.15
        for off in offsets:
            for h in [.25,.95,1.65]:
                O.append(a+off+[0,0,h]);V.append(d/l);L.append(l)
    O,V,L=np.array(O),np.array(V),np.array(L);sweepChecks+=len(O)
    for id,m in meshes:
        hit=ray(m,O,V,L)
        if np.isfinite(hit).any():failures.append({'leg':key,'kind':'sweep','mesh':id,'count':int(np.isfinite(hit).sum()),'first':O[np.isfinite(hit)][0].tolist()})
result={'thresholdSha256':v2['sha256'],'thresholdSidecarSha256':v2['sidecarSha256'],'watertight':True,'visualSupportTriangleMatch':True,'leafVerticalClearanceM':min(clear),'site':'candidate-x01','role':role,'feetSha256':hashlib.sha256(feetPath.read_bytes()).hexdigest(),'poses':total,'fiveProbeChecks':total*5,'maxSupportResidualM':maxSupportResidual,'maxCenterGapM':maxCenterGap,'maxVerticalStepM':maxVerticalStep,'headChecks':headChecks,'sweepChecks':sweepChecks,'sourceMeshes':len(meshes),'sourceDigest':corridor['sourceDigest'],'meshHash':corridor['meshHash'],'failures':failures,'candidateOnly':True,'mountAllowed':False,'scope':'actual AB accepted feet, full selected source geometry; finite support and eight-azimuth head/sweep witnesses, no live continuous capsule CCD, no host'}
print('D19_CONTROLLER_FEET_GEOMETRY '+json.dumps(result,separators=(',',':')),flush=True)
assert not failures,failures
