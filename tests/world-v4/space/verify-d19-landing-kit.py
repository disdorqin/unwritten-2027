"""Decode candidate GLBs and replay real pad/ship/scene support.
The closed selection remains default; no deployment or airborne gear logic.
Verify selected stance and ramp geometry, not continuous swept hull CCD."""
from pathlib import Path
import sys,importlib.util
p=Path(__file__).with_name('survey-d19-landing-ramp.py')
exec(compile(p.read_text(encoding='utf8').split('for d in sites:\n')[0],str(p),'exec'))
gpath=ROOT/'tools/asset-pipeline/import-source/sky-space-d19-landing-kit.py'
sys.path.insert(0,str(gpath.parent))
spec=importlib.util.spec_from_file_location('d19kit',gpath);kit=importlib.util.module_from_spec(spec);spec.loader.exec_module(kit)
def decoded(key):
    blob,r=kit.build(key)
    f=ROOT/'public'/r['uri'].lstrip('/')
    if f.exists():assert sha(f)==r['sha256'];blob=f.read_bytes()
    mesh=trimesh.load(trimesh.util.wrap_as_stream(blob),file_type='glb',force='scene',process=False).to_mesh()
    return r,np.asarray(mesh.vertices)[:,[0,2,1]]*[1,-1,1],np.asarray(mesh.faces)
rampAsset,rv,rf=decoded('ramp')
gearAssets={role:decoded(role) for role in roles}
for d in sites:
    did=d['candidateDomain']
    if len(sys.argv)>1 and did not in sys.argv[1:]:continue
    pad=np.array(d['candidateLandingENH']);corridor=read(B/f'd19-approach-{did}.json')
    survey=read(B/f'd19-ramp-{did}.json')
    scene=[]
    for id,p in R['placements'].items():
        if p['package']!=d['package']:continue
        a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri']
        v,f=load(uri,corridor['resourceHashes'][uri]);v=transform(v,p['compiledTransform'])
        if np.any(v.max(0)[:2]<[59,24]) or np.any(v.min(0)[:2]>[69,69]):continue
        scene.append((id,trimesh.Trimesh(vertices=v,faces=f,process=False),a['collision']['supportRequired']))
    def ground(q):
        o=q.copy();o[:,2]=pad[2]+35;z=np.full(len(o),np.inf)
        for id,m,s in scene:
            if s:z=np.minimum(z,ray(m,o,np.tile([0.,0.,-1.],(len(o),1)),100))
        return o[:,2]-z
    rows=[]
    for r in survey['rows']:
        role=r['role'];route=r['rampRouteCandidate'];ga,gv,gf=gearAssets[role];root=pad+[0,0,r['rootAbovePadM']]
        offset,components,feet=ships[role];assert offset==r['rootAbovePadM']
        gm=trimesh.Trimesh(vertices=gv+root,faces=gf,process=False)
        footQ=np.array([[64+f['EN'][0]+x,64+f['EN'][1]+y,pad[2]-.1] for f in feet for x in [-.269,0,.269] for y in [-.319,0,.319]])
        z=ray(gm,footQ,np.tile([0.,0.,1.],(len(footQ),1)),.3)
        g=ground(footQ);assert np.isfinite(z).all() and np.max(abs(z-.1))<.002,(did,role,'foot bottom',z.tolist())
        assert np.max(abs(g-pad[2]))<.002
        # Actual gear top and original hull underbody have overlapping
        # intended attachment surfaces, not a free-floating prop.
        hull=next((v,f) for id,v,f in components if id.endswith('-exterior'))
        hm=trimesh.Trimesh(vertices=hull[0]+root,faces=hull[1],process=False)
        q=np.array([[64+f['EN'][0]+x,64+f['EN'][1]+y,pad[2]+.2] for f in feet for x in np.linspace(-.18,.18,5) for y in np.linspace(-.18,.18,5)])
        dirs=np.tile([0.,0.,1.],(len(q),1));hz=ray(hm,q,dirs,10)
        # Gear mount plate top must extend above each sampled shell
        # point, but stay below cabin floor. Source contact region only.
        for i,f in enumerate(feet):
            assert np.isfinite(hz[25*i:25*i+25]).all()
            top=root[2]+f['mountMaxH']+.02
            assert np.max(q[25*i:25*i+25,2]+hz[25*i:25*i+25])<top+.002 and top<root[2]-.25
        out={'role':role,'gearAsset':ga['assetId'],'gearSha256':ga['sha256'],'gearPlacementENH':root.tolist(),'gearSupportContacts':len(footQ),'hullAttachmentSamples':len(q),'gearDatumContactM':float(np.max(abs(z-.1))),'gearGroundContactM':float(np.max(abs(g-pad[2]))),'rampCertified':False,'mountAllowed':False}
        if route:
            start=np.array(route['startENH']);end=np.array(route['endENH']);delta=start-end;length=route['lengthM'];drop=delta[2]
            assert np.allclose(delta[:2],[0,length]);scale=[1,length,drop]
            rm=trimesh.Trimesh(vertices=rv*np.array(scale)+end,faces=rf,process=False)
            count=math.ceil(length/.05)
            center=np.array([end+delta*i/count for i in range(count+1)])
            support=np.concatenate([center+[x,0,0] for x in [-.5,-.28,0,.28,.5]])
            zz=ray(rm,support+[0,0,.05],np.tile([0.,0.,-1.],(len(support),1)),.1)
            assert np.isfinite(zz).all() and np.max(abs(zz-.05))<.002,(did,role,'ramp top')
            underneath=ground(support);minimumGap=float(np.min(support[:,2]-underneath))
            assert minimumGap>=.018*drop-.002,(did,role,'ramp underside',minimumGap,.018*drop)
            feetPath=np.concatenate([center+[x,0,0] for x in [-.28,0,.28]])
            head=ray(rm,feetPath+[0,0,.025],np.tile([0.,0.,1.],(len(feetPath),1)),1.775)
            assert not np.isfinite(head).any(),(did,role,'new rail intrusion')
            O=[];V=[];L=[]
            for a,b in zip(center,center[1:]):
                for a,b in [(a,b),(b,a)]:
                    v=b-a;l=np.linalg.norm(v)
                    for x in [-.28,0,.28]:
                        for h in [.22,.95,1.7]:O.append(a+[x,0,h]);V.append(v/l);L.append(l)
            O,V,L=np.array(O),np.array(V),np.array(L)
            assert not np.isfinite(ray(rm,O,V,L)).any()
            # Repeat real scene and closed-ship checks on the finer
            # route; the hatch is not part of this exterior route.
            near=scene+[(id,trimesh.Trimesh(vertices=v+root,faces=f,process=False),False) for id,v,f in components if not (np.any((v+root).max(0)[:2]<[62,24]) or np.any((v+root).min(0)[:2]>[66,56]))]
            for id,m,_ in near:
                assert not np.isfinite(ray(m,feetPath+[0,0,.025],np.tile([0.,0.,1.],(len(feetPath),1)),1.775)).any(),(did,role,id,'head')
                assert not np.isfinite(ray(m,O,V,L)).any(),(did,role,id,'sweep')
            # Verify upper edge matches actual apron deck support and lower
            # exit can step onto the existing ground without a vertical jump.
            apron=next((v,f) for id,v,f in components if id.endswith('cabin-15'))
            am=trimesh.Trimesh(vertices=apron[0]+root,faces=apron[1],process=False)
            ap=np.array([start+[x,.01,.1] for x in [-.28,0,.28]])
            az=ray(am,ap,np.tile([0.,0.,-1.],(len(ap),1)),.2);assert np.isfinite(az).all() and np.max(abs(az-.1))<=.020,(did,role,'apron top step',az.tolist(),ap.tolist(),am.bounds.tolist())
            lower=np.array([end+[x,-.1,0] for x in [-.28,0,.28]]);g=ground(lower);gap=end[2]-g
            assert np.isfinite(g).all() and np.min(gap)>=-.02 and np.max(gap)<=.18,(did,role,'lower step',gap.tolist())
            out.update(rampCertified=True,rampAsset=rampAsset['assetId'],rampSha256=rampAsset['sha256'],rampTransformENH={'position':end.tolist(),'rotation':[0,0,0,1],'scale':scale},slopeDegrees=route['slopeDegrees'],deckSupportRays=len(support),headRays=len(feetPath),bidirectionalSweepRays=len(O),maxDeckErrorM=float(np.max(abs(zz-.05))),minimumUndersideClearanceM=minimumGap-.018*drop,upperApronRays=len(ap),upperApronStepM=float(np.max(abs(az-.1))),lowerStepGapM=gap.tolist(),supportTrianglesWorldENH=(np.array(rampAsset['supportTrianglesLocalENH'])*scale+end).tolist())
        rows.append(out)
    print('D19_KIT '+json.dumps({'site':did,'rows':rows,'candidateOnly':True,'mountAllowed':False,'scope':'actual deployed kit geometry and source geometry; no continuous hull CCD, gear deploy/retract motion, structural simulation, airlock authority or runtime boarding'}),flush=True)
