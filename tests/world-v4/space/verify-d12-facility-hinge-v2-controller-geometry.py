"""Independent source GLB verification of actual AB indoor foot paths.
No waiver for low geometry, no synthetic floor, no runtime admission."""
from pathlib import Path
import json,hashlib,math,sys
import numpy as np,trimesh
p=Path(__file__).with_name('verify-d12-selected-landings.py')
exec(compile(p.read_text(encoding='utf8').split("for d in act['candidateLandings']:")[0],str(p),'exec'))
for d in act['candidateLandings']:
    site=d['candidateDomain']
    if sys.argv[1:] and site not in sys.argv[1:]:continue
    tag=site[-3:];idx=read(ROOT/'assets-source/world-v4'/d['package']/'index.json')
    src=B/f'd12-{tag}-facility-hinge-v2-controller-feet.json';paths=read(src)
    receipt=read(B/f'd12-{tag}-facility-hinge-v2-controller-receipt.json')
    assert paths['site']==site and receipt['site']==site and receipt['zeroResidual']
    for path,h in receipt['sourceHashes'].items():assert sha(ROOT/path)==h,path
    pts=idx['routes'];route=np.array(next(r for r in pts if r['id']=='facility-interior')['pointsENH'])
    leaf=receipt['aperture'];variant=read(ROOT/'assets-source/world-v4/space/d12-facility-hinge-v2/variant.json')
    base=next(v['compiledTransform'] for v in R['placements'].values() if v['package']==d['package'] and v['sourceInstanceId']==leaf)
    assert base==receipt['basePose']
    def revised(offset,rotation):
        return {'position':(np.array(base['position'])+offset).tolist(),'rotation':rotation,'scale':base['scale']}
    openT=revised(variant['openOffsetENH'],variant['openRotationENH']);closedT=revised(variant['closedOffsetENH'],[0,0,0,1])
    assert openT==receipt['openPose'] and closedT==receipt['closedPose']
    allpts=np.concatenate([np.array(paths[key]) for key in ['out','back']]);lo=allpts.min(0)-[.5,.5,.6];hi=allpts.max(0)+[.5,.5,2.]
    meshes=[];closed=None;cache={}
    for id,pp in R['placements'].items():
        if pp['package']!=d['package']:continue
        a=R['assetDefinitions'][pp['assetId']];uri=a['visual']['lods'][0]['uri'];t=openT if pp['sourceInstanceId']==leaf else pp['compiledTransform']
        corners=place(np.array(list(itertools.product(*zip(a['visual']['bounds']['min'],a['visual']['bounds']['max'])))),t)
        if pp['sourceInstanceId']!=leaf and (np.any(corners.max(0)<lo) or np.any(corners.min(0)>hi)):continue
        if uri not in cache:
            f=ROOT/('public'+uri);assert sha(f)==R['resourceIndex'][uri]['sha256']
            m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh();cache[uri]=(enh(m.vertices),m.faces)
        v,f=cache[uri]
        if pp['sourceInstanceId']==leaf:closed=trimesh.Trimesh(vertices=place(v,closedT),faces=f,process=False)
        meshes.append((id,trimesh.Trimesh(vertices=place(v,t),faces=f,process=False)))
    assert closed is not None
    for a in variant['assets']:
        f=ROOT/('public'+a['uri']);assert sha(f)==a['sha256']
        m=trimesh.load(f,force='mesh',process=False)
        t=base if a['key']=='fixed-hinge' else openT
        meshes.append((a['key'],trimesh.Trimesh(vertices=place(enh(m.vertices),t),faces=m.faces,process=False)))
    assert receipt['hingeVariant']=='d12-facility-hinge-v2'
    errors=[];total=0;maxResidual=0.;maxStep=0.;headChecks=0;sweepChecks=0
    for key,expected in [('out',route),('back',route[::-1])]:
        feet=np.array(paths[key]);assert len(feet)==receipt[key]['frames']+1
        assert np.linalg.norm(feet[0,:2]-expected[0,:2])<1e-6 and np.linalg.norm(feet[-1,:2]-expected[-1,:2])<1e-6
        total+=len(feet);maxStep=max(maxStep,float(np.max(abs(np.diff(feet[:,2])))))
        q=np.concatenate([feet+[e,n,.08] for e,n in [(0,0),(-.27,0),(.27,0),(0,-.27),(0,.27)]])
        z=np.full(len(q),np.inf)
        for _,m in meshes:z=np.minimum(z,ray(m,q,np.tile([0.,0.,-1.],(len(q),1)),.5))
        err=abs((q[:,2]-z).reshape(5,-1).max(0)-feet[:,2]);assert np.isfinite(err).all()
        maxResidual=max(maxResidual,float(err.max()))
        if err.max()>.035:errors.append({'leg':key,'kind':'support','count':int((err>.035).sum()),'max':float(err.max()),'first':feet[np.flatnonzero(err>.035)[0]].tolist()})
        offsets=[[0.,0.,0.]]+[[.27*math.cos(k*math.pi/4),.27*math.sin(k*math.pi/4),0.] for k in range(8)]
        head=np.concatenate([feet+off+[0,0,.045] for off in offsets]);headChecks+=len(head)
        for id,m in meshes:
            z=ray(m,head,np.tile([0.,0.,1.],(len(head),1)),1.755)
            if np.isfinite(z).any():errors.append({'leg':key,'kind':'head','mesh':id,'count':int(np.isfinite(z).sum()),'first':head[np.isfinite(z)][0].tolist()})
        O=[];V=[];L=[]
        for a,b in zip(feet,feet[1:]):
            delta=b-a;l=np.linalg.norm(delta);assert 0<l<.15
            for off in offsets:
                for h in [.25,.95,1.65]:O.append(a+off+[0,0,h]);V.append(delta/l);L.append(l)
        O,V,L=np.array(O),np.array(V),np.array(L);sweepChecks+=len(O)
        for id,m in meshes:
            z=ray(m,O,V,L)
            if np.isfinite(z).any():errors.append({'leg':key,'kind':'sweep','mesh':id,'count':int(np.isfinite(z).sum()),'first':O[np.isfinite(z)][0].tolist()})
    a,b=route[:2];delta=b-a;delta[2]=0;length=np.linalg.norm(delta);v=delta/length;side=np.array([-v[1],v[0],0.])
    O=np.array([a+side*s+[0,0,h] for s in [-.27,0,.27] for h in [.35,.95,1.65]])
    assert np.isfinite(ray(closed,O,np.tile(v,(len(O),1)),length)).all()
    result={'site':site,'variant':'d12-facility-hinge-v2','status':'PASS_GEOMETRY' if not errors else 'HOLD','sourceMeshes':len(meshes),'sourceResources':len(cache)+len(variant['assets']),'feetSha256':sha(src),'controllerReceiptSha256':sha(B/f'd12-{tag}-facility-hinge-v2-controller-receipt.json'),'poses':total,'fiveProbeChecks':5*total,'maxSupportResidualM':maxResidual,'maxVerticalStepM':maxStep,'headChecks':headChecks,'sweepChecks':sweepChecks,'closedLeafRays':len(O),'failures':errors,'candidateOnly':True,'mountAllowed':False,'scope':'actual controller feet, full source meshes near indoor path, fixed open pose; not continuous capsule CCD or dynamic door sweep'}
    print('D12_GEOMETRY '+json.dumps(result,separators=(',',':')),flush=True)
    assert not errors,(site,errors)
