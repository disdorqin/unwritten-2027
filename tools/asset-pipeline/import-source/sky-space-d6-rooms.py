"""D6 room/portal working sets. Frozen 704 chunks stay unchanged.
Actual selected assets + exclusive far nose replacement already used by fleet.
No new mesh, source ID, support, physics, production mount or runtime.
"""
from pathlib import Path
import json,hashlib,math,collections
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4';O=B/'review-d6-pre'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def dump(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2,sort_keys=True)+'\n',encoding='utf8',newline='\n')
E=read(O/'registry-candidate.json');R=read(B/'review-d-r5/room-residency.json');D=read(B/'space/weiyang-expedition-r3/index.json');F=read(B/'space/fleet-r3/index.json')
A=E['assetDefinitions'];I=E['placements'];S=E['sidecarIndex'];Res=E['resourceIndex'];G={g['id']:g for g in R['groups']}
assert E['mountAllowed']==False and R['partitionedInstances']==321
def closure(ids):
    ids=set(ids)
    while True:
        extra={k for a in ids for k in A[a]['dependencies']}-ids
        if not extra:return ids
        ids|=extra
def visual(id,level=0,alternate=None):
    p=I[id];aid=alternate or p['assetId'];a=A[aid];l=max((l for l in a['visual']['lods'] if l['level']<=level),key=lambda l:l['level'])
    return {'placementId':id,'assetId':aid,'revision':a['revision'],'level':l['level'],'uri':l['uri'],'transform':p['compiledTransform'],'replacementOnly':alternate is not None}
def vset(ids,level=0):return [visual(id,level) for id in sorted(ids)]
def resources(vis):
    keys={(v['assetId'],v['revision'],v['level'],v['uri']) for v in vis}
    uris={k[-1] for k in keys}
    # Frozen assets in the working sets do not contain implicit deps. If
    # a future definition adds any, fail until explicit visual role is known.
    assert all(not A[k[0]]['dependencies'] for k in keys)
    textures={t for u in uris for t in Res[u].get('externalDependencies',[])}
    return {'uniqueContainers':len(keys),'glbBytes':sum(Res[u]['bytes'] for u in uris),'textureBytes':sum(Res[u]['bytes'] for u in textures),'resourceUris':sorted(uris|textures)}
def support(ids):
    a=closure(I[k]['assetId'] for k in ids);uris={S[k]['source']['uri'] for k in a}
    return {'placementIds':sorted(ids),'sourceSidecarUris':sorted(uris),'bytes':sum(Res[u]['bytes'] for u in uris),'independentOfVisualTier':True,'ready':False}
def world(p):return [256-p[1],344+p[0],p[2]]
def group(id,ids,role,prewarm=(),portals=()):
    return {'id':id,'role':role,'instances':sorted(ids),'nearVisual':vset(ids),'support':support(ids),'P':list(prewarm),'portals':list(portals),'N':'unbound','mountAllowed':False}
groups={};ports=[];ships=[];used=set()
for id,g in G.items():
    if id.startswith(('exterior-','cabin-')):continue
    groups[id]=group(id,g['instances'],g['role'],g['P'])
    used.update(g['instances'])
# Reuse actual full station coordinates and source door poses.
for s in F['ships']:
    k=s['id'];ext=G['exterior-'+k]['instances'];inside=G['cabin-'+k]['instances']
    glass='port-'+k+'-cabin-13';body='port-'+k+'-cabin-12';props='port-'+k+'-cabin-14';door='port-'+k+'-cabin-17'
    assert glass in inside and body in inside and props in inside and door in ext
    outside=sorted(ext+[glass]);corr=sorted('port-'+k+'-cabin-'+str(j) for j in [0,1,2,3,10,11]);hab=sorted(['port-'+k+'-cabin-'+str(j) for j in range(4,10)]+[props])
    cockpit=[body];assert set(outside+corr+hab+cockpit)==set(ext+inside)
    a='exterior-'+k;b='corridor-'+k;c='habitat-'+k;d='cockpit-'+k
    groups[a]=group(a,outside,'actual exterior hull, glass, docking deck, aft apron/bulkhead and pressure leaf', ['port-common'])
    groups[b]=group(b,corr,'actual open corridor and bulkheads',[c,d,a])
    groups[c]=group(c,hab,'actual habitat bays and props; no invented occluding door',[b,a,d])
    groups[d]=group(d,cockpit,'full original 491434 triangle cockpit-body (includes exterior forward shell)',[b,c,a])
    original=vset(ext+inside);near=groups[a]['nearVisual']+groups[b]['nearVisual']+groups[c]['nearVisual']+groups[d]['nearVisual']
    assert sorted(original,key=lambda x:x['placementId'])==sorted(near,key=lambda x:x['placementId'])
    nose='uw.space.fleet-r3.fleet-distant-nose'
    far=vset(outside,2)+[visual(body,2,nose)]
    assert A[nose]['collision']['supportRequired']==False and S[nose]['category']=='explicit-visual-only'
    assert not any(v['assetId'] in {I[x]['assetId'] for x in corr+hab+cockpit} for v in far)
    # Original glass used once. Far nose replaces V of cockpit only, never
    # source placement or its collision. Original body reappears exclusively.
    assert len({v['placementId'] for v in far})==len(far)
    route=next(r for r in D['routes'] if r['id']=='port-'+k)['pointsENH']
    opening=D['openLeafPoses'][door]
    ports.append({'id':'hatch-'+k,'from':'port-common','to':c,'physicalApproachLocalENH':route[2],'insideLocalENH':route[3],'approachAssemblyENH':world(route[2]),'insideAssemblyENH':world(route[3]),'leafPlacementId':door,'closedPoseLocal':I[door]['sourceTransform'],'openPoseLocalOfflineOnly':opening,'closedDefault':True,'authority':None,'enabled':False,'return':'reverse same surveyed route','prewarmPolicy':'target single ship only; never recursively follow P from all visible exteriors'})
    ships.append({'id':k,'sourceHull':s['hull'],'sourceGroups':[a,b,c,d],'actualRouteLocalENH':route,'actualRouteAssemblyENH':[world(x) for x in route],'closedHatch':door,'exteriorFar':far,'fullNear':near,'farBudget':resources(far),'nearBudget':resources(near),'supportSameAllModes':support(ext+inside),'nearVisualIdentical':True,'visibilityPolicy':{'far':'hull highest authored LOD + real glazing + existing lightweight nose proxy; mutually exclusive with full cockpit body; no complete interior','nearExternal':'prewarm full cockpit when close to forward glass; any open hatch exposes contiguous cabin so retain visible full interior','boarded':'all adjacent contiguous actual cabin groups kept ready; never cull physical S or hide visible walls','prefetch':'one selected hatch/ship, no recursive graph traversal; denied entry never grants travel'},'return':'same physical hatch and dock; original station authority unbound'})
    used.update(ext+inside)
assert used=={i for g in G.values() for i in g['instances']} and len(used)==321
# Additional actual room portals from the source: no traversable edge at either sealed cap.
service=read(B/'space/weiyang-service-r2/index.json')
for r in service['rooms']:
    id=r['id'];leaves=[i for i in r['instances'] if I[i]['assetId'] in A and A[I[i]['assetId']]['kind']=='dynamic-interactive']
    ports.append({'id':'room-'+id,'from':'deck-'+str('%+d'%r['deckH']),'to':id,'approachLocalENH':r['entryENH'],'insideLocalENH':r['insideENH'],'approachAssemblyENH':world(r['entryENH']),'insideAssemblyENH':world(r['insideENH']),'leafPlacementIds':leaves,'openPoseLocalOfflineOnly':{i:service['openLeafPoses'][i] for i in leaves if i in service['openLeafPoses']},'closedDefault':True,'authority':None,'enabled':False})
for r in D['airlockLeaves']:
    assert r['id'] in I
ports.append({'id':'port-pressure-vestibule','from':'expedition-outfit-airlock','to':'port-common','leaves':D['airlockLeaves'],'interlock':D['pressureVestibule'],'closedDefault':True,'authority':None,'enabled':False})
for r in read(B/'space/weiyang-expedition-r3/r4-joint-frames.json')['endpoints']:
    ports.append({'id':'sealed-'+r['id'],'enabled':False,'closedDefault':True,'authority':None,'endpoint':r,'traversalEdge':False})
# Validate shared dependency graph and explicit route/entry groups.
for g in groups.values():
    # old cabin links are superseded, all other source groups retained.
    assert all(x in groups for x in g['P']),g['id']
    assert all(x in I for x in g['instances'])
    g['nearBudget']=resources(g['nearVisual'])
assert len({p['id'] for p in ports})==len(ports)
# Actual largest original chunk. Compare same selected source instances,
# excluding interior V only when far and inserting equivalent proxy V.
chunk=next(c for c in E['registryPayload']['chunks'] if c['chunkId']=='weiyang-expedition-r3-1-0--6')
ids={i['instanceId'] for i in chunk['instances']}
oldFar=vset(ids,2);oldNear=vset(ids,0)
far=[];farIds=set()
allShipIds={v['placementId'] for s in ships for v in s['fullNear']}
for s in ships:
    for v in s['exteriorFar']:
        if v['placementId'] in ids:far.append(v);farIds.add(v['placementId'])
far+=vset(ids-allShipIds,2)
assert all(v['placementId'] in ids for v in far)
farBudget=resources(far);oldFarBudget=resources(oldFar);oldNearBudget=resources(oldNear)
assert oldNearBudget['glbBytes']==21953688 and oldFarBudget['glbBytes']==21254632
assert farBudget['glbBytes']<2_000_000
# Same actual source route, all original support and near geometry.
sharedInterior=set.intersection(*[{v['uri'] for v in s['fullNear'] if v['placementId'] not in {x['placementId'] for x in s['exteriorFar']} or v['assetId'].endswith('cockpit-body')} for s in ships])
allFar=resources([v for s in ships for v in s['exteriorFar']]);allNear=resources([v for s in ships for v in s['fullNear']])
result={'candidateOnly':True,'mountAllowed':False,'referenceRegistrySha256':sha(O/'registry-candidate.json'),'sourceRoomIndexSha256':sha(B/'review-d-r5/room-residency.json'),'groupCount':len(groups),'partitionedInstances':len(used),'groups':groups,'portals':ports,'ships':ships,'sharedInteriorUris':sorted(sharedInterior),'sharedInteriorGlbBytes':sum(Res[u]['bytes'] for u in sharedInterior),'chunkComparison':{'chunkId':chunk['chunkId'],'oldNear':oldNearBudget,'oldFar':oldFarBudget,'newFar':farBudget,'newFarVisual':far,'nearGeometryUnchanged':True,'supportUnchanged':support(ids),'farReductionPercent':100*(1-farBudget['glbBytes']/oldFarBudget['glbBytes'])},'allFourShipExteriorFar':allFar,'allFourShipNearDeduplicated':allNear,'rules':['candidate visual working sets only; all 2529 source placements unchanged','far proxy is replacement V of original cockpit placement, not a second canonical instance or collider','one-hop P: prewarm actual target; no transitive preload of cabins','occlusion only at actual sealed door; open corridors remain visible; use shared exterior and full cockpit near glass','S ready independently of V, no LOD change removes S or grants permission','all N bindings unbound; AB room/visibility/S-only interfaces still required']}
dump(O/'room-streaming-candidate.json',result)
print('PASS',len(groups),'groups',len(used),'instances',len(ports),'portals; old far',oldFarBudget['glbBytes'],'new far',farBudget['glbBytes'],'shared interior',result['sharedInteriorGlbBytes'],flush=True)
