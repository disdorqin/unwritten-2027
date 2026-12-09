"""Actual closed ship + externally compressed gear/ramp, continuous
conservative transit corridor in the immutable selected site chart.
No dock/station hull clearance or actual contact/latch authorization."""
from pathlib import Path
import itertools
p=Path(__file__).with_name('verify-d19-landing-kit.py')
exec(compile(p.read_text(encoding='utf8').split('for d in sites:\n')[0],str(p),'exec'))
gears=read(B/'d19-gear-motion-survey.json')['rows'];ramps=read(B/'d19-ramp-motion-survey.json')['rows']
rows=[]
for d in sites:
    did=d['candidateDomain'];corridor=read(B/f'd19-approach-{did}.json')
    scene=[]
    for id,p in R['placements'].items():
        if p['package']!=d['package']:continue
        a=R['assetDefinitions'][p['assetId']];u=a['visual']['lods'][0]['uri']
        v,f=load(u,corridor['resourceHashes'][u]);v=transform(v,p['compiledTransform']);t=v[f]
        scene.append((id,t.min(1),t.max(1)))
    for r in [r for r in ramps if r['site']==did]:
        role=r['role'];offset,components,feet=ships[role];g=next(x for x in gears if x['role']==role)
        assert r['certified'] and g['certified'];sgn=np.array([-1,-1,1]) if r['yawRadians'] else np.ones(3)
        proof=(read(B/'d19-kit-x02-rotated-receipt.json') if r['yawRadians'] else read(B/f'd19-kit-{did}.json'))
        proof=next(x for x in proof['rows'] if x['role']==role)
        root=np.array(proof['gearPlacementENH'])
        actual=[v for id,v,f in components]
        actual.extend(np.array(list(itertools.product(*zip(b['min'],b['max'])))) for l in g['legs'] for b in l['stowed'])
        t=r['contractedTransform'];actual.append((rv*np.array(t['scale'])*sgn+np.array(t['position'])-root)*sgn)
        v=np.concatenate(actual);rad=float(np.linalg.norm(v,axis=1).max());mn=v.min(0);mx=v.max(0)
        margin=.15+2*rad*math.sin(math.radians(.5)/2)
        lo=np.minimum(mn*sgn,mx*sgn)+root-margin;hi=np.maximum(mn*sgn,mx*sgn)+root+margin
        top=-math.inf;overlaps=[]
        for id,a,b in scene:
            sel=np.all(b[:,:2]>=lo[:2],1)&np.all(a[:,:2]<=hi[:2],1)
            if sel.any():top=max(top,float(b[sel,2].max()));overlaps.append(id)
        clearance=root[2]+mn[2]-margin-top
        assert clearance>=.25,(did,role,clearance)
        # High altitude: enclosing sphere with a further 1m margin.
        # Whole ship lies inside previous actual full-scene-clear box.
        radMargin=rad+1
        highLo=np.array(corridor['wide']['min'])+radMargin
        highHi=np.array(corridor['wide']['max'])-radMargin
        assert np.all(highHi>highLo) and highLo[2]<root[2]+200<highHi[2]
        # Low column uses exact yaw and measured expanded footprint.
        # All ship points stay in previous chart angular coverage even
        # while above the actual surface. Upper/lower overlap high box.
        lowLo=root+[-.15,-.15,0];lowHi=root+[.15,.15,250]
        assert np.all(lo[:2]>=corridor['wide']['min'][:2]) and np.all(hi[:2]<=corridor['wide']['max'][:2])
        assert lowHi[2]>highLo[2] and np.all(lowLo[:2]>=highLo[:2]) and np.all(lowHi[:2]<=highHi[:2])
        rows.append({'site':did,'role':role,'yawRadians':r['yawRadians'],'sourceDigest':corridor['sourceDigest'],'meshHash':corridor['meshHash'],'rootENH':root.tolist(),'boundsLocalENH':[mn.tolist(),mx.tolist()],'boundingRadiusM':rad,'closedHullComponents':len(components),'compressedGearComponents':16,'compressedRampSha256':rampAsset['sha256'],'maxObstacleTopH':top,'lowColumnClearanceM':clearance,'footprintEN':[lo[:2].tolist(),hi[:2].tolist()],'overlapSources':overlaps,'highBox':{'min':highLo.tolist(),'max':highHi.tolist()},'lowBox':{'min':lowLo.tolist(),'max':lowHi.tolist()},'attitudeToleranceDegrees':.5,'candidateOnly':True,'mountAllowed':False})
assert len(rows)==24
print('D19_STOWED_CORRIDORS '+json.dumps({'rows':rows,'candidateOnly':True,'mountAllowed':False,'scope':'real closed ship with compressed gear/ramp, high sphere and low fixed-yaw corridor; no dock clearance, host or contact'}))
