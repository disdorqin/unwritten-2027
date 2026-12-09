"""Actual revised berth, folded ramp, original D09 hatch. Real source
triangle routes and exact fixed-yaw vertical sweep on the selected GLB."""
from pathlib import Path
p=Path(__file__).with_name('survey-d19-expedition-berth.py')
exec(compile(p.read_text(encoding='utf8').split('rows=[test_pose')[0],str(p),'exec'))
proof=read(B/'d19-expedition-berth-survey.json');assert proof['variant']['foldSweep']['certified']
meta=read(ROOT/'assets-source/world-v4/space/d19-expedition-berth/variant.json')
a=read(ROOT/meta['sidecar']);dv,df=load(meta['uri'],meta['sha256'])
assert len(df)==264 and len(dv)==176
actual=boxes.copy()
for ed in proof['variant']['sourceComponentTransforms']:
    t=dv[df[ed['sourceFaceIndices']]];lo=t.min((0,1));hi=t.max((0,1))
    assert np.allclose(lo,ed['revisedBounds']['min'],atol=1e-6) and np.allclose(hi,ed['revisedBounds']['max'],atol=1e-6)
    actual[ed['component']]=(lo,hi)
assert not test_pose(-30,actual)['hits'];assert test_pose(0,actual)['hits']
# Exact independent source floor and guard boxes must match decoded mesh.
for q in a['floors']+a['colliders']:
    assert any(np.allclose(q['min'],lo,atol=1e-6) and np.allclose(q['max'],hi,atol=1e-6) for lo,hi in actual)
# Use the original station-to-ship approach, with a short lateral bypass
# of the folded ramp. Never claim that the folded ramp is walkable S.
port=next(x for x in read(B/'room-streaming-candidate.json')['ships'] if x['id']==role)
hatch=read(B/'d-firstpiece-entry-contract.json')['station']['expeditionHatch']
meshes=[('revised-dock',trimesh.Trimesh(vertices=dv,faces=df,process=False)),('folded-ramp',trimesh.Trimesh(vertices=ramp_at(-30),faces=rf,process=False))]
closed=None
for id,v,f in components:
    if id==port['closedHatch']:
        closed=trimesh.Trimesh(vertices=v,faces=f,process=False)
        vv,ff=load(hv['sourceLeaf']['uri'],hv['sourceLeaf']['sha256'])
        v=transform(vv,hatch['openAssemblyPoseCandidate'])-origin;f=ff
    meshes.append((id,trimesh.Trimesh(vertices=v,faces=f,process=False)))
for id,v,f in gear:meshes.append((id,trimesh.Trimesh(vertices=v,faces=f,process=False)))
# Include exact port spine and all nearby stationary original D source
# meshes whose AABB touches the surveyed foot envelope.
for id,pp in R['placements'].items():
    if not pp['package'].startswith('space/') or id=='port-dock-expedition' or id in {x[0] for x in components}:continue
    aa=R['assetDefinitions'][pp['assetId']];tt=pp['compiledTransform'];bb=aa['visual']['bounds']
    xyz=transform(np.array(list(itertools.product(*zip(bb['min'],bb['max'])))),tt)-origin
    if np.any(xyz.max(0)<[-1.5,-23,-.3]) or np.any(xyz.min(0)>[1.5,5,2]):continue
    uu=aa['visual']['lods'][0]['uri'];vv,ff=load(uu,R['resourceIndex'][uu]['sha256']);vv=transform(vv,tt)-origin
    meshes.append((id,trimesh.Trimesh(vertices=vv,faces=ff,process=False)))
route=np.array([[0,-22,0],[0,-13,0],[1.02,-11.2,0],[1.02,-9.5,0],[0,-9,0],*[np.array(x)-origin for x in port['actualRouteAssemblyENH'][3:]]])
def cast(mesh,o,di,length):return ray(mesh,o,di,length)
stats={'floorHeadPairs':0,'bidirectionalSweepRays':0,'maxStepM':0.,'maxSupportErrorM':0.}
for direction in [route,route[::-1]]:
    last=None
    for a,b in zip(direction,direction[1:]):
        v=b-a;L=np.linalg.norm(v[:2]);side=np.array([-v[1],v[0],0.])/L
        n=max(1,math.ceil(L/.04));pts=np.array([a+v*i/n for i in range(n+1)])
        o=np.concatenate([pts+side*x for x in [-.28,0,.28]])+[0,0,.21]
        z=np.full(len(o),np.inf)
        for id,m in meshes:
            if id=='folded-ramp':continue
            z=np.minimum(z,cast(m,o,np.tile([0.,0.,-1.],(len(o),1)),.42))
        assert np.isfinite(z).all(),('support',a.tolist(),b.tolist(),o[~np.isfinite(z)][:5].tolist())
        foot=o.copy();foot[:,2]-=z;hh=foot[:,2].reshape(3,-1)
        assert np.max(abs(z-.21))<=.18
        step=float(np.max(abs(np.diff(hh,axis=1))));assert step<=.18
        if last is not None:assert abs(hh[1,0]-last)<=.18
        last=hh[1,-1]
        for id,m in meshes:
            hits=cast(m,foot+[0,0,.035],np.tile([0.,0.,1.],(len(foot),1)),1.765)
            assert not np.isfinite(hits).any(),('head',id,foot[np.isfinite(hits)][:4].tolist())
        O=[];V=[];D=[]
        for i in range(n):
            for k in range(3):
                x,y=foot[k*(n+1)+i],foot[k*(n+1)+i+1];v=y-x;ll=np.linalg.norm(v)
                for ht in [.10,.25,.95,1.65]:O.append(x+[0,0,ht]);V.append(v/ll);D.append(ll)
        O,V,D=np.array(O),np.array(V),np.array(D)
        for id,m in meshes:
            hits=cast(m,O,V,D);assert not np.isfinite(hits).any(),('sweep',id,O[np.isfinite(hits)][:4].tolist())
        stats['floorHeadPairs']+=len(foot);stats['bidirectionalSweepRays']+=len(O)
        stats['maxStepM']=max(stats['maxStepM'],step);stats['maxSupportErrorM']=max(stats['maxSupportErrorM'],float(np.max(abs(z-.21))))
assert closed is not None
aa=np.array(hatch['approachAssemblyENH'])-origin;bb=np.array(hatch['insideAssemblyENH'])-origin;vv=bb-aa;L=np.linalg.norm(vv)
O=np.array([aa+[x,0,h] for x in [-.28,-.14,0,.14,.28] for h in [.35,.95,1.65]])
assert np.isfinite(cast(closed,O,np.tile(vv/L,(len(O),1)),L)).all()
# The folded ramp is a real obstacle in the original central lane.
mid=ramp_at(-30);assert mid.min(0)[2]>-.002
print('D19_BERTH_ROUTE '+json.dumps({'role':role,'actualGLBSha256':meta['sha256'],'sourceGLBSha256':meta['sourceSha256'],'routeAssemblyENH':(route+origin).tolist(),'foldedRampBypass':True,'foldedRampNotSupport':True,'closedLeafBlockedRays':len(O),'actualDeckBoxes':len(actual),'verticalSweepM':50,'continuousFixedYawSweepClear':True,'unfoldedRampRejected':True,'stationarySceneMeshes':len(meshes),'candidateOnly':True,'mountAllowed':False,**stats}))
