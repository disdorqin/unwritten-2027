"""Readback of the selected D-only house revisions at all 20 real world
placements. Same physical entrance, complete stair route and return,
all actual nearby mesh obstacles and independent leaf poses. Offline."""
from pathlib import Path
p=Path(__file__).with_name('verify-house-interiors-r4.py')
exec(compile(p.read_text(encoding='utf8').split('result=[]')[0],str(p),'exec'))
B=ROOT/'assets-source/world-v4';review=B/'review-d-r5/housing'
receipt=read(review/'receipt.json');selection=read(B/'review-d-r3/selection.json')
A={};I={};cache={}
for pkg,entries in selection['packages'].items():
    if not pkg.startswith('sky/'):continue
    for entry in entries:
        c=read(ROOT/entry['path'])
        for a in c['assets']:
            if a['assetId'] in A:assert A[a['assetId']]==a
            A[a['assetId']]=a
        for i in c['instances']:
            assert i['instanceId'] not in I;I[i['instanceId']]=i
old_ids={x['oldAssetId'] for x in receipt['masters']}
assert not any(i['assetId'] in old_ids for i in I.values()),'historical donor shell in selected sky'
from itertools import product
def mat(t):
    q=t['rotation'];m=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    m[:3,:3]@=np.diag(t['scale']);m[:3,3]=pc(t['position']);return m
def bounds(i,t=None):
    a=A[i['assetId']]['visual']['bounds'];v=pc(np.array(list(product(*zip(a['min'],a['max'])))))
    q=enh(trimesh.transform_points(v,mat(t or i['transform'])));return q.min(0),q.max(0)
def worldmesh(i,t=None):
    uri=A[i['assetId']]['visual']['lods'][0]['uri']
    if uri not in cache:cache[uri]=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
    m=cache[uri].copy();m.apply_transform(mat(t or i['transform']));return m
def rotate_en(p,a):
    p=np.asarray(p);e,n,h=p.T
    return np.column_stack([e*np.cos(a)-n*np.sin(a),e*np.sin(a)+n*np.cos(a),h])
def yaw(q):return 2*math.atan2(q[1],q[3])
main=read(B/'sky/main-island-r2/index.json');annex=read(B/'sky/residential-island-main-link-v2/index.json');func=read(B/'sky/functional-islands-v1/index.json')
homes=[]
for h in main['newHouses']:
    r=next(r['pointsENH'] for r in main['routes'] if r['id']==h['id']+'-approach')
    homes.append((h['id'],h['master'],h['id']+'-',h['yawRadians'],h['entranceENH'],r,h['support']))
for h in annex['houses']:
    e,n,z=h['entranceENH'];r=[[e,64,z],[e,n,z]]
    homes.append(('annex-'+h['id'],h['id'],'annex-',h['yaw'],h['entranceENH'],r,h['support']))
for h in func['houses']:
    master={'seed-archive':'house-25','engineering-store':'house-89'}[h['id']]
    r=[[192,280,750],h['entranceENH']] if h['id']=='seed-archive' else [[402,64,750],h['entranceENH']]
    homes.append((h['id'],master,h['id']+'-',h['yaw'],h['entranceENH'],r,h['support']))
import sys
selected=sys.argv[1:];reports=[]
for name,master,prefix,angle,origin,approach,sp in homes:
    if selected and name not in selected:continue
    rec=next(x for x in receipt['masters'] if x['master']==master);sup=read(ROOT/sp)
    body=I[prefix+master];assert body['assetId']==rec['newAssetId'] and sp==rec['newSupport']
    q0=np.array(origin);q=np.array(rec['route']['pointsENH'])
    local_entry=sup.get('r5EntryApproachLocalENH')
    if local_entry:
        path=np.vstack([approach[:-1],rotate_en(local_entry,angle)+q0,rotate_en(q,angle)+q0])
    elif master=='house-220':
        raise AssertionError('selected support must contain real exterior side approach')
    else:path=np.vstack([approach,rotate_en(q,angle)+q0])
    # Verify placement of EVERY retained component against its source,
    # including exact table shift. No double transform or missing instance.
    source=next(h for h in D['dwellings'] if h['id']==master);over=rec['overrides']
    poses={};front=[];door_names=[]
    for part in source['components']:
        i=I[prefix+part['instanceId']];t=part['transform'];o=over.get(part['instanceId'],{})
        expect=(rotate_en([o.get('position',t['position'])],angle)[0]+q0)
        assert np.allclose(i['transform']['position'],expect,atol=.00005),(name,part['instanceId'],'placement')
        assert np.allclose(i['transform']['scale'],t['scale'],atol=.00001)
        assert abs(abs(np.dot(i['transform']['rotation'],yawq(yaw(t['rotation'])+angle)))-1)<1e-6
        if part.get('stateBinding'):
            leaf=next(x for x in sup['dynamicDoors'] if x['instanceId']==part['instanceId'])
            assert i['assetId']==leaf['assetId'];closed=yaw(i['transform']['rotation'])
            op=leaf['openYaw'];poses[i['instanceId']]={**i['transform'],'rotation':yawq(angle+op)}
            ent=next(x for x in sup['portals'] if x['kind']=='Entrance')
            if leaf['level']==ent['level'] and leaf['opening']==ent['opening']:front.append(i['instanceId'])
    lo=path.min(0)-[.4,.4,.5];hi=path.max(0)+[.4,.4,2.]
    near=[]
    for i in I.values():
        a,b=bounds(i,poses.get(i['instanceId']))
        if np.any(a>hi) or np.any(b<lo):continue
        near.append(worldmesh(i,poses.get(i['instanceId'])))
    m=trimesh.util.concatenate(near);ray_cache.clear()
    proof,err=check(m,path)
    assert proof,(name,err)
    # Negative control at the actual entrance: closed original leaf must
    # block at torso height on both sides of the body center.
    assert front
    closed=trimesh.util.concatenate([worldmesh(I[id]) for id in front])
    inward=rotate_en([q[0]],angle)[0];inward[2]=0;inward/=np.linalg.norm(inward)
    side=np.array([-inward[1],inward[0],0])
    o=np.array([q0-inward*.65+side*t+[0,0,.95] for t in [-.22,.22]])
    ray_cache.clear()
    assert np.isfinite(hit(closed,pc(o),np.tile(pc(inward),(len(o),1)),1.3)).all(),(name,'closed entrance not blocking')
    r={'id':name,'master':master,'nearMeshes':len(near),'supportHeadPairs':proof[0],'sweepRays':proof[1],'routeMetres':float(np.linalg.norm(np.diff(path,axis=0),axis=1).sum()),'closedLeafControl':True,'worldPointsENH':path.tolist()}
    reports.append(r);print('PASS',name,proof,len(near),'actual meshes',flush=True)
if not selected:
    assert len(reports)==20
    out=review/'placed-route-report.json'
    out.write_text(json.dumps({'status':'20/20 actual selected placed entrance-to-upper route both directions; 20 closed door controls','results':reports,'counts':np.sum([[r['supportHeadPairs'],r['sweepRays']] for r in reports],axis=0).tolist(),'authority':'offline only; doors opened for geometry witness, no permission or controller claims'},indent=2,allow_nan=False)+'\n',encoding='utf8')
print('PASS',len(reports),'world placements',np.sum([[r['supportHeadPairs'],r['sweepRays']] for r in reports],axis=0).tolist(),flush=True)
