"""Actual selected exterior path to the two closed first-piece houses.
Reuse D03 old bridge proof, original tower receipt, and R5 indoor route.
No new geometry, no opening or authority. Identify whole dependency chunks
from actual mesh bounds; do not omit adjacent geometry from clearance."""
from pathlib import Path
p=Path(__file__).with_name('verify-r5-district-routes.py')
exec(compile(p.read_text(encoding='utf8').split("Dmain=read")[0],str(p),'exec'))
B0=ROOT/'assets-source/world-v4/review-d6-pre';reg=read(B0/'registry-candidate.json');piece=read(B0/'r6-first-piece-sky.json')
old=read(B0/'d03-core-link-receipt.json');housing=read(R/'housing/placed-route-report.json')
source=read(B/'main-island-r2/index.json');tr=next(r['pointsENH'] for r in source['routes'] if r['id']=='main-to-residential')
routes=[]
for h in piece['houses']:
    r=next(r for r in housing['results'] if r['id']==h['id'])
    assert r['closedLeafControl']
    a=np.array(r['worldPointsENH'][0]);b=np.array(r['worldPointsENH'][1]);d=(a-b)/np.linalg.norm(a-b)
    # Stop one metre before actual entrance, not on its solid closed leaf.
    end=b+d*1.0
    route=[[101,-5,750],*tr[:-1],a.tolist(),end.tolist()]
    routes.append({'id':h['id'],'pointsENH':route,'closedDoorStopENH':end.tolist(),'thresholdENH':b.tolist(),'interiorProof':r['id']})
chunks={i['instanceId']:c['chunkId'] for c in reg['registryPayload']['chunks'] if c['domainId']=='sky' for i in c['instances']}
actualIds=set(old['actualScene']['selectedInstances']);reports=[]
for route in routes:
    q=np.array(route['pointsENH'],float)
    for lod in [0,1]:
        support=head=sweep=0;maxError=0;chosenIds=set()
        for a,b in zip(q,q[1:]):
            d=b-a;L=np.linalg.norm(d);direction=d/L;side=np.array([-direction[1],direction[0],0]);pts=np.linspace(a,b,max(2,int(math.ceil(L/.1))+1))
            qs=np.concatenate([pts+x*side for x in [-.28,0,.28]])
            lo=qs.min(0)-[.4,.4,.4];hi=qs.max(0)+[.4,.4,2.]
            chosen=[]
            for i in I.values():
                l,h=bounds(i)
                if np.any(l>hi) or np.any(h<lo):continue
                chosen.append((i,mesh(i,lod)));chosenIds.add(i['instanceId'])
            o=pc(qs+[0,0,.2]);v=np.tile([0,-1,0],(len(o),1));z=np.full(len(o),np.inf)
            for i,m in chosen:
                if A[i['assetId']]['collision']['supportRequired']:z=np.minimum(z,rays(m,o,v,.4))
            assert np.isfinite(z).all() and np.max(abs(z-.2))<=.025,(route['id'],lod,'floor',qs[~np.isfinite(z)][:5].tolist())
            support+=len(qs);maxError=max(maxError,float(np.max(abs(z-.2))))
            foot=qs.copy();foot[:,2]=o[:,1]-z
            o=pc(foot+[0,0,.035]);v=np.tile([0,1,0],(len(o),1));O=[];V=[];LL=[]
            for x,y in zip(pts,pts[1:]):
                l=np.linalg.norm(y-x)
                for off in [-.28,0,.28]:
                    for h in [.25,.95,1.65]:
                        for p0,dir0 in [(x,direction),(y,-direction)]:
                            O.append(pc(p0+side*off+[0,0,h]));V.append(pc(dir0));LL.append(l)
            O,V,LL=np.array(O),np.array(V),np.array(LL)
            for i,m in chosen:
                h0=rays(m,o,v,1.765);assert not np.isfinite(h0).any(),(route['id'],lod,i['instanceId'],'head',foot[np.isfinite(h0)][:4].tolist())
                h0=rays(m,O,V,LL);assert not np.isfinite(h0).any(),(route['id'],lod,i['instanceId'],'sweep',enh(O[np.isfinite(h0)][:4]).tolist())
            head+=len(qs);sweep+=len(O)
        actualIds.update(chosenIds)
        reports.append({**route,'lod':lod,'supportRays':support,'headRays':head,'bidirectionalSweepRays':sweep,'maxSupportErrorM':maxError,'actualSelectedInstances':sorted(chosenIds)})
ids=sorted(set(piece['chunks'])|{chunks[i] for i in actualIds})
closure=[c for c in reg['registryPayload']['chunks'] if c['chunkId'] in ids]
assert len(closure)==len(ids) and all(c['domainId']=='sky' for c in closure)
print('D06_ENTRY_CLOSURE '+json.dumps({'candidateOnly':True,'mountAllowed':False,'originalPieceChunks':piece['chunks'],'requiredWholeChunks':ids,'additionalChunks':sorted(set(ids)-set(piece['chunks'])),'placementCount':sum(len(c['instances']) for c in closure),'routes':reports,'scope':'closed exterior route plus prior D03 and original tower receipt; all intersecting selected GLB obstacles at both LODs; whole chunk dependency proposal, omitted frontier still requires AB real guard; no isolated replacement of full city'}))
