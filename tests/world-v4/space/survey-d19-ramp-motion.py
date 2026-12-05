"""Continuous contracted-to-deployed ramp geometry from actual selected GLB.
Contract N/H about the original apron interface; E width is preserved.
This is an external compressed candidate, not a concealed hinge/stow.
SAT tests actual scene triangles against a conservative convex hull of
each moving triangle's endpoint vertices, with micron padding."""
from pathlib import Path
from scipy.spatial import ConvexHull
p=Path(__file__).with_name('verify-d19-landing-kit.py')
exec(compile(p.read_text(encoding='utf8').split('for d in sites:\n')[0],str(p),'exec'))
F=.06
EPS=1e-6
def overlaps(poly,t):
    if len(t)==0:return np.zeros(0,dtype=bool)
    # Pad the endpoint hull to avoid degenerate coplanar primitives.
    vertices=np.concatenate([poly+np.array([a,b,c])*EPS for a in [-1,1] for b in [-1,1] for c in [-1,1]])
    hull=ConvexHull(vertices);v=vertices[hull.vertices];ok=np.ones(len(t),dtype=bool)
    def constant(axis):
        nonlocal ok
        q=v@axis;proj=t@axis
        ok&=(proj.min(1)<=q.max()+1e-9)&(proj.max(1)>=q.min()-1e-9)
    for n in hull.equations[:,:3]:constant(n)
    edge=np.roll(t,-1,axis=1)-t;normal=np.cross(edge[:,0],edge[:,1])
    def varying(axis):
        nonlocal ok
        q=axis@v.T;proj=np.einsum('ijk,ik->ij',t,axis)
        ok&=(proj.min(1)<=q.max(1)+1e-9)&(proj.max(1)>=q.min(1)-1e-9)
    varying(normal)
    edges=set(tuple(sorted((int(f[i]),int(f[(i+1)%3])))) for f in hull.simplices for i in range(3))
    for a,b in edges:
        e=vertices[b]-vertices[a];ln=np.linalg.norm(e)
        if ln<1e-9:continue
        for i in range(3):varying(np.cross(edge[:,i],e/ln))
    return ok
for d in sites:
    did=d['candidateDomain']
    if len(sys.argv)>1 and did not in sys.argv[1:]:continue
    pad=np.array(d['candidateLandingENH']);corridor=read(B/f'd19-approach-{did}.json')
    proofs=read(B/f'd19-kit-{did}.json')['rows']
    if did=='candidate-x02':proofs=[r for r in proofs if r['rampCertified']]+read(B/'d19-kit-x02-rotated-receipt.json')['rows']
    rows=[]
    # Preselect actual site meshes by broad world bounds only.
    scene=[]
    for id,p in R['placements'].items():
        if p['package']!=d['package']:continue
        a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri']
        v,f=load(uri,corridor['resourceHashes'][uri]);v=transform(v,p['compiledTransform'])
        if np.any(v.max(0)[:2]<[62,23]) or np.any(v.min(0)[:2]>[66,105]):continue
        scene.append((id,v[f]))
    for r in proofs:
        role=r['role'];assert r['rampCertified'];offset,components,feet=ships[role]
        root=np.array(r['gearPlacementENH']);sign=np.array([-1,-1,1]) if r.get('yawRadians') else np.ones(3)
        t=r['rampTransformENH'];scale=np.array(t['scale']);pos=np.array(t['position'])
        # Existing ramp local point (0,1,1) is the upper apron anchor.
        pivot=pos+np.array([0,scale[1],scale[2]])*sign
        deployed=rv*scale*sign+pos
        contracted=(deployed-pivot)*[1,F,F]+pivot
        moving=np.concatenate([deployed,contracted]);lo=moving.min(0)-EPS;hi=moving.max(0)+EPS
        obstacles=[]
        for id,tr in scene+[(id,(v*sign+root)[f]) for id,v,f in components]:
            mn=tr.min(1);mx=tr.max(1);sel=np.all(mx>=lo,1)&np.all(mn<=hi,1)
            if np.any(sel):obstacles.append((id,tr[sel],mn[sel],mx[sel]))
        actualCount=sum(len(x[1]) for x in obstacles);checks=0;contacts={};bad={}
        # Both end states and every interpolated position of a triangle lie
        # in the convex hull of the six vertices. SAT uses complete axes.
        for j,face in enumerate(rf):
            poly=np.concatenate([deployed[face],contracted[face]])
            l=poly.min(0)-EPS;h=poly.max(0)+EPS
            for id,tr,mn,mx in obstacles:
                mask=np.all(mx>=l,1)&np.all(mn<=h,1);tt=tr[mask];checks+=len(tt)
                hit=overlaps(poly,tt)
                if not np.any(hit):continue
                # No implicit allowance for intersection. Report actual
                # source, ramp face, and geometric depth at the seam.
                points=tt[hit];nrel=(points[:,:,1]-pivot[1])*sign[1]
                key=id
                rec={'rampFace':j,'hitCount':len(points),'relativeNMin':float(nrel.min()),'relativeNMax':float(nrel.max()),'HMin':float(points[:,:,2].min()),'HMax':float(points[:,:,2].max())}
                # Intentional connection may touch ONLY the apron face
                # at the upper edge, and only if the swept ramp reaches
                # <=2mm past its nominal connecting plane.
                postSeat=(108<=j<120 or 216<=j<228) and np.min(np.abs(poly[:,0]-pivot[0]))>=.55 and np.max((poly[:,1]-pivot[1])*sign[1])<=.006001*scale[1]+EPS and np.min(poly[:,2])>=pivot[2]-EPS and float(points[:,:,2].max())<=pivot[2]+.020
                edgeSeat=np.max((poly[:,1]-pivot[1])*sign[1])<=.002 and nrel.min()>=-.002
                if id.endswith('cabin-15') and (edgeSeat or postSeat):
                    rec['seatType']='upper-post-18mm-deck-seat' if postSeat else 'apron-edge-contact'
                    contacts.setdefault(key,[]).append(rec)
                else:bad.setdefault(key,[]).append(rec)
        rows.append({'site':did,'role':role,'yawRadians':r.get('yawRadians',0),'fractionMin':F,'pivotENH':pivot.tolist(),'deployedTransform':t,'contractedTransform':{'position':(pivot+(pos-pivot)*[1,F,F]).tolist(),'rotation':t['rotation'],'scale':(scale*[1,F,F]).tolist()},'actualRampTriangles':len(rf),'nearObstacleTriangles':actualCount,'trianglePairChecks':checks,'apronContacts':{k:len(v) for k,v in contacts.items()},'upperPostSeatContacts':sum(x['seatType']=='upper-post-18mm-deck-seat' for v in contacts.values() for x in v),'maxPostSeatOverlapH':.020,'maxPostSeatLengthM':float(.006001*scale[1]),'unexpectedContacts':{k:{'count':len(v),'first':v[0]} for k,v in bad.items()},'certified':not bad,'candidateOnly':True,'mountAllowed':False})
    print('D19_RAMP_MOTION '+json.dumps({'site':did,'rows':rows,'candidateOnly':True,'mountAllowed':False}),flush=True)
