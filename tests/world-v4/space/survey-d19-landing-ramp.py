"""Geometric feasibility of independent landing stance + aft ramp.
No existing asset, old position, or authority changed. Measure actual
closed selected ship geometry; ramp starts beyond aft apron, no teleport."""
from pathlib import Path
import json,hashlib,sys,math
import numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
R=read(B/'registry-candidate.json');A=read(B/'activities-candidate.json')
station=read(B/'d10-stable-station-base.json');changes={v['id']:v for v in station['changes']}
hv=read(ROOT/'assets-source/world-v4/space/d09-hatch-mount/variant.json')
cache={}
def load(uri,expected):
    f=ROOT/'public'/uri.lstrip('/')
    if uri not in cache:
        assert sha(f)==expected
        m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh()
        cache[uri]=(np.asarray(m.vertices)[:,[0,2,1]]*[1,-1,1],np.asarray(m.faces))
    return cache[uri]
def transform(v,t):
    q=t['rotation'];r=trimesh.transformations.quaternion_matrix([q[3],*q[:3]])[:3,:3]
    return (v*np.array(t['scale']))@r.T+np.array(t['position'])
def ray(m,o,d,L):
    L=np.broadcast_to(L,(len(o),));end=o+d*L[:,None];lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1));out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];v=np.dot(p-o[k],d[k])
            if -.001<=v<=L[k]+.001:out[k]=min(out[k],max(0,v))
    return out
roles=['interceptor','escort','expedition','transport-engineering'];sites=A['candidateLandings']
ships={}
for role in roles:
    packet=read(B/f'd10-stable-station-{role}.json')
    origin=np.array(R['placements']['port-'+role+'-exterior']['compiledTransform']['position'])
    offset=math.ceil(max(next(r for r in read(B/f"d19-hull-{d['candidateDomain']}.json")['rows'] if r['role']==role)['hoverAbovePadM'] for d in sites)*4)/4
    components=[]
    for id in packet['near']['placementIds']:
        if id=='port-dock-'+role:continue
        p=R['placements'].get(id)
        if id.endswith('d09-hinge-mount'):uri=hv['mountAsset']['uri'];t=changes[id]['transform']
        elif id.endswith('cabin-17'):uri=hv['sourceLeaf']['uri'];t=changes[id]['transform']
        else:
            a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri'];t=p['compiledTransform']
        h=packet['near']['resourceHashes']['public'+uri];v,f=load(uri,h)
        components.append((id,transform(v,t)-origin,f))
    hull=next((v,f) for id,v,f in components if id.endswith('-exterior'))
    m=trimesh.Trimesh(vertices=hull[0],faces=hull[1],process=False)
    feet=[]
    for e,n in [(-2,-3.5),(2,-3.5),(-1.5,2.5),(1.5,2.5)]:
        q=np.array([[e+de,n+dn,-10] for de in np.linspace(-.18,.18,5) for dn in np.linspace(-.18,.18,5)])
        z=ray(m,q,np.tile([0.,0.,1.],(len(q),1)),10);assert np.isfinite(z).all()
        h=z-10;feet.append({'EN':[e,n],'mountMinH':float(h.min()),'mountMaxH':float(h.max()),'contactRays':25,'footBottomLocalH':-offset})
    # Actual apron top at 0.05; start outside its last edge.
    ships[role]=(offset,components,feet)
for d in sites:
    did=d['candidateDomain']
    if len(sys.argv)>1 and did not in sys.argv[1:]:continue
    pad=np.array(d['candidateLandingENH']);corridor=read(B/f'd19-approach-{did}.json')
    scene=[]
    for id,p in R['placements'].items():
        if p['package']!=d['package']:continue
        a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri']
        v,f=load(uri,corridor['resourceHashes'][uri]);v=transform(v,p['compiledTransform'])
        if np.any(v.max(0)[:2]<[62,24]) or np.any(v.min(0)[:2]>[66,56]):continue
        scene.append((id,trimesh.Trimesh(vertices=v,faces=f,process=False),a['collision']['supportRequired']))
    def surface(o):
        q=np.array(o);dirs=np.tile([0.,0.,-1.],(len(q),1));z=np.full(len(q),np.inf)
        for id,m,s in scene:
            if s:z=np.minimum(z,ray(m,q,dirs,100))
        return q[:,2]-z
    rows=[]
    for role,(offset,components,feet) in ships.items():
        origin=pad+[0,0,offset]
        ship=[]
        for id,v,f in components:
            v=v+origin
            if np.any(v.max(0)[:2]<[62,24]) or np.any(v.min(0)[:2]>[66,56]):continue
            ship.append((id,trimesh.Trimesh(vertices=v,faces=f,process=False)))
        # Verify actual pad at all four foot footprints, not just a point.
        # D18 pad top was verified centrally; here extend to all gear feet.
        padp=next(p for p in R['placements'].values() if p['package']==d['package'] and p['sourceInstanceId']=='landing-pad')
        aa=R['assetDefinitions'][padp['assetId']];u=aa['visual']['lods'][0]['uri'];v,f=load(u,corridor['resourceHashes'][u]);m=trimesh.Trimesh(vertices=transform(v,padp['compiledTransform']),faces=f,process=False)
        footQ=np.array([[64+f['EN'][0]+x,64+f['EN'][1]+y,pad[2]+.3] for f in feet for x in [-.27,0,.27] for y in [-.32,0,.32]])
        footZ=ray(m,footQ,np.tile([0.,0.,-1.],(len(footQ),1)),.6)
        assert np.isfinite(footZ).all() and np.max(abs(footZ-.3))<.002
        top=np.array([64.,64-10.24,origin[2]+.05])
        # Search fixed straight ramp geometry, avoid invented teleport.
        options=[];firstFail=None;endpointRejects=[]
        for length in np.arange(6,25.01,.5):
            n=top[1]-length
            q=np.array([[64+x,n,pad[2]+35] for x in [-.55,0,.55]])
            h=surface(q)
            if not np.isfinite(h).all() or h.max()-h.min()>.10:
                endpointRejects.append({'lengthM':float(length),'reason':'missing or uneven endpoint','height':[float(z) if np.isfinite(z) else None for z in h]});continue
            end=np.array([64.,n,h.max()+.10]);drop=top[2]-end[2]
            if not 0<drop or math.degrees(math.atan2(drop,length))>30:
                endpointRejects.append({'lengthM':float(length),'reason':'slope or reversed rise','dropM':float(drop)});continue
            steps=math.ceil(length/.10);p=np.array([top+(end-top)*k/steps for k in range(steps+1)])
            # Candidate ramp foot path samples and shoulder clearance.
            side=np.concatenate([p+[x,0,0] for x in [-.28,0,.28]])
            o=side+[0,0,.025];dd=np.tile([0.,0.,1.],(len(o),1));blocked=[]
            for id,m in ship+[(id,m) for id,m,s in scene]:
                z=ray(m,o,dd,1.775)
                if np.isfinite(z).any():blocked.append((id,int(np.isfinite(z).sum())))
            # Ensure ramp is above actual terrain/scene support along its length.
            below=surface(side+[0,0,35]);penetration=float(np.max(below-side[:,2]))
            if blocked or penetration>.025:
                if firstFail is None:firstFail={'lengthM':float(length),'blocked':blocked,'maxSupportAboveRampM':penetration}
                continue
            O=[];V=[];L=[]
            for a,b in zip(p,p[1:]):
                v=b-a;l=np.linalg.norm(v)
                for x in [-.28,0,.28]:
                    for height in [.22,.95,1.7]:O.append(a+[x,0,height]);V.append(v/l);L.append(l)
            O,V,L=np.array(O),np.array(V),np.array(L)
            for id,m in ship+[(id,m) for id,m,s in scene]:
                z=ray(m,O,V,L)
                if np.isfinite(z).any():blocked.append((id,int(np.isfinite(z).sum())))
            if blocked:
                if firstFail is None:firstFail={'lengthM':float(length),'blocked':blocked,'maxSupportAboveRampM':penetration}
                continue
            options.append({'startENH':top.tolist(),'endENH':end.tolist(),'lengthM':float(length),'slopeDegrees':math.degrees(math.atan2(drop,length)),'headRays':len(side),'sweepRays':len(O),'maxSupportAboveRampM':penetration,'groundEndH':h.tolist(),'widthM':1.1})
            break
        rows.append({'role':role,'rootAbovePadM':offset,'feet':feet,'footPadRays':len(footQ),'rampRouteCandidate':options[0] if options else None,'firstRejectedRamp':firstFail,'endpointRejects':endpointRejects,'geometryNotYetBuilt':True,'mountAllowed':False})
    print('D19_RAMP '+json.dumps({'site':did,'rows':rows,'candidateOnly':True,'mountAllowed':False,'scope':'actual support contact and candidate path feasibility only, no generated solid ramp or landing authority'}),flush=True)
