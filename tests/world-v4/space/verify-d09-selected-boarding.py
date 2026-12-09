"""Verify actual selected port assemblies, one open hatch at a time.
Original station source frame and D07 staged gate exit join the same
port spine; all other ship hatches closed. No live permissions."""
from pathlib import Path
p=Path(__file__).with_name('verify-station-expedition-r3.py')
exec(compile(p.read_text(encoding='utf8').split('import sys\ncounts=[]')[0],str(p),'exec'))
import copy,sys
reg=read(ROOT/'assets-source/world-v4/review-d6-pre/registry-candidate.json')
rooms=read(ROOT/'assets-source/world-v4/review-d6-pre/room-streaming-candidate.json')
oldopens=copy.deepcopy(opens);opens.clear()
variant=read(B/'d09-hatch-mount/variant.json');M=variant['mountAsset']
assert hashlib.sha256((ROOT/'public'/M['uri'].lstrip('/')).read_bytes()).hexdigest()==M['sha256']
original=copy.deepcopy(I);originalLeaf=A[variant['sourceLeaf']['assetId']]
A[M['assetId']]={'assetId':M['assetId'],'visual':{'bounds':M['boundsENH'],'lods':[{'level':0,'uri':M['uri']}]},'collision':{'supportRequired':False,'uri':M['sidecar']}}
newleaf=copy.deepcopy(originalLeaf);newleaf['assetId']=variant['newLeafAssetId'];newleaf['collision']['uri']=variant['leafSidecar'];A[newleaf['assetId']]=newleaf
for key in variant['shipIds']:
    id='port-'+key+'-cabin-17';i=I[id];old=copy.deepcopy(i['transform'])
    m=mat(i,old);delta=enh(m[:3,:3]@pc(variant['shiftInOriginalClosedLeafENH']))
    assert np.allclose(delta,variant['shiftInServiceLocalENH'])
    i['assetId']=newleaf['assetId'];i['transform']['position']=(np.array(old['position'])+delta).tolist()
    oldopens[id]['position']=(np.array(oldopens[id]['position'])+delta).tolist()
    I['port-'+key+'-d09-hinge-mount']={'instanceId':'port-'+key+'-d09-hinge-mount','assetId':M['assetId'],'transform':old}
def world(p):
    e,n,h=p;return [256-n,344+e,h]
def yaw(q):
    return 2*math.atan2(q[1],q[3])
def close_rays(id,r):
    i=I[id];m=mesh(i,i['transform'])
    # Door plane in source assembly: local E advances into ship.
    e,n,h=r['pointsENH'][2];q=np.array([[e-.5,n+x,h+y] for x in [-.28,-.14,0,.14,.28] for y in [.35,.95,1.65]])
    # r point 2 is approach (x90.12); actual hinge is x92.69.
    o=pc(q);v=np.tile(pc([1,0,0]),(len(o),1))
    z=ray(m,o,v,4.0)
    assert np.isfinite(z).all(),(id,'closed rays',q[~np.isfinite(z)].tolist())
    return len(q)
reports=[];chosen=sys.argv[1:];verified=set();farBytes=0;nearBytes=0
for s in rooms['ships']:
    key=s['id']
    if chosen and key not in chosen:continue
    r=next(r for r in D['routes'] if r['id']=='port-'+key)
    assert np.allclose([world(p) for p in r['pointsENH']],s['actualRouteAssemblyENH'])
    assert world(r['pointsENH'][0])==[256,422,-6]  # exact D07 outer stage end
    assert s['closedHatch']=='port-'+key+'-cabin-17'
    for n in s['fullNear']:
        id=n['placementId'];i=original[id];asset=A[i['assetId']]
        assert n['assetId']==i['assetId']==reg['placements'][id]['assetId']
        assert n['uri']==asset['visual']['lods'][0]['uri']
        assert np.allclose(world(i['transform']['position']),n['transform']['position'])
        assert np.allclose(n['transform']['scale'],[i['transform']['scale'][0],i['transform']['scale'][2],i['transform']['scale'][1]])
        q=np.array([0,0,math.sin((yaw(i['transform']['rotation'])+math.pi/2)/2),math.cos((yaw(i['transform']['rotation'])+math.pi/2)/2)])
        assert abs(abs(np.dot(q,n['transform']['rotation']))-1)<1e-6
        f=reg['resourceIndex'][n['uri']];assert hashlib.sha256((ROOT/f['path']).read_bytes()).hexdigest()==f['sha256']
        verified.add(n['uri'])
    full={v['placementId']:v for v in s['fullNear']};far={v['placementId']:v for v in s['exteriorFar']}
    assert len(full)==21 and len(far)==len(s['exteriorFar']) and s['supportSameAllModes']['independentOfVisualTier']
    for id,n in far.items():
        assert id in full
        f=reg['resourceIndex'][n['uri']];assert hashlib.sha256((ROOT/f['path']).read_bytes()).hexdigest()==f['sha256'];verified.add(n['uri'])
        if n['replacementOnly']:assert n['uri']!=full[id]['uri'] and 'distant-nose' in n['assetId']
    # Hull, interior and berth stay one ship identity at the exact actual transform.
    assert full['port-'+key+'-exterior']['assetId']==s['sourceHull']
    assert not any(id.startswith('formation-') for id in full)
    assert set(s['supportSameAllModes']['placementIds'])==set(full)
    closed=close_rays(s['closedHatch'],r)
    opens.clear();opens[s['closedHatch']]=oldopens[s['closedHatch']]
    for other in rooms['ships']:
        if other['id']==key:continue
        assert other['closedHatch'] not in opens
    a,b=verify(r,False),verify(r,True)
    reports.append({'shipId':key,'routeMetres':sum(math.dist(a,b) for a,b in zip(r['pointsENH'],r['pointsENH'][1:])), 'floorHeadPairs':a[0]+b[0],'sweepRays':a[1]+b[1],'closedHatchRays':closed,'nearPlacementCount':len(full),'farPlacementCount':len(far),'hull':s['sourceHull'],'portJoinENH':[256,422,-6],'cockpitENH':world(r['pointsENH'][-1]),'otherHatchesClosed':True})
    nearBytes+=s['nearBudget']['glbBytes'];farBytes+=s['farBudget']['glbBytes']
assert len({r['shipId'] for r in reports})==len(reports)
print('D09_BOARD '+json.dumps({'ships':reports,'uniqueVerifiedVisualUris':len(verified),'sumPerShipNearGlbBytes':nearBytes,'sumPerShipFarGlbBytes':farBytes,'allOtherHatchesClosed':True,'mountAllowed':False,'sharedExteriorPolicy':D['windowPolicy']}),flush=True)
