"""D04 current unique selection: new coverage of civic and functional POI
connectors, full selected academy entry/stair/return. Do not repeat the
20 already certified house routes or old alternative residential selection.
All dynamic openings explicitly posed, no deleted doors, no live authority."""
from pathlib import Path
p=Path(__file__).with_name('verify-placed-house-interiors-r5.py')
exec(compile(p.read_text(encoding='utf8').split('import sys\nselected=')[0],str(p),'exec'))
R=.28;H=1.8
# Resolve exactly one replacement chunk, never mount old and new together.
v=read(B/'sky/d04-academy-leaves/variant.json')
assert v['candidateOnly'] and not v['mountAllowed']
import hashlib
assert hashlib.sha256((ROOT/v['exclusiveWith']).read_bytes()).hexdigest()==v['sourceChunkSha256']
old=read(ROOT/v['exclusiveWith']);new=read(ROOT/v['replacement'])
assert old['chunkId']==new['chunkId'] and old['bounds']==new['bounds']
removed={a['assetId'] for a in old['assets']}-{a['assetId'] for a in new['assets']}
assert removed=={'uw.sky.academy.door-left','uw.sky.academy.door-right'}
for a in new['assets']:
    if a['assetId'] in A:assert a==A[a['assetId']]
    A[a['assetId']]=a
for i in new['instances']:
    id=i['instanceId']
    if id in I and id not in ('annex-academy-door-left','annex-academy-door-right'):assert i==I[id]
    I[id]=i
assert len(new['instances'])==len(old['instances'])+1

academy=read(B/'sky/academy-full-v1/assembly.json')
civic=read(B/'sky/civic-r3/index.json')
routes=[]
def add(id,points,opens=None):
    routes.append((id,points,opens or {}))
# Existing route evidence has separately tested house approaches and ring;
# prove missing continuous link from ring to all 8 street entries and court.
add('main-ring-to-housing-street',[[-470,-32,750],[-435,-32,750],[-399,-32,750],[-354,-32,750],[-318,-32,750],[-120,-32,750]])
for r in civic['routes']:
    if r['id']=='academy-court':continue # covered in entry-library below
    add(r['id'],r['pointsENH'])
# Use current selection, not older functional-islands + residential-v1.
for name,rr in func['walkRoutes'].items():
    for k,r in enumerate(rr):
        if name=='craft' and k==0:continue # prior r5 district proof
        if name=='ecology' and k==0:
            r=r[:6] # to seed archive public street; existing house proof continues
        if name=='craft' and k==5:continue # existing engineering-store proof
        add(name+'-poi-'+str(k),r)
# Exact current placed academy doors (open transform from source collision,
# not hidden); compose the original assembly yaw once.
poses={}
for id in ['annex-academy-door-left','annex-academy-door-right']:
    i=I[id];a=A[i['assetId']];d=read(ROOT/a['collision']['uri'])
    poses[id]={**i['transform'],'rotation':yawq(yaw(i['transform']['rotation'])+d['openYawRadians'])}
origin=np.array(academy['placementCandidateENH']);angle=academy['yawRadians']
assert np.allclose(I['annex-academy-shell']['transform']['position'],origin)
for id,path in academy['routesLocalENH'].items():
    add('academy-'+id,(rotate_en(path,angle)+origin).tolist(),poses)
# A route exactly follows the connected sequence of lower deck, two flights,
# midlanding and upper deck; joins must touch the same foot, not teleport.
a=academy['routesLocalENH']
assert np.allclose(a['stairs'][-1],a['stairs-first-flight'][0])
assert np.allclose(a['stairs-first-flight'][-1],a['stairs-mid-landing'][0])
assert np.allclose(a['stairs-mid-landing'][-1],a['stairs-second-flight'][0])
assert np.linalg.norm(np.array(a['stairs-second-flight'][-1])-a['upper-reading'][0])<=.051
# The front door negative uses ACTUAL closed mesh, not state declarations.
closed=trimesh.util.concatenate([worldmesh(I[x]) for x in poses])
q=np.array([224,96.3768,750.1])
o=pc(np.array([q+[e,-.7,h] for e in [-.28,-.14,0,.14,.28] for h in [.35,.95,1.65]]))
v=np.tile(pc([0,1,0]),(len(o),1))
ray_cache.clear();closed_hits=int(np.isfinite(hit(closed,o,v,1.4)).sum())
print('D04_CLOSED '+json.dumps({'hits':closed_hits,'samples':len(o)}),flush=True)
results=[]
import sys
which=sys.argv[1:]
for name,points,open_poses in routes:
    if which and name not in which:continue
    path=np.asarray(points,float);lo=path.min(0)-[.4,.4,.5];hi=path.max(0)+[.4,.4,2.0]
    near=[];ids=[]
    for i in I.values():
        l,h=bounds(i,open_poses.get(i['instanceId']))
        if np.any(l>hi) or np.any(h<lo):continue
        near.append(worldmesh(i,open_poses.get(i['instanceId'])));ids.append(i['instanceId'])
    m=trimesh.util.concatenate(near);ray_cache.clear()
    proof,error=check(m,path)
    record={'id':name,'pointsENH':path.tolist(),'nearMeshes':len(near),'status':'PASS' if proof else 'FAIL','supportHeadPairs':proof[0] if proof else 0,'bothDirectionSweepRays':proof[1] if proof else 0,'failure':error}
    results.append(record)
    print('D04_ROUTE '+json.dumps(record,ensure_ascii=False),flush=True)
    if error:
        # report nearest actual mesh ownership at the failing foot/body ray
        at=np.array(error[2]);print('FAIL_NEAR '+json.dumps([id for id,m0 in zip(ids,near) if np.all(pc(at)>=m0.bounds[0]-2.0) and np.all(pc(at)<=m0.bounds[1]+2.0)]),flush=True)
    del m,near
print('D04_TOTAL '+json.dumps({'tested':len(results),'passed':sum(r['status']=='PASS' for r in results),'closedAcademyRays':closed_hits,'supportHeadPairs':sum(r['supportHeadPairs'] for r in results),'bothDirectionSweepRays':sum(r['bothDirectionSweepRays'] for r in results)}),flush=True)
assert closed_hits==len(o),('academy closed aperture',closed_hits,len(o))
assert all(r['status']=='PASS' for r in results)
