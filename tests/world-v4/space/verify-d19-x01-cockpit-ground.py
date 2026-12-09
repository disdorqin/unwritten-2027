"""Actual expedition cockpit to X01 ground and reverse. Source meshes,
D09 revised hatch, D19 gear and ramp. Station deck excluded. No host."""
from pathlib import Path
p=Path(__file__).with_name('verify-d19-landing-kit.py')
exec(compile(p.read_text(encoding='utf8').split('for d in sites:\n')[0],str(p),'exec'))
d=next(d for d in sites if d['candidateDomain']=='candidate-x01')
role='expedition';r=next(r for r in read(B/'d19-kit-candidate-x01.json')['rows'] if r['role']==role)
root=np.array(r['gearPlacementENH']);assert r['rampCertified']
port=next(x for x in read(B/'room-streaming-candidate.json')['ships'] if x['id']==role)
stationOrigin=np.array(R['placements']['port-expedition-exterior']['compiledTransform']['position'])
source=read(B/'d-firstpiece-entry-contract.json')['station']['expeditionHatch']
offset,components,feet=ships[role]
ship=[];closed=None
for id,v,f in components:
    if id==port['closedHatch']:
        closed=trimesh.Trimesh(vertices=v+root,faces=f,process=False)
        vv,ff=load(hv['sourceLeaf']['uri'],hv['sourceLeaf']['sha256'])
        v=transform(vv,source['openAssemblyPoseCandidate'])-stationOrigin;f=ff
    ship.append((id,trimesh.Trimesh(vertices=v+root,faces=f,process=False)))
assert closed is not None
ga,gv,gf=gearAssets[role];gear=trimesh.Trimesh(vertices=gv+root,faces=gf,process=False)
rt=r['rampTransformENH'];rp=np.array(rt['position']);rs=np.array(rt['scale'])
ramp=trimesh.Trimesh(vertices=rv*rs+rp,faces=rf,process=False)
upper=rp+np.array([0,rs[1],rs[2]])
route=[np.array(p)-stationOrigin+root for p in port['actualRouteAssemblyENH'][2:]][::-1]
route.extend([upper,rp])
corridor=read(B/'d19-approach-candidate-x01.json')
scene=[]
for id,p in R['placements'].items():
    if p['package']!=d['package']:continue
    a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri']
    v,f=load(uri,corridor['resourceHashes'][uri]);v=transform(v,p['compiledTransform'])
    if np.any(v.max(0)[:2]<[60,44]) or np.any(v.min(0)[:2]>[68,72]):continue
    scene.append((id,trimesh.Trimesh(vertices=v,faces=f,process=False),a['collision']['supportRequired']))
def ground(q):
    o=q.copy();o[:,2]=root[2]+10;z=np.full(len(o),np.inf)
    for id,m,s in scene:
        if s:z=np.minimum(z,ray(m,o,np.tile([0.,0.,-1.],(len(o),1)),100))
    return o[:,2]-z
for dn in [.10,.50]:
    q=rp.copy();q[1]-=dn;q[2]=ground(q.reshape(1,3))[0];route.append(q)
meshes=ship+[('gear',gear),('ramp',ramp)]+[(id,m) for id,m,s in scene]
total=heads=sweeps=0;maxStep=maxError=0.
measuredPaths=[]
for direction in [route,route[::-1]]:
    prev=None;measured=[]
    for a,b in zip(direction,direction[1:]):
        v=b-a;L=np.linalg.norm(v[:2]);side=np.array([-v[1],v[0],0.])/L
        n=max(1,math.ceil(L/.05));pts=np.array([a+v*i/n for i in range(n+1)])
        o=np.concatenate([pts+side*x for x in [-.28,0,.28]])+[0,0,.21]
        z=np.full(len(o),np.inf)
        for id,m in meshes:z=np.minimum(z,ray(m,o,np.tile([0.,0.,-1.],(len(o),1)),.42))
        assert np.isfinite(z).all(),('support',a.tolist(),b.tolist(),o[~np.isfinite(z)][:5].tolist())
        foot=o.copy();foot[:,2]-=z
        measured.extend(foot[n+1:2*(n+1)].round(7).tolist())
        h=foot[:,2].reshape(3,-1);maxError=max(maxError,float(np.max(abs(z-.21))))
        assert np.max(abs(z-.21))<=.18
        steps=np.max(abs(np.diff(h,axis=1)));maxStep=max(maxStep,float(steps));assert steps<=.18
        if prev is not None:assert abs(h[1,0]-prev)<=.18
        prev=h[1,-1]
        for id,m in meshes:
            hit=ray(m,foot+[0,0,.045],np.tile([0.,0.,1.],(len(foot),1)),1.755)
            assert not np.isfinite(hit).any(),('head',id,foot[np.isfinite(hit)][:5].tolist())
        O=[];V=[];D=[]
        for i in range(n):
            for k in range(3):
                x,y=foot[k*(n+1)+i],foot[k*(n+1)+i+1];v=y-x;ll=np.linalg.norm(v)
                for ht in [.25,.95,1.65]:
                    O.append(x+[0,0,ht]);V.append(v/ll);D.append(ll)
        O,V,D=np.array(O),np.array(V),np.array(D)
        for id,m in meshes:
            hit=ray(m,O,V,D);assert not np.isfinite(hit).any(),('sweep',id,O[np.isfinite(hit)][:5].tolist())
        total+=len(foot);heads+=len(foot);sweeps+=len(O)
    measuredPaths.append(measured)
if '--foot-paths' in __import__('sys').argv:
    print('D19_FOOT_PATHS '+json.dumps(measuredPaths,separators=(',',':')))
a=np.array(source['approachAssemblyENH'])-stationOrigin+root;b=np.array(source['insideAssemblyENH'])-stationOrigin+root
v=b-a;L=np.linalg.norm(v);v/=L
O=np.array([a+[x,0,h] for x in [-.28,-.14,0,.14,.28] for h in [.35,.95,1.65]])
z=ray(closed,O,np.tile(v,(len(O),1)),L)
assert np.isfinite(z).all(),('closed leaf',z.tolist())
print('D19_X01_COCKPIT_GROUND '+json.dumps({'site':'candidate-x01','role':role,'rootENH':root.tolist(),'routeENH':[x.tolist() for x in route],'floorHeadPairs':total,'bidirectionalSweepRays':sweeps,'maxActualStepM':maxStep,'maxFootPredictionErrorM':maxError,'closedLeafBlockedRays':len(O),'sourceDigest':corridor['sourceDigest'],'meshHash':corridor['meshHash'],'gearSha256':ga['sha256'],'rampSha256':rampAsset['sha256'],'stationDeckExcluded':True,'candidateOnly':True,'mountAllowed':False,'scope':'actual fixed deployed stance geometry, original open/closed hatch, cockpit to true ground and back; no host movement, pressure, occupancy or land latch'}))
