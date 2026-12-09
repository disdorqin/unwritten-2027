"""Actual selected sky geometry across five packs. Verify ring and
bridge endpoints in both LODs with independent terrain support and
all selected obstacles. No old core mount/controller or flight claim."""
from pathlib import Path
p=Path(__file__).with_name('verify-civic-r3.py')
exec(compile(p.read_text(encoding='utf8').split("for r in D['routes']:")[0],str(p),'exec'))
R=ROOT/'assets-source/world-v4/review-d-r5'
sel=read(ROOT/'assets-source/world-v4/review-d-r3/selection.json');A.clear();I.clear()
for name,files in sel['packages'].items():
    if not name.startswith('sky/'):continue
    for f in files:
        c=read(ROOT/f['path'])
        for a in c['assets']:
            if a['assetId'] in A:assert A[a['assetId']]==a
            A[a['assetId']]=a
        for i in c['instances']:assert i['instanceId'] not in I;I[i['instanceId']]=i
Dmain=read(B/'main-island-r2/index.json');F=read(B/'functional-islands-v1/index.json')
routes=[r for r in Dmain['routes'] if r['id'] in ['main-ring','main-to-residential','main-to-starport']]
routes += [{'id':'residential-to-craft','pointsENH':[[192,64,750],[250,64,750],[256,64,750],[320,64,750],[328,64,750],[432,64,750]]},
 {'id':'residential-to-ecology','pointsENH':[[192,64,750],[192,122,750],[192,128,750],[192,192,750],[192,200,750],[192,204,750],[160,204,750],[160,244,750],[192,244,750]]},
 {'id':'core-bridge-to-ring','pointsENH':[[95.08,-5,750],[101,-5,750],[101,32,750]]}]
# Four final furnishings: check two access aisles and all solid base footprints.
routes += [{'id':'nursery-access','pointsENH':[[192,204,750],[218,204,750],[218,220,750]]},
 {'id':'craft-yard-access','pointsENH':[[338,64,750],[338,48,750]]}]
# Only routes in new packages, not closed house doors.
results=[]
for route in routes:
    q=np.array(route['pointsENH'],float);n0=0
    for level in [0,1]:
        totals=[0,0];maxerr=0.;dist=0.
        # Each segment is a local sweep. Broad phase uses actual bounds;
        # include all geometry whose bounds intersect its envelope.
        for a,b in zip(q,q[1:]):
            d=b-a;L=np.linalg.norm(d);direction=d/L;side=np.array([-direction[1],direction[0],0])
            pts=np.linspace(a,b,max(2,int(math.ceil(L/.5))+1))
            qs=np.concatenate([pts+x*side for x in [-.28,0,.28]])
            lo=qs.min(0)-[.4,.4,.4];hi=qs.max(0)+[.4,.4,2.]
            chosen=[]
            for i in I.values():
                l,h=bounds(i)
                if np.any(l>hi) or np.any(h<lo):continue
                chosen.append((i,mesh(i,level)))
            o=pc(qs+[0,0,.20]);v=np.tile([0,-1,0],(len(o),1));floor=np.full(len(o),np.inf)
            for i,m in chosen:
                if A[i['assetId']]['collision']['supportRequired']:floor=np.minimum(floor,rays(m,o,v,.4))
            bad=np.flatnonzero(~np.isfinite(floor)|(abs(floor-.20)>.025))
            assert not len(bad),(route['id'],level,'floor',qs[bad[:5]].tolist(),floor[bad[:5]].tolist())
            foot=qs.copy();foot[:,2]=o[:,1]-floor;maxerr=max(maxerr,float(np.max(abs(floor-.2))))
            o=pc(foot+[0,0,.035]);v=np.tile([0,1,0],(len(o),1))
            O=[];V=[];Rr=[]
            for a0,b0 in zip(pts,pts[1:]):
                length=np.linalg.norm(b0-a0)
                for off in [-.28,0,.28]:
                    for h in [.25,.95,1.65]:
                        for x,u in [(a0,direction),(b0,-direction)]:O.append(pc(x+side*off+[0,0,h]));V.append(pc(u));Rr.append(length)
            O,V,Rr=np.array(O),np.array(V),np.array(Rr)
            for i,m in chosen:
                h0=rays(m,o,v,1.665);bad=np.flatnonzero(np.isfinite(h0))
                assert not len(bad),(route['id'],level,i['instanceId'],'head',foot[bad[:4]].tolist())
                h0=rays(m,O,V,Rr);bad=np.flatnonzero(np.isfinite(h0))
                assert not len(bad),(route['id'],level,i['instanceId'],'sweep',enh(O[bad[:4]]).tolist())
            totals[0]+=len(qs);totals[1]+=len(O);dist+=L
        r={'id':route['id'],'lod':level,'lengthMetres':dist,'supportHeadPairs':totals[0],'bothDirectionSweepRays':totals[1],'maxSupportErrorMetres':maxerr}
        results.append(r);print('PASS',r,flush=True)
# Each new arch's two pillar bases stand on existing terrain/bridge support.
for r in D['r5CloseDistrict']['bridgeGateways']:
    i=I[r['id']];t=i['transform'];a=r['yawRadians'];p0=np.array(r['positionENH'])
    q=np.array([p0+[e*math.cos(a),e*math.sin(a),.15] for e in [-3.65,3.65]])
    z=np.full(2,np.inf)
    for x in I.values():
        if not A[x['assetId']]['collision']['supportRequired']:continue
        l,h=bounds(x)
        if np.any(l>q.max(0)+[.2,.2,.1]) or np.any(h<q.min(0)-[.2,.2,.3]):continue
        z=np.minimum(z,rays(mesh(x,0),pc(q),np.tile([0,-1,0],(2,1)),.3))
    assert np.allclose(z,.15,atol=.02),(r['id'],z)
bases=0
for r in D['r5FunctionalDetail']['placements']:
    i=I[r['id']];p0=np.array(r['positionENH']);q=np.array([p0+[e,n,.15] for e in [-3.8,3.8] for n in [-3.5,3.5]])
    z=np.full(len(q),np.inf)
    for x in I.values():
        if not A[x['assetId']]['collision']['supportRequired']:continue
        l,h=bounds(x)
        if np.any(l>q.max(0)+[.2,.2,.1]) or np.any(h<q.min(0)-[.2,.2,.3]):continue
        z=np.minimum(z,rays(mesh(x,0),pc(q),np.tile([0,-1,0],(len(q),1)),.3))
    assert np.allclose(z,.15,atol=.02),(r['id'],z)
    bases+=len(q)
(R/'district-route-receipt.json').write_text(json.dumps({'routes':results,'archBaseProbes':10,'functionalBaseProbes':bases,'status':'actual selected near/far geometry, offline, no live controller'},indent=2)+'\n',encoding='utf8')
print('PASS eight district routes in both LODs; 10 arch + 16 furnishing base probes',flush=True)
