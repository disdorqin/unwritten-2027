"""Validate actual AB accepted foot trajectory against full source GLBs.
Reuses D19 source geometry assembly and exact mesh ray routine, not old ideal
waypoints. Five-point support matches the actual controller convention.
Finite support/head/sweep witnesses only; not continuous capsule CCD or host."""
from pathlib import Path
import json,hashlib
p=Path(__file__).with_name('verify-d19-x01-cockpit-ground.py')
exec(compile(p.read_text(encoding='utf8').split('total=heads=sweeps=0;maxStep=maxError=0.')[0],str(p),'exec'))
feetPath=B/'d19-x01-full-walk-revised-feet.json'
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
result={'site':'candidate-x01','role':role,'feetSha256':hashlib.sha256(feetPath.read_bytes()).hexdigest(),'poses':total,'fiveProbeChecks':total*5,'maxSupportResidualM':maxSupportResidual,'maxCenterGapM':maxCenterGap,'maxVerticalStepM':maxVerticalStep,'headChecks':headChecks,'sweepChecks':sweepChecks,'sourceMeshes':len(meshes),'sourceDigest':corridor['sourceDigest'],'meshHash':corridor['meshHash'],'failures':failures,'candidateOnly':True,'mountAllowed':False,'scope':'actual AB accepted feet, full selected source geometry; finite support and eight-azimuth head/sweep witnesses, no live continuous capsule CCD, no host'}
print('D19_CONTROLLER_FEET_GEOMETRY '+json.dumps(result,separators=(',',':')),flush=True)
if '--expect-known-failure' in __import__('sys').argv:
    # Reproduction of an unresolved defect is not geometry admission.
    assert [(f['leg'],f['kind']) for f in failures]==[('out','five-probe support'),('out','head'),('back','five-probe support'),('back','head')],failures
    assert all(f.get('mesh')=='port-expedition-cabin-14' for f in failures if f['kind']=='head')
    assert maxSupportResidual>.035
    print('D19_EXPECTED_HOLD: known defect reproduced; full route NOT certified',flush=True)
else:
    assert not failures,failures
