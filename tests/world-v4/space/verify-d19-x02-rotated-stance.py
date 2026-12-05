"""X02 large craft only: independent 180-degree deployed candidate.
Keep the original pad, site chart and all zero-yaw candidates untouched.
Same 5 kit GLBs and exact triangles, no new source meshes or permissions."""
from pathlib import Path
p=Path(__file__).with_name('verify-d19-landing-kit.py')
exec(compile(p.read_text(encoding='utf8').split('for d in sites:\n')[0],str(p),'exec'))
d=next(d for d in sites if d['candidateDomain']=='candidate-x02')
did=d['candidateDomain'];pad=np.array(d['candidateLandingENH']);corridor=read(B/f'd19-approach-{did}.json')
sign=np.array([-1.,-1.,1.]);pivot=np.array([64.,64.,0.])
def rotate(v):return (np.asarray(v)-pivot)*sign+pivot
# Use an oriented chart with local north pointing world south; no terrain
# is moved. Transform all actual world vertices into that chart once.
scene=[];allScene=[]
for id,p in R['placements'].items():
    if p['package']!=d['package']:continue
    a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri']
    v,f=load(uri,corridor['resourceHashes'][uri]);v=rotate(transform(v,p['compiledTransform']))
    allScene.append((id,v[f]))
    if np.any(v.max(0)[:2]<[48,22]) or np.any(v.min(0)[:2]>[80,80]):continue
    scene.append((id,trimesh.Trimesh(vertices=v,faces=f,process=False),a['collision']['supportRequired']))
def ground(q):
    o=q.copy();o[:,2]=pad[2]+35;z=np.full(len(o),np.inf)
    for id,m,s in scene:
        if s:z=np.minimum(z,ray(m,o,np.tile([0.,0.,-1.],(len(o),1)),100))
    return o[:,2]-z
rows=[]
for role in ['expedition','transport-engineering']:
    offset,components,feet=ships[role];ga,gv,gf=gearAssets[role];root=pad+[0,0,offset]
    allv=np.concatenate([v for id,v,f in components]);mn=allv.min(0);mx=allv.max(0)
    radius=float(np.linalg.norm(allv,axis=1).max());margin=.15+2*radius*math.sin(math.radians(.5)/2)
    lo=pad[:2]+mn[:2]-margin;hi=pad[:2]+mx[:2]+margin
    ceiling=-math.inf;hits=[]
    for id,tri in allScene:
        hit=np.all(tri.max(1)[:,:2]>=lo,1)&np.all(tri.min(1)[:,:2]<=hi,1)
        if np.any(hit):
            h=float(tri[hit,:,2].max());ceiling=max(ceiling,h);hits.append({'id':id,'topH':h,'triangles':int(hit.sum())})
    clearance=float(root[2]+mn[2]-margin-ceiling)
    assert clearance>=.25,(role,'rotated hull too low',clearance,ceiling)
    gm=trimesh.Trimesh(vertices=gv+root,faces=gf,process=False)
    q=np.array([[64+f['EN'][0]+x,64+f['EN'][1]+y,pad[2]-.1] for f in feet for x in [-.269,0,.269] for y in [-.319,0,.319]])
    footCount=len(q);z=ray(gm,q,np.tile([0.,0.,1.],(len(q),1)),.3);g=ground(q)
    assert np.isfinite(z).all() and np.max(abs(z-.1))<.002 and np.max(abs(g-pad[2]))<.002
    near=scene+[(id,trimesh.Trimesh(vertices=v+root,faces=f,process=False),False) for id,v,f in components if not (np.any((v+root).max(0)[:2]<[48,22]) or np.any((v+root).min(0)[:2]>[80,80]))]
    start=np.array([64.,53.76,root[2]+.05]);chosen=None;rejects=[]
    for length in np.arange(6,17.01,.5):
        n=start[1]-length;q=np.array([[64+x,n,0] for x in [-.55,0,.55]]);h=ground(q)
        if not np.isfinite(h).all() or h.max()-h.min()>.10:rejects.append([float(length),'end support']);continue
        end=np.array([64.,n,h.max()+.1]);drop=start[2]-end[2]
        if drop<=0 or math.degrees(math.atan2(drop,length))>30:rejects.append([float(length),'slope']);continue
        scale=np.array([1,length,drop]);rm=trimesh.Trimesh(vertices=rv*scale+end,faces=rf,process=False)
        count=math.ceil(length/.05);center=np.array([end+(start-end)*i/count for i in range(count+1)])
        s=np.concatenate([center+[x,0,0] for x in [-.5,-.28,0,.28,.5]])
        z=ray(rm,s+[0,0,.05],np.tile([0.,0.,-1.],(len(s),1)),.1)
        assert np.isfinite(z).all() and np.max(abs(z-.05))<.002
        minGap=float(np.min(s[:,2]-ground(s))-.018*drop)
        if minGap<-.002:rejects.append([float(length),'underside']);continue
        foot=np.concatenate([center+[x,0,0] for x in [-.28,0,.28]])
        O=[];D=[];L=[]
        for a,b in zip(center,center[1:]):
            for a,b in [(a,b),(b,a)]:
                v=b-a;l=np.linalg.norm(v)
                for x in [-.28,0,.28]:
                    for ht in [.22,.95,1.7]:O.append(a+[x,0,ht]);D.append(v/l);L.append(l)
        O,D,L=np.array(O),np.array(D),np.array(L);bad=[]
        for id,m,_ in near+[('new-ramp',rm,True)]:
            if np.isfinite(ray(m,foot+[0,0,.025],np.tile([0.,0.,1.],(len(foot),1)),1.775)).any() or np.isfinite(ray(m,O,D,L)).any():bad.append(id)
        if bad:rejects.append([float(length),'clearance',bad]);continue
        # Ground continuation toward existing northbound facility road
        # (world [64,90]); same selected terrain, no new path fabricated.
        q=np.array([[64+x,end[1]-.1,0] for x in [-.28,0,.28]]);gap=end[2]-ground(q)
        if not np.isfinite(gap).all() or gap.min()<-.02 or gap.max()>.18:rejects.append([float(length),'lower step',gap.tolist()]);continue
        n0=end[1]-.1;n1=38.;assert n0>=n1
        count2=max(1,math.ceil(abs(n1-n0)/.1))
        q=np.array([[64,n0+(n1-n0)*i/count2,0] for i in range(count2+1)])
        q[:,2]=ground(q);side=np.concatenate([q+[x,0,0] for x in [-.28,0,.28]]);side[:,2]=ground(side)
        if not np.isfinite(side).all():rejects.append([float(length),'ground continuation missing']);continue
        if np.max(abs(np.diff(q[:,2])))>.18 or np.max(abs(side[:,2].reshape(3,-1)-q[:,2]))>.18:rejects.append([float(length),'ground continuation uneven']);continue
        bad=[]
        for id,m,_ in near:
            if np.isfinite(ray(m,side+[0,0,.025],np.tile([0.,0.,1.],(len(side),1)),1.775)).any():bad.append(id)
        if bad:rejects.append([float(length),'ground continuation head',bad]);continue
        GO=[];GD=[];GL=[]
        for a,b in zip(q,q[1:]):
            for a,b in [(a,b),(b,a)]:
                v=b-a;l=np.linalg.norm(v)
                for x in [-.28,0,.28]:
                    for ht in [.22,.95,1.7]:GO.append(a+[x,0,ht]);GD.append(v/l);GL.append(l)
        GO,GD,GL=np.array(GO),np.array(GD),np.array(GL)
        for id,m,_ in near+[('new-ramp',rm,True),('gear',gm,False)]:
            if np.isfinite(ray(m,GO,GD,GL)).any():bad.append(id)
        if bad:rejects.append([float(length),'ground continuation sweep',bad]);continue
        # Actual apron, not nominal height; 18mm surface overlay.
        apron=next((v,f) for id,v,f in components if id.endswith('cabin-15'))
        am=trimesh.Trimesh(vertices=apron[0]+root,faces=apron[1],process=False)
        ap=np.array([start+[x,.01,.1] for x in [-.28,0,.28]])
        az=ray(am,ap,np.tile([0.,0.,-1.],(len(ap),1)),.2)
        assert np.isfinite(az).all() and np.max(abs(az-.1))<=.020
        chosen={'role':role,'site':did,'yawRadians':math.pi,'rotationENH':[0,0,1,0],'gearAsset':ga['assetId'],'gearSha256':ga['sha256'],'gearPlacementENH':root.tolist(),'gearSupportContacts':footCount,'hullMinimumClearanceM':clearance,'hullObstacleTopH':ceiling,'hullOverlapSources':hits,'rampCertified':True,'rampAsset':rampAsset['assetId'],'rampSha256':rampAsset['sha256'],'rampTransformENH':{'position':rotate(end).tolist(),'rotation':[0,0,1,0],'scale':scale.tolist()},'slopeDegrees':math.degrees(math.atan2(drop,length)),'deckSupportRays':len(s),'headRays':len(foot),'bidirectionalSweepRays':len(O),'minimumUndersideClearanceM':minGap,'upperApronStepM':float(np.max(abs(az-.1))),'lowerStepGapM':gap.tolist(),'groundContinuationSamples':len(side),'groundContinuationBidirectionalSweepRays':len(GO),'groundContinuationWorldENH':[rotate(q[0]).tolist(),rotate(q[-1]).tolist()],'supportTrianglesWorldENH':rotate(np.array(rampAsset['supportTrianglesLocalENH'])*scale+end).tolist(),'mountAllowed':False}
        break
    rows.append(chosen or {'role':role,'site':did,'rampCertified':False,'rejects':rejects,'mountAllowed':False})
print('D19_X02 '+json.dumps({'site':did,'rows':rows,'candidateOnly':True,'mountAllowed':False,'scope':'alternate 180-degree ship/kit pose; same pad and geometry; no old anchor changes, no flight capture/authority'}))
