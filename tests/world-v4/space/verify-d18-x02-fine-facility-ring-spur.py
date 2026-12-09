"""D18 X02 fine-grid exterior-to-ring feasibility; preserve the prior shared survey.
A* is an offline route search over the frozen authored grid, not a second
runtime terrain provider. Every accepted path is independently checked on
the original GLBs. Failed sites remain HOLD. No modifications to the POIs."""
from pathlib import Path
import json,hashlib,math,heapq,sys
import numpy as np,trimesh
p=Path(__file__).with_name('verify-d12-selected-landings.py')
exec(compile(p.read_text(encoding='utf8').split("for d in act['candidateLandings']:")[0],str(p),'exec'))
ringRows={r['site']:r['route'] for r in read(B/'d18-ring-route-receipt.json')['rows']}
OFFSETS=np.array([[0,0],[-.27,0],[.27,0],[0,-.27],[0,.27]]+[[.27*math.cos(k*math.pi/4),.27*math.sin(k*math.pi/4)] for k in [1,3,5,7]])
def digest(o):return hashlib.sha256(json.dumps(o,sort_keys=True,separators=(',',':')).encode()).hexdigest()
def solve(d):
    site=d['candidateDomain'];src=ROOT/'assets-source/world-v4'/d['package'];idx=read(src/'index.json');ring=ringRows[site];corridor=read(B/f'd19-approach-{site}.json')
    assert ring['sourceDigest']==corridor['sourceDigest'] and ring['meshHash']==corridor['meshHash']
    gf=src/idx['heightGrid']['file'];assert sha(gf)==idx['heightGrid']['sha256'];g=np.load(gf).astype(float);assert g.shape==(257,257) and np.isfinite(g).all()
    outdoor=next(r for r in idx['routes'] if r['id']=='outdoor-0')['pointsENH']
    anchor=np.array(outdoor[-1][:2]);prev=np.array(outdoor[-2][:2]);end=np.array(ring['startENH'][:2])
    fine=site=='candidate-x02';gridStep=1 if fine else 2;gridN=512//gridStep+1;limit=30 if fine else 26
    goal=tuple(np.rint(end/gridStep).astype(int))
    assert np.allclose(anchor[0],prev[0]) and prev[1]<anchor[1]
    meshes=[];static=[];cache={};hashes={};nt=0
    for id,pp in R['placements'].items():
        if pp['package']!=d['package']:continue
        a=R['assetDefinitions'][pp['assetId']];uri=a['visual']['lods'][0]['uri'];f=ROOT/'public'/uri.lstrip('/')
        if uri not in cache:
            h=sha(f);assert h==corridor['resourceHashes'][uri],uri;hashes[uri]=h
            m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh();cache[uri]=(enh(m.vertices),m.faces)
        v,faces=cache[uri];v=place(v,pp['compiledTransform']);m=trimesh.Trimesh(vertices=v,faces=faces,process=False)
        isTerrain=pp['sourceInstanceId'].startswith('terrain-')
        if isTerrain:nt+=1
        else:static.append((id,m.bounds[0,:2].copy(),m.bounds[1,:2].copy()))
        meshes.append((id,m,a['collision']['supportRequired'],isTerrain))
    assert nt==64 and len(meshes)==corridor['allSelectedNearPlacements']
    # Source chart triangle gradients. Conservative search at 26deg; the
    # final actual controller/mesh limit remains 30deg, not relaxed.
    gx0=(g[1:,:-1]-g[:-1,:-1])/2;gy0=(g[1:,1:]-g[1:,:-1])/2
    gx1=(g[1:,1:]-g[:-1,1:])/2;gy1=(g[:-1,1:]-g[:-1,:-1])/2
    slope0=np.degrees(np.arctan(np.hypot(gx0,gy0)));slope1=np.degrees(np.arctan(np.hypot(gx1,gy1)));cellSlope=np.maximum(slope0,slope1)
    def ground(q):
        uv=np.asarray(q)/2;assert np.all(uv>=0) and np.all(uv<=256)
        ij=np.minimum(np.floor(uv).astype(int),255);x,y=ij.T;u,v=(uv-ij).T
        h=g[x,y]+np.where(v<=u,2*(gx0[x,y]*u+gy0[x,y]*v),2*(gx1[x,y]*u+gy1[x,y]*v))
        return h,np.where(v<=u,slope0[x,y],slope1[x,y]) if fine else cellSlope[x,y]
    def hits(a,b,margin=.4):
        out=[];delta=b-a
        for id,l,h in static:
            lo,hi=l-margin,h+margin;enter=0.;leave=1.
            for i in range(2):
                if abs(delta[i])<1e-12:
                    if not lo[i]<=a[i]<=hi[i]:enter=2.;break
                else:
                    t0,t1=sorted([(lo[i]-a[i])/delta[i],(hi[i]-a[i])/delta[i]]);enter=max(enter,t0);leave=min(leave,t1)
            if enter<=leave:out.append(id)
        return out
    def dense(a,b,step=.25):
        return np.linspace(a,b,max(2,math.ceil(np.linalg.norm(b-a)/step)+1))
    def terrain_ok(a,b):
        q=dense(a,b);points=np.concatenate([q+o for o in OFFSETS])
        if np.any(points<0) or np.any(points>512):return False
        hh,ss=ground(points);h=hh.reshape(len(OFFSETS),-1)
        return ss.max()<=limit and (h.max(axis=0)-h.min(axis=0)).max()<=.17 and abs(np.diff(h.max(axis=0))).max()<=.15
    def clear(a,b):return not hits(a,b) and terrain_ok(a,b)
    X,Y=np.meshgrid(np.arange(gridN)*gridStep,np.arange(gridN)*gridStep,indexing='ij');blocked=np.zeros(X.shape,dtype=bool)
    inflation=1.15 if fine else 2
    for _,lo,hi in static:
        # Inflate by the footprint and half diagonal. Exact continuous
        # 0.4m box test is repeated on every traversed graph edge.
        blocked|=(X>=lo[0]-inflation)&(X<=hi[0]+inflation)&(Y>=lo[1]-inflation)&(Y<=hi[1]+inflation)
    if fine:
        nodeH,nodeSlope=ground(np.column_stack([X.ravel(),Y.ravel()]));nodeH=nodeH.reshape(X.shape);blocked|=nodeSlope.reshape(X.shape)>limit
    else:
        nodeH=g;bad=cellSlope>limit
        for dx in [0,1]:
            for dy in [0,1]:blocked[dx:dx+256,dy:dy+256]|=bad
    blocked[[0,gridN-1],:]=True;blocked[:,[0,gridN-1]]=True
    starts={}
    # X02's plateau road is a deep cut. Search every branch of the
    # existing certified outdoor road, not only its last segment.
    # Other sites retain the exact previously accepted start set.
    if site=='candidate-x02':
        road=np.array(outdoor,dtype=float)[::-1,:2]
        prefix=[road[0]];prefixLen=0.
        for a,b in zip(road,road[1:]):
            delta=b-a;length=float(np.linalg.norm(delta));assert length>0
            for t in np.linspace(0,1,math.ceil(length/gridStep)+1):
                xy=np.rint((a+delta*t)/gridStep)*gridStep
                if np.linalg.norm(xy-(a+delta*t))>gridStep/2+.01 or np.linalg.norm(xy-a)<1e-8 or np.linalg.norm(xy-a)>length+1e-8:continue
                if np.linalg.norm(xy-anchor)<3.5:continue
                s=tuple((xy/gridStep).astype(int))
                if not blocked[s] and terrain_ok(a,xy):
                    c=prefixLen+float(np.linalg.norm(xy-a))
                    if s not in starts or c<starts[s][0]:starts[s]=(c,[*prefix,xy])
            if not terrain_ok(a,b):break
            prefixLen+=length;prefix.append(b)
    else:
        for meters in range(4,math.floor(anchor[1]-prev[1])+1,2):
            xy=np.array([anchor[0],2*round((anchor[1]-meters)/2)])
            if xy[1]<prev[1]:continue
            s=tuple((xy/2).astype(int))
            if not blocked[s] and terrain_ok(anchor,xy):starts[s]=(float(np.linalg.norm(xy-anchor)),[anchor,xy])
    assert starts and not blocked[goal],('no safe start/goal',len(starts),goal,bool(blocked[goal]))
    parent={};cost={};q=[];edgeCache={};edgeRejects=0
    for s,(c,_) in starts.items():
        cost[s]=c
        heapq.heappush(q,(c+gridStep*math.dist(s,goal),c,s));parent[s]=None
    expanded=0
    while q:
        _,c,u=heapq.heappop(q)
        if c!=cost[u]:continue
        expanded+=1
        if u==goal:break
        for dx in [-1,0,1]:
            for dy in [-1,0,1]:
                if not dx and not dy:continue
                v=(u[0]+dx,u[1]+dy)
                if not 0<v[0]<gridN-1 or not 0<v[1]<gridN-1 or blocked[v]:continue
                if dx and dy and (blocked[u[0]+dx,u[1]] or blocked[u[0],u[1]+dy]):continue
                if abs(nodeH[v]-nodeH[u])>math.hypot(dx,dy)*gridStep*math.tan(math.radians(limit)):continue
                edge=tuple(sorted((u,v)))
                if edge not in edgeCache:edgeCache[edge]=clear(np.array(u)*float(gridStep),np.array(v)*float(gridStep))
                if not edgeCache[edge]:edgeRejects+=1;continue
                nc=c+gridStep*math.hypot(dx,dy)+.05*abs(nodeH[v]-nodeH[u])
                if nc<cost.get(v,math.inf):
                    cost[v]=nc;parent[v]=u;heapq.heappush(q,(nc+gridStep*math.dist(v,goal),nc,v))
    assert goal in parent,('no conservative grid route',expanded,'edgeRejects',edgeRejects,'blockedFraction',float(blocked.mean()),'originalRoadBranches',len(starts),'searchGridM',gridStep,'searchSlopeLimitDeg',limit)
    rev=[];u=goal
    while u is not None:rev.append(np.array(u,dtype=float)*gridStep);u=parent[u]
    raw=rev[::-1];raw[-1]=end
    root=tuple((raw[0]/gridStep).astype(int));pts=starts[root][1].copy();branchIndex=len(pts)-1;i=0
    while i<len(raw)-1:
        j=len(raw)-1
        while j>i and not clear(raw[i],raw[j]):j-=1
        assert j>i,('final clearance search rejected',raw[i].tolist(),raw[i+1].tolist())
        pts.append(raw[j]);i=j
    # Original first exterior segment is already part of D12's physical
    # route; do not classify its walkable platform as an obstacle. It still
    # must pass independent real GLB support and both body clearance tests.
    for a,b in zip(pts[branchIndex:],pts[branchIndex+1:]):assert clear(a,b)
    xy=np.concatenate([dense(a,b,.1)[:-1] for a,b in zip(pts,pts[1:])]+[end.reshape(1,2)])
    N=len(xy);q=np.concatenate([xy+o for o in OFFSETS]);expected,slope=ground(q);assert slope.max()<=limit
    lo,hi=q.min(0)-.1,q.max(0)+.1
    near=[(id,m,s,t) for id,m,s,t in meshes if np.all(m.bounds[1,:2]>=lo) and np.all(m.bounds[0,:2]<=hi)]
    # Source GLB support: local bounded downward rays, never a roof far
    # above the frozen chart. The authored entrance platform remains S.
    O=np.column_stack([q,expected+.60]);z=np.full(len(q),np.inf)
    for id,m,s,t in near:
        if s:z=np.minimum(z,ray(m,O,np.tile([0.,0.,-1.],(len(O),1)),1.20))
    assert np.isfinite(z).all(),('source support absent',q[~np.isfinite(z)][:5].tolist())
    h=(O[:,2]-z).reshape(len(OFFSETS),N);feet=h.max(axis=0)
    maxStep=float(abs(np.diff(feet)).max());relief=float((h.max(axis=0)-h.min(axis=0)).max())
    assert maxStep<=.18 and relief<=.18,('source step/relief',maxStep,relief)
    p=np.column_stack([xy,feet]);head=np.column_stack([q,np.tile(feet,len(OFFSETS))+.035])
    for id,m,s,t in near:
        hit=ray(m,head,np.tile([0.,0.,1.],(len(head),1)),1.765)
        assert not np.isfinite(hit).any(),('source head',id,head[np.isfinite(hit)][:4].tolist())
    O=[];V=[];D=[]
    for direction in [p,p[::-1]]:
        for a,b in zip(direction,direction[1:]):
            delta=b-a;dist=np.linalg.norm(delta);assert dist>0
            for off in OFFSETS:
                for ht in [.25,.95,1.65]:O.append(a+[*off,ht]);V.append(delta/dist);D.append(dist)
    O,V,D=np.array(O),np.array(V),np.array(D)
    for id,m,s,t in near:
        hit=ray(m,O,V,D);assert not np.isfinite(hit).any(),('source sweep',id,O[np.isfinite(hit)][:4].tolist())
    return {'site':site,'status':'PASS_GEOMETRY','route':'offline-conservative-a-star','waypointsEN':np.array(pts).tolist(),'lengthM':float(sum(np.linalg.norm(b-a) for a,b in zip(pts,pts[1:]))),'originalFacilityExteriorAnchorEN':anchor.tolist(),'ringStartENH':ring['startENH'],'startFootENH':p[0].tolist(),'endFootENH':p[-1].tolist(),'supportSamples':len(q),'headChecks':len(head),'sweepChecks':len(O),'maxStepM':maxStep,'maxFootprintReliefM':relief,'maxChartTriangleSlopeDegrees':float(slope.max()),'nearActualMeshes':len(near),'allAuthoredMeshes':len(meshes),'nonTerrainMeshes':len(static),'resourceCount':len(hashes),'resourceHashesDigest':digest(hashes),'sourceDigest':ring['sourceDigest'],'meshHash':ring['meshHash'],'sourceIndexSha256':sha(src/'index.json'),'gridSha256':sha(gf),'expandedGridNodes':expanded,'edgeChecks':len(edgeCache),'edgeRejects':edgeRejects,'rawGridWaypoints':len(raw),'candidateOnly':True,'mountAllowed':False,'scope':'independent source GLB geometry only; real controller and formal host require separate tests'}
sites=[d for d in act['candidateLandings'] if d['candidateDomain']=='candidate-x02']
assert sites
for d in sites:
    try:result=solve(d)
    except AssertionError as e:
        result={'site':d['candidateDomain'],'status':'HOLD','reason':str(e),'candidateOnly':True,'mountAllowed':False}
    print('D18_OTHER_SPUR '+json.dumps(result,separators=(',',':')),flush=True)
