"""Select only the eight verified D-specific corrected house bodies in
the EXISTING two selected sky packs. Shared donor files/IDs remain byte
identical for C. No added package, duplicate shell, moved entrance or
runtime registration. Apply after isolated generator+route proof."""
from sky_space_r2_common import *
from copy import deepcopy
import shutil
S=BASE/'sky/three-source-v1'
C=ROOT/'.evidence/v4-sources/r5-stair-alignment'
REVIEW=BASE/'review-d-r5'/'housing'
REVIEW.mkdir(parents=True,exist_ok=True)
D=load(S/'prototypes.json');assets={a['assetId']:a for a in D['assets']}
proof=load(C/'route-report-all.json')
assert len(proof['routes'])==8 and all(x['status']=='pass-actual-open-door-two-floor-route' and x['pointsENH'] for x in proof['routes'])
assert proof['sourcePrototypeHash']==sha(S/'prototypes.json')
oldnew={};door_new={};overrides={};records=[]
def bounds(p):
    m=trimesh.load(p,force='scene',process=False,skip_materials=True)
    lo,hi=m.bounds
    return {'min':[float(lo[0]),float(-hi[2]),float(lo[1])],'max':[float(hi[0]),float(-lo[2]),float(hi[1])]}
for h in D['dwellings']:
    id=h['id'];num=id.split('-')[1];old=h['components'][0]['assetId'];a=deepcopy(assets[old])
    src=S/id;candidate=C/id;dst=REVIEW/id;dst.mkdir(parents=True,exist_ok=True)
    ps=PUBLIC/'models/world-v4/sky/three-source-v1'/id/'d-r5-aligned'
    ps.mkdir(parents=True,exist_ok=True)
    sup=load(candidate/'support.json');change=load(candidate/'overrides.json') if (candidate/'overrides.json').exists() else {};overrides[id]=change
    # Real unchanged source geometry/plan invariants, all original
    # openings except the two stairwell doorways stay unchanged.
    before=load(src/'dwelling.json');after=load(candidate/'dwelling.json')
    for fi,(f,g) in enumerate(zip(before['floors'],after['floors'])):
        for k in ['outline','walls','rooms','stairs','height','elevation']:assert f[k]==g[k],(id,fi,k)
        changed=[k for k,(x,y) in enumerate(zip(f['openings'],g['openings'])) if x!=y]
        assert len(changed)==1 and f['openings'][changed[0]]['kind']=='Doorway'
        if id!='house-25' or fi!=0:assert f['props']==g['props']
        else:
            changed_props=[k for k,(x,y) in enumerate(zip(f['props'],g['props'])) if x!=y]
            assert changed_props==[1]
            assert {k:v for k,v in f['props'][1].items() if k!='pos'}=={k:v for k,v in g['props'][1].items() if k!='pos'}
    if id=='house-220':
        original=deepcopy(assets['uw.sky.dwelling.220.door-0']);door=load(src/'door-0.json')
        door['openDir']=-door['openDir'];door['openYaw']=change['house-220-door-0']['openYaw'];door['openAngleDegrees']=change['house-220-door-0']['openAngleDegrees']
        door['scope']='D selected house placements only; original C door remains unchanged'
        f=dst/'door-0.json';dump(f,door)
        old_d=original['assetId'];new_d=old_d+'.d-r5-outward'
        original['assetId']=new_d;original['revision']=sha(f)[:16];original['collision']['uri']=f.relative_to(ROOT).as_posix()
        original['source']['path']+='; D R5 exterior swing sidecar, same original leaf'
        door_new[old_d]=original
        for x in sup['dynamicDoors']:
            if x['instanceId']=='house-220-door-0':x['assetId']=new_d
        # Physical side approach to the limited outward leaf; preserve
        # the original entrance anchor and append this real route.
        ent=next(x for x in sup['portals'] if x['kind']=='Entrance')
        t=np.array(ent['b'][:2])-ent['a'][:2];t/=np.linalg.norm(t)
        inward=np.array([-t[1],t[0],0.])
        if np.dot(inward[:2],np.mean(np.array(sup['floors'][0]['outline'])[:,:2],0))<0:inward=-inward
        away=-np.array(door['hinge']);away[2]=0;away/=np.linalg.norm(away)
        sup['r5EntryApproachLocalENH']=[(inward*t+away*.23).tolist() for t in [-1.6,-.65,0,.42]]
        sup['r5EntryApproachPolicy']='Use side approach at exterior 65-degree leaf stop. Original entrance anchor unchanged; door authority remains unbound.'
        a['dependencies']=[new_d if x==old_d else x for x in a['dependencies']]
    sup['runtimeStatus']='D-only offline corrected aperture and furnishing/door poses; original C donor separate'
    support=dst/'support.json';dump(support,sup)
    for key in ['dwelling.json','alignment.json','plan.svg']:
        shutil.copy2(candidate/key,dst/key)
    dump(dst/'overrides.json',change)
    paths=[]
    for name in ['static.glb','lod1.glb']:
        f=ps/name;shutil.copy2(candidate/name,f);paths.append(f)
    a['assetId']=old+'.d-r5-aligned';a['visual']['lods']=[{'level':i,'uri':'/'+f.relative_to(PUBLIC).as_posix()} for i,f in enumerate(paths)]
    a['visual']['bounds']=bounds(paths[0]);a['collision']['uri']=support.relative_to(ROOT).as_posix()
    a['revision']=hashlib.sha256((''.join(sha(f) for f in paths)+sha(support)).encode()).hexdigest()[:16]
    a['source']['path']+='; D R5 two stairwell openings align to actual active flight; retain original donor'
    oldnew[old]=a
    r=next(x for x in proof['routes'] if x['id']==id)
    records.append({'master':id,'oldAssetId':old,'newAssetId':a['assetId'],'originalDonorHashes':[sha(PUBLIC/l['uri'].lstrip('/')) for l in assets[old]['visual']['lods']],'newVisualSha256':[sha(f) for f in paths],'newSupportSha256':sha(support),'newSupport':a['collision']['uri'],'oldBounds':assets[old]['visual']['bounds'],'newBounds':a['visual']['bounds'],'route':r,'overrides':change})
# Only existing selected placements (18 residences and 2 functional houses). Every body is replaced once, not
# co-resident with its historical donor. Shared original props and leaves
# retain exact assets; 220 leaf uses same GLB with new sidecar.
for name in ['main-island-r2','residential-island-main-link-v2','functional-islands-v1']:
    folder=BASE/'sky'/name;idx=load(folder/'index.json')
    homes=idx['newHouses'] if name=='main-island-r2' else idx['houses']
    instances={}
    for h in homes:
        if name=='functional-islands-v1':
            master={'seed-archive':'house-25','engineering-store':'house-89'}[h['id']]
            prefix=h['id']+'-'
            h['assetId']=oldnew['uw.sky.dwelling.'+master.split('-')[1]]['assetId']
        else:master=h.get('master',h['id']);prefix=h['id']+'-' if name=='main-island-r2' else 'annex-'
        body=prefix+master;angle=h.get('yawRadians',h.get('yaw'));pos=np.array(h['entranceENH'])
        aid=next(a for a in records if a['master']==master)
        h['support']=aid['newSupport'];h['interiorRouteStatus']='D r5 verified candidate; no runtime permission'
        instances[body]=(master,prefix,float(angle),pos)
        if master=='house-25':instances[prefix+'house-25-f0-prop1']=(master,prefix,float(angle),pos)
        if master=='house-220':instances[prefix+'house-220-door-0']=(master,prefix,float(angle),pos)
    seen=set();changed=0
    for f in idx['chunks']:
        path=folder/f;c=load(path);A={a['assetId']:a for a in c['assets']};dirty=False
        for i in c['instances']:
            id=i['instanceId']
            if id not in instances:continue
            master,prefix,angle,pos=instances[id];seen.add(id)
            old=i['assetId'];num=master.split('-')[1];expected='uw.sky.dwelling.'+num
            if id==prefix+master:
                a=oldnew[expected];assert old in [expected,a['assetId']]
                i['assetId']=a['assetId'];A[a['assetId']]=a
                # ensure the revised 220 support dependency is present
                if master=='house-220':
                    d=door_new['uw.sky.dwelling.220.door-0'];A[d['assetId']]=d
                dirty=True
            elif id==prefix+'house-220-door-0':
                d=door_new['uw.sky.dwelling.220.door-0'];i['assetId']=d['assetId'];A[d['assetId']]=d;dirty=True
            elif id==prefix+'house-25-f0-prop1':
                q=overrides[master]['house-25-f0-prop1']['position']
                i['transform']['position']=(rot(q,angle)+pos).tolist();dirty=True
            if dirty:
                # Actual revised body/prop placement bounds must be covered
                # by the owning chunk. Retain existing conservative envelope.
                a=A[i['assetId']];t=i['transform'];q=t['rotation'];s=t['scale'];b=aabb(a['visual']['bounds'],t['position'],2*math.atan2(q[1],q[3]),(s[0],s[2],s[1]))
                c['bounds']['min']=np.minimum(c['bounds']['min'],b['min']).tolist()
                c['bounds']['max']=np.maximum(c['bounds']['max'],b['max']).tolist()
        if dirty:
            required={i['assetId'] for i in c['instances']}
            while True:
                add={x for k in required for x in A[k]['dependencies']}-required
                if not add:break
                required|=add
            c['assets']=[A[k] for k in sorted(required)]
            dump(path,c);changed+=1
    assert seen==set(instances),(name,set(instances)-seen)
    # Exact shared reference counts and near/far disk bytes.
    chunks={load(folder/f)['chunkId']:load(folder/f) for f in idx['chunks']}
    idx['r5HousingRevision']={'bodyCount':len(homes),'selected':'D corrected body only; no duplicate donor shell','reference':'assets-source/world-v4/review-d-r5/housing/receipt.json'}
    if 'uniqueAssets' in idx:idx['uniqueAssets']=len({i['assetId'] for c in chunks.values() for i in c['instances']})
    dump(folder/'index.json',idx)
    if (folder/'residency.json').exists():
        r=load(folder/'residency.json')
        for cell in r['cells']:
            c=chunks[cell['chunkId']];A={a['assetId']:a for a in c['assets']};ids={i['assetId'] for i in c['instances']}
            cell['V']=sorted(ids);cell['S']=sorted({A[k]['collision']['uri'] for k in ids})
            for key,lod in [('nearUniqueBytes',0),('farUniqueBytes',-1)]:cell[key]=sum((PUBLIC/A[k]['visual']['lods'][lod]['uri'].lstrip('/')).stat().st_size for k in ids)
        dump(folder/'residency.json',r)
    print(name,len(homes),'revised body placements;',changed,'changed chunks',flush=True)
dump(REVIEW/'receipt.json',{'status':'candidate 8 verified local routes; placed validation required','sharedDonorPolicy':'original C donor assets/sidecars byte-identical; D-only selected body revision','sourcePrototypeHash':proof['sourcePrototypeHash'],'masters':records,'counts':np.sum([x['route']['counts'] for x in records],axis=0).tolist(),'source':'Town MIT pinned revision; same physical room plan and separate actual door leaf','runtime':'unbound; no permission or host changed'})
