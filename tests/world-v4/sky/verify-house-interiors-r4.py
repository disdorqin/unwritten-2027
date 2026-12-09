"""Use actual eight donor assemblies, open leaves, geometric floor/obstacle
slices and continuous exact readback. A missing route is a negative witness,
not authority to delete a wall. All coordinates local ENH metres."""
from pathlib import Path
import json,math,heapq,hashlib
import numpy as np,trimesh
from shapely.geometry import Polygon,LineString,Point
from shapely.ops import unary_union
from shapely import contains_xy
from scipy.ndimage import label
ROOT=Path(__file__).resolve().parents[3];S=ROOT/'assets-source/world-v4/sky/three-source-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(a):return np.asarray(a)[...,[0,2,1]]*[1,1,-1]
def enh(a):return np.asarray(a)[...,[0,2,1]]*[1,-1,1]
def yawq(a):return [0,math.sin(a/2),0,math.cos(a/2)]
D=read(S/'prototypes.json');A={a['assetId']:a for a in D['assets']};cache={}
def asset(a):
    uri=A[a]['visual']['lods'][0]['uri']
    if uri not in cache:cache[uri]=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
    return cache[uri].copy()
def placed(c,angle=None):
    m=asset(c['assetId']);t=c['transform'];q=t['rotation'] if angle is None else yawq(angle)
    M=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    M[:3,:3]@=np.diag(t['scale']);M[:3,3]=pc(t['position'])
    m.apply_transform(M);return m
# Exact finite Moller-Trumbore intersection in a conservative horizontal
# bin index. This avoids the quadratic rtree overhead of repeated probes
# through 60k+ real triangles; no approximation of a surface or permission.
from numba import njit
from builtins import id as object_id
from collections import defaultdict
BIN=.5
ray_cache={}
def rayindex(m):
    T=np.ascontiguousarray(enh(m.triangles),dtype=np.float64);lo=T.min(1);hi=T.max(1)
    start=np.floor(lo[:,:2].min(0)/BIN).astype(int)-1
    end=np.floor(hi[:,:2].max(0)/BIN).astype(int)+1
    dims=end-start+1;bins=[[] for _ in range(int(dims[0]*dims[1]))]
    for i,(a,b) in enumerate(zip(np.floor(lo[:,:2]/BIN).astype(int),np.floor(hi[:,:2]/BIN).astype(int))):
        for e in range(a[0],b[0]+1):
            for n in range(a[1],b[1]+1):bins[(e-start[0])*dims[1]+n-start[1]].append(i)
    offsets=np.zeros(len(bins)+1,np.int64)
    offsets[1:]=np.cumsum([len(x) for x in bins])
    ids=np.array([i for x in bins for i in x],np.int64)
    V=np.ascontiguousarray(np.column_stack([T[:,0],T[:,1]-T[:,0],T[:,2]-T[:,0],lo,hi]))
    return V,start,dims,offsets,ids
@njit(cache=True)
def cast(T,start,dims,offsets,ids,orig,dir,L):
    out=np.full(len(orig),np.inf)
    for i in range(len(orig)):
        ox,oy,oz=orig[i];dx,dy,dz=dir[i];length=L[i]
        ex=ox+dx*length;ey=oy+dy*length
        e0=max(0,int(math.floor((min(ox,ex)-.001)/BIN))-start[0]);e1=min(dims[0]-1,int(math.floor((max(ox,ex)+.001)/BIN))-start[0])
        n0=max(0,int(math.floor((min(oy,ey)-.001)/BIN))-start[1]);n1=min(dims[1]-1,int(math.floor((max(oy,ey)+.001)/BIN))-start[1])
        for e in range(e0,e1+1):
            for n in range(n0,n1+1):
                cell=e*dims[1]+n
                for j in range(offsets[cell],offsets[cell+1]):
                    k=ids[j]
                    ez=oz+dz*length
                    if T[k,9]>max(ox,ex)+.001 or T[k,12]<min(ox,ex)-.001 or T[k,10]>max(oy,ey)+.001 or T[k,13]<min(oy,ey)-.001 or T[k,11]>max(oz,ez)+.001 or T[k,14]<min(oz,ez)-.001:continue
                    ax,ay,az=T[k,0],T[k,1],T[k,2]
                    ux,uy,uz=T[k,3],T[k,4],T[k,5]
                    vx,vy,vz=T[k,6],T[k,7],T[k,8]
                    px=dy*vz-dz*vy;py=dz*vx-dx*vz;pz=dx*vy-dy*vx
                    det=ux*px+uy*py+uz*pz
                    if abs(det)<1e-11:continue
                    rx=ox-ax;ry=oy-ay;rz=oz-az
                    u=(rx*px+ry*py+rz*pz)/det
                    if u<-.000001 or u>1.000001:continue
                    qx=ry*uz-rz*uy;qy=rz*ux-rx*uz;qz=rx*uy-ry*ux
                    v=(dx*qx+dy*qy+dz*qz)/det
                    if v<-.000001 or u+v>1.000001:continue
                    t=(vx*qx+vy*qy+vz*qz)/det
                    if -.0005<=t<=length+.0005 and t<out[i]:out[i]=max(0.,t)
    return out
def hit(m,o,d,L):
    k=object_id(m)
    if k not in ray_cache:
        ray_cache.clear();ray_cache[k]=rayindex(m)
    return cast(*ray_cache[k],np.ascontiguousarray(enh(o),dtype=np.float64),np.ascontiguousarray(enh(d),dtype=np.float64),np.ascontiguousarray(np.broadcast_to(L,(len(o),)),dtype=np.float64))
R=.27;H=1.7;SP=.18
def floorgraph(m,f):
    h=f['elevation'];poly=Polygon(np.array(f['outline'])[:,:2],holes=[np.array(v)[:,:2] for v in f['floorVoids']]).buffer(-R)
    allowed=poly;a,b,c,d=poly.bounds
    E=np.arange(math.floor(a/SP)*SP,c+SP,SP);N=np.arange(math.floor(b/SP)*SP,d+SP,SP)
    X,Y=np.meshgrid(E,N,indexing='ij');ok=contains_xy(allowed,X,Y)
    ids=np.argwhere(ok);q=np.column_stack([X[ok],Y[ok],np.full(ok.sum(),h)])
    # Actual support/headroom at center and cardinal body radius.
    good=np.ones(len(q),bool)
    for dx,dn in [(0,0),(-R,0),(R,0),(0,-R),(0,R)]:
        p=q+[dx,dn,0];o=pc(p+[0,0,.15]);z=hit(m,o,np.tile([0,-1,0],(len(o),1)),.30)
        o=pc(p+[0,0,.035]);head=hit(m,o,np.tile([0,1,0],(len(o),1)),H-.035)
        good &= np.isfinite(z)&(abs(z-.15)<.035)&~np.isfinite(head)
    # Actual horizontal surface tests keep walls and furniture solid.
    for dh in [.24,.65,1.05,1.65]:
        o=pc(q+[0,0,dh])
        for de,dn in [(1,0),(-1,0),(0,1),(0,-1)]:
            d=np.tile(pc([de,dn,0]),(len(o),1))
            good &= ~np.isfinite(hit(m,o,d,R+.012))
    for i in ids[~good]:ok[tuple(i)]=False
    # Build exact 4-connected horizontal edges. Endpoints alone cannot
    # certify a grid edge around a diagonal wall or moving leaf.
    edges=set()
    for de,dn in [(1,0),(0,1)]:
        ij=np.argwhere(ok)
        ij=ij[(ij[:,0]+de<ok.shape[0])&(ij[:,1]+dn<ok.shape[1])]
        ij=ij[ok[ij[:,0]+de,ij[:,1]+dn]]
        if not len(ij):continue
        q=np.column_stack([E[ij[:,0]],N[ij[:,1]],np.full(len(ij),h)])
        good=np.ones(len(q),bool)
        for s in [-R,0,R]:
            for dh in [.24,.95,1.65]:
                o=pc(q+[-dn*s,de*s,dh]);v=np.tile(pc([de,dn,0]),(len(q),1))
                good &= ~np.isfinite(hit(m,o,v,SP))
        for i in ij[good]:
            a=tuple(i);b=(a[0]+de,a[1]+dn);edges.add((a,b));edges.add((b,a))
    labs,num=label(ok);return {'E':E,'N':N,'ok':ok,'labels':labs,'allowed':allowed,'h':h,'edges':edges}
def near(g,p,range_m=.65):
    ii=np.argwhere(g['ok']);q=np.column_stack([g['E'][ii[:,0]],g['N'][ii[:,1]]])
    order=np.argsort(np.linalg.norm(q-p[:2],axis=1))
    return [(tuple(ii[i]),q[i]) for i in order[:50] if np.linalg.norm(q[i]-p[:2])<=range_m]
def route(g,a,b):
    start=a;end=b;ok=g['ok'];L=g['labels']
    if L[start]!=L[end]:return None
    q=[(0.,start)];back={start:None};cost={start:0.}
    while q:
        _,i=heapq.heappop(q)
        if i==end:break
        for de,dn in [(0,1),(0,-1),(1,0),(-1,0)]:
            j=(i[0]+de,i[1]+dn)
            if (i,j) not in g['edges']:continue
            c=cost[i]+1.
            if c<cost.get(j,float('inf')):
                cost[j]=c;back[j]=i;heapq.heappush(q,(c+math.hypot(j[0]-end[0],j[1]-end[1]),j))
    if end not in back:return None
    pts=[];i=end
    while i is not None:pts.append([float(g['E'][i[0]]),float(g['N'][i[1]]),g['h']]);i=back[i]
    return pts[::-1]
def check(m,pts):
    # exact ray/step proof; no analytic-only pass. Both directions share
    # geometric obstacle poses but are independently sampled.
    counts=[];bad=[]
    for reverse in [False,True]:
        v=np.array(pts[::-1] if reverse else pts,float);q=[];s=[]
        for a,b in zip(v,v[1:]):
            d=b-a;L=np.linalg.norm(d[:2])
            if L<1e-6:continue
            k=max(1,math.ceil(L/.075));side=np.array([-d[1],d[0],0])/L
            for j in range(k+1):q.append(a+d*j/k);s.append(side)
        q=np.array(q);s=np.array(s)
        off=np.concatenate([q+s*t for t in [-R,0,R]])
        o=pc(off+[0,0,.23]);z=hit(m,o,np.tile([0,-1,0],(len(o),1)),.46)
        err=np.flatnonzero(~np.isfinite(z))
        if len(err):return None,('floor',reverse,off[err[0]].tolist())
        foot=off.copy();foot[:,2]=o[:,1]-z
        err=np.flatnonzero(abs(foot[:,2]-off[:,2])>.221)
        if len(err):return None,('foot-height',reverse,off[err[0]].tolist())
        o=pc(foot+[0,0,.035]);head=hit(m,o,np.tile([0,1,0],(len(o),1)),H-.035)
        err=np.flatnonzero(np.isfinite(head))
        if len(err):return None,('head',reverse,foot[err[0]].tolist())
        h=foot[:,2].reshape(3,-1)
        q[:,2]=h[1];O=[];V=[];L=[]
        for i,(a,b) in enumerate(zip(q,q[1:])):
            d=b-a;dh=d[2];dl=np.linalg.norm(d[:2])
            if abs(dh)>.221:return None,('step',reverse,a.tolist(),b.tolist())
            if dl<1e-7:continue
            # Physical step-up occurs before horizontal body translation,
            # step-down afterward. Never intersect a riser with diagonal
            # floor interpolation. Both endpoint vertical clearances and
            # max-height headroom are checked against the true mesh.
            start=a.copy();start[2]=max(a[2],b[2]);d[2]=0
            for x in [-R,0,R]:
                for y in [.24,.95,1.65]:
                    O.append(pc(start+s[i]*x+[0,0,y]));V.append(pc(d/dl));L.append(dl)
        O,V,L=np.array(O),np.array(V),np.array(L)
        z=hit(m,O,V,L);bad=np.flatnonzero(np.isfinite(z))
        if len(bad):
            k=bad[0];return None,('sweep',reverse,enh(O[k]).tolist(),enh(V[k]).tolist(),float(L[k]),float(z[k]))
        counts.append([len(off),len(O)])
    return np.sum(counts,axis=0).tolist(),None
result=[]
import sys
aligned='--aligned' in sys.argv
chosen=[x for x in sys.argv[1:] if x!='--aligned']
CANDIDATE=ROOT/'.evidence/v4-sources/r5-stair-alignment'
for home in D['dwellings']:
    if chosen and home['id'] not in chosen:continue
    id=home['id'];sup=read(CANDIDATE/id/'support.json' if aligned else ROOT/home['support']);parts=[];ray_cache.clear()
    overrides=read(CANDIDATE/id/'overrides.json') if aligned and (CANDIDATE/id/'overrides.json').exists() else {}
    for c0 in home['components']:
        c={**c0,'transform':{**c0['transform']}}
        change=overrides.get(c['instanceId'],{})
        if 'position' in change:c['transform']['position']=change['position']
        if aligned and c['instanceId']==id:
            parts.append(trimesh.load(CANDIDATE/id/'static.glb',force='scene',process=False,skip_materials=True).to_mesh());continue
        angle=None
        if c.get('stateBinding'):
            d=read(S/id/(c['instanceId'].split(id+'-')[1]+'.json'))
            angle=change.get('openYaw',d['openYaw'])
        parts.append(placed(c,angle))
    m=trimesh.util.concatenate(parts)
    # Actual entry inward axis computed from original exterior aperture.
    portal=next(x for x in sup['portals'] if x['kind']=='Entrance')
    t=np.array(portal['b'][:2])-portal['a'][:2];t/=np.linalg.norm(t)
    inward=np.array([-t[1],t[0]])
    if np.dot(inward,np.mean(np.array(sup['floors'][0]['outline'])[:,:2],0))<0:inward=-inward
    entry=np.array([*(inward*.75),0])
    stair=sup['stairs'][0];steps=np.array([np.mean(x['polygon'],0) for x in stair['treads']]);u=np.array(stair['up'])
    bottom=steps[0].copy();bottom[:2]-=u*(stair['run']/2+.23);bottom[2]=0
    top=steps[-1].copy();top[:2]+=u*(stair['run']/2+.20)
    print('survey',id,'triangles',len(m.faces),flush=True)
    g0=floorgraph(m,sup['floors'][0]);g1=floorgraph(m,sup['floors'][1])
    en=near(g0,entry,.6);bot=near(g0,steps[0],1.8);upper=near(g1,steps[-1],1.5)
    print('candidate entries',len(en),'bottom',len(bot),'top',len(upper),'components',len(set(g0['labels'][i] for i,_ in en)),len(set(g0['labels'][i] for i,_ in bot)),flush=True)
    path=None;err='no graph path';cnt=None;attempts=0;trial=None
    if en and bot:print('entry/stair labels',sorted({int(g0['labels'][i]) for i,_ in en}),sorted({int(g0['labels'][i]) for i,_ in bot}),flush=True)
    # Find a true side or front connection to the FIRST tread, not a
    # fixed extrapolated point through an original stairwell wall.
    lower=[];higher=[];lowerErrors=[];upperErrors=[]
    for b,pb in bot:
        if not any(g0['labels'][a]==g0['labels'][b] for a,_ in en):continue
        p0=[*pb,0.]
        proof,e=check(m,[p0,*steps[:2].tolist()])
        if proof:lower.append(b)
        elif e:lowerErrors.append(e)
    for c,p1 in upper:
        proof,e=check(m,[*steps[-2:].tolist(),[*p1,3.]])
        if proof:higher.append(c)
        elif e:upperErrors.append(e)
    print('actual local step connections',len(lower),len(higher),'first failures',lowerErrors[:1],upperErrors[:1],flush=True)
    for a,pa in en[:4]:
        for b in lower[:16]:
            low=route(g0,a,b)
            if not low:continue
            for c in higher[:8]:
                lab=g1['labels'][c];nodes=np.argwhere(g1['labels']==lab)
                if len(nodes)<20:continue
                q=np.column_stack([g1['E'][nodes[:,0]],g1['N'][nodes[:,1]]])
                order=np.argsort(np.linalg.norm(q-top[:2],axis=1))[::-1]
                high=None
                for k in order[:12]:
                    high=route(g1,c,tuple(nodes[k]))
                    if high:break
                if not high:continue
                trial=[entry.tolist(),*low,*steps.tolist(),*high]
                attempts+=1
                cnt,err=check(m,trial)
                if cnt:path=trial;break
                if attempts>=12:break
            if path or attempts>=12:break
        if path or attempts>=12:break
    r={'id':id,'status':'pass-actual-open-door-two-floor-route' if path else 'not-verified','entryENH':entry.tolist(),'bottomENH':bottom.tolist(),'topENH':top.tolist(),'pointsENH':path,'counts':cnt,'failure':err if path is None else None,'lastFailedTrial':trial if path is None else None,'localLowerFailureExamples':lowerErrors[:4],'localUpperFailureExamples':upperErrors[:4],'geometry':'actual selected donor meshes with actual open leaf poses; full lower/upper route to one activity point, not every room'}
    result.append(r);print(id,r['status'],cnt,err if path is None else '',flush=True)
    (ROOT/'.evidence/v4-sources'/((('r5-aligned-' if aligned else 'r4-house-'))+id+'-partial.json')).write_text(json.dumps(r,indent=2,allow_nan=False)+'\n',encoding='utf8')
out=ROOT/'assets-source/world-v4/sky/three-source-v1/r4-two-floor-routes.json'
if aligned:
    out=CANDIDATE/('route-report-'+('-'.join(chosen) if chosen else 'all')+'.json')
elif chosen:
    out=ROOT/'.evidence/v4-sources'/('r4-house-'+('-'.join(chosen))+'.json')
out.write_text(json.dumps({'sourcePrototypeHash':hashlib.sha256((S/'prototypes.json').read_bytes()).hexdigest(),'radius':R,'bodyHeight':H,'routes':result},indent=2,allow_nan=False)+'\n',encoding='utf8')
print('HOUSE RESULTS',sum(r['pointsENH'] is not None for r in result),'of',len(result),flush=True)
