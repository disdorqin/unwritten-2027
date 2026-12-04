"""Search actual source visual floor triangles with original solid brushes.
Retain source doors at their translated open candidate, never grant access.
The lattice is only a search aid; a path must also pass exact swept checks.
"""
from pathlib import Path
from collections import defaultdict
import json,math,hashlib,heapq,itertools,time,sys
R3_SURVEY='--lift-survey-r3' in sys.argv
R3_LIFT_B='--lift-r3-b' in sys.argv
R3_LIFT='--lift-r3' in sys.argv or R3_LIFT_B
R2='--r2' in sys.argv or R3_LIFT
ADAPT='--adapt' in sys.argv or R2
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/usstremor-v1'
SP=SRC/'spatial-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def dump(p,d):p.write_text(json.dumps(d,indent=2,allow_nan=False)+'\n',encoding='utf8')
idx=read(SRC/'index.json');col=read(SRC/'collision.json');dyn=read(SP/'dynamic-geometry.json')
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
# Search an actual multilevel source-frame region encompassing all three
# upper anchors and their surrounding original hallways.
LO=np.array([-35.,-85.,-18.]);HI=np.array([90.,30.,9.])
S=.25;R=.28;H=1.8
meshes=[];sources=[]
def append_mesh(r,p,name):
    lo=np.asarray(p)+r['boundsENH']['min'];hi=np.asarray(p)+r['boundsENH']['max']
    if np.any(lo>HI) or np.any(hi<LO):return
    f=ROOT/'public'/r['uri'].lstrip('/')
    assert hashlib.sha256(f.read_bytes()).hexdigest()==r['sha256']
    m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh()
    t=enh(m.triangles)+p
    mask=np.all(t.max(1)>=LO,1)&np.all(t.min(1)<=HI,1)
    meshes.append(t[mask]);sources.append({'id':name,'sha256':r['sha256'],'triangles':int(mask.sum())})
for c in idx['staticChunks']:append_mesh(c,np.array(c['originENH']),c['id'])
by_model={m['model']:m for m in col['models']}
for d in dyn['doors']:
    if d['visualAsset']:
        r=next(m['asset'] for m in idx['dynamicModels'] if m['model']==d['model'])
        append_mesh(r,np.array(d['openPlacementENH']),'door-'+str(d['model']))
T=np.concatenate(meshes);nrm=np.cross(T[:,1]-T[:,0],T[:,2]-T[:,0]);mag=np.linalg.norm(nrm,axis=1)
# Actual upward facing (source winding preserved by ENH transform). No
# visual AABB floor. Non-static moving doors never used as floor.
floorT=[]
for t,src in zip(meshes,sources):
    if src['id'].startswith('door-'):continue
    n=np.cross(t[:,1]-t[:,0],t[:,2]-t[:,0]);l=np.linalg.norm(n,axis=1)
    mask=(n[:,2]>=.70*l)&(l>1e-10)&(t[:,:,2].max(1)>=LO[2])&(t[:,:,2].min(1)<=HI[2])
    floorT.append(t[mask])
F=np.concatenate(floorT)
print('loaded',len(T),'actual mesh tris,',len(F),'upward floor candidates',flush=True)
# Rasterize original triangles onto search lattice; quantize only the node
# dedup key. Re-query all accepted route samples on original triangles.
records=[]
for t in F:
    a,b,c=t;u=b-a;v=c-a;den=u[0]*v[1]-u[1]*v[0]
    if abs(den)<1e-10:continue
    low=np.maximum(np.ceil((t[:,:2].min(0)-.00001)/S),np.ceil(LO[:2]/S)).astype(int)
    high=np.minimum(np.floor((t[:,:2].max(0)+.00001)/S),np.floor(HI[:2]/S)).astype(int)
    if np.any(high<low):continue
    e,n=np.meshgrid(np.arange(low[0],high[0]+1),np.arange(low[1],high[1]+1),indexing='ij')
    p=(e*S-a[0]);q=(n*S-a[1]);x=(p*v[1]-q*v[0])/den;y=(u[0]*q-u[1]*p)/den
    h=a[2]+x*u[2]+y*v[2];ok=(x>=-1e-6)&(y>=-1e-6)&(x+y<=1+1e-6)&(h>=LO[2])&(h<=HI[2])
    if ok.any():records.append(np.column_stack([e[ok],n[ok],np.rint(h[ok]*200).astype(int)]))
nodes=np.unique(np.concatenate(records),axis=0);P=nodes*np.array([S,S,.005])
print('raster floor nodes',len(nodes),flush=True)
# Source convex solid brushes, including translated door and button blockers.
planes=np.array(col['planes']);brs=[]
def bound(q):
    lo=np.full(3,-np.inf);hi=np.full(3,np.inf)
    for n,d in zip(q[:,:3],q[:,3]):
        j=int(np.argmax(abs(n)))
        if abs(abs(n[j])-1)<1e-6 and np.linalg.norm(np.delete(n,j))<1e-6:
            if n[j]>0:hi[j]=min(hi[j],d)
            else:lo[j]=max(lo[j],-d)
    assert np.isfinite(lo).all() and np.isfinite(hi).all()
    return lo,hi
def add_br(b,offset):
    q=planes[b['planes']].copy();q[:,3]+=q[:,:3]@offset
    lo,hi=bound(q)
    if np.any(lo>HI+[R,R,H]) or np.any(hi<LO-[R,R,H]):return
    brs.append((b['brush'],q,lo,hi))
for b in by_model[0]['brushes']:add_br(b,np.zeros(3))
for d in dyn['doors']:
    for b in by_model[d['model']]['brushes']:add_br(b,np.array(d['openOffsetENH']))
for d in idx['dynamicModels']:
    if d['entityClass']=='func_button':
        for b in by_model[d['model']]['brushes']:add_br(b,np.zeros(3))
# Group node indices by 2m grid cell, and use expanded brush-plane test
# with 2.5cm vertical floor contact allowance. Exact source solids retained.
def make_bins(p,size=2):
    z=np.floor(p[:,:2]/size).astype(int);out=defaultdict(list)
    for i,k in enumerate(z):out[tuple(k)].append(i)
    return {k:np.array(v,int) for k,v in out.items()}
p_bins=make_bins(P);blocked=np.zeros(len(P),bool)
def expanded(q):return q[:,3]+R*np.linalg.norm(q[:,:2],axis=1)+H/2*abs(q[:,2])
for bid,q,lo,hi in brs:
    a=np.floor((lo[:2]-R)/2).astype(int);b=np.floor((hi[:2]+R)/2).astype(int)
    cand=[p_bins[k] for k in itertools.product(*(range(a[j],b[j]+1) for j in range(2))) if k in p_bins]
    if not cand:continue
    ids=np.concatenate(cand);c=P[ids]+[0,0,H/2+.025]
    sel=np.all(c>=lo-[R,R,H/2],1)&np.all(c<=hi+[R,R,H/2],1)&~blocked[ids]
    ids=ids[sel];c=c[sel]
    if len(ids):blocked[ids[np.all(c@q[:,:3].T<=expanded(q)+1e-5,axis=1)]]=True
P=P[~blocked];nodes=nodes[~blocked]
print('after conservative brush clearance',len(P),'nodes',flush=True)
grid=defaultdict(list)
for i,(e,n,h) in enumerate(nodes):grid[int(e),int(n)].append(i)
# Lattice graph: 4-connected, no corner cutting. Edge validation follows.
def neighbors(i):
    e,n,h=nodes[i]
    for de,dn in [(1,0),(-1,0),(0,1),(0,-1)]:
        for j in grid.get((int(e+de),int(n+dn)),[]):
            if abs(nodes[j,2]-h)*.005<=.22:yield j
def anchor(label,mark,expected):
    dist=np.linalg.norm(P[:,:2]-np.array(mark[:2]),axis=1)
    score=dist+2*abs(P[:,2]-expected)
    ids=np.flatnonzero((dist<=3)&(abs(P[:,2]-expected)<=2))
    if not len(ids):return None
    k=int(ids[np.argmin(score[ids])]);print(label,P[k].tolist(),'from',mark,flush=True);return k
marks={k:next(x['sourceENH'] for x in idx['sourceLocations'] if x['label']==v) for k,v in [('airlock','Air Lock'),('plant','Plant Corridor'),('hangar','Hangar')]}
anchors={k:anchor(k,p,{'airlock':0,'plant':1.84375,'hangar':-2}[k]) for k,p in marks.items()}
# Determine actual disconnected components in the conservative lattice.
# A component is diagnostic only until individual edges pass exact tests.
from scipy.spatial import cKDTree
from collections import deque
labels=np.full(len(P),-1,np.int32);components=[]
for root in range(len(P)):
    if labels[root]>=0:continue
    cid=len(components);queue=deque([root]);labels[root]=cid;ids=[]
    while queue:
        i=queue.popleft();ids.append(i)
        for j in neighbors(i):
            if labels[j]<0:labels[j]=cid;queue.append(j)
    components.append(np.array(ids,int))
print('lattice components',len(components),'largest',sorted(map(len,components),reverse=True)[:12],flush=True)
large=[i for i in range(len(components)) if len(components[i])>=100]
large_records=[]
for c in sorted(large,key=lambda i:-len(components[i])):
    pp=P[components[c]]
    large_records.append({'id':c,'nodes':len(pp),'boundsENH':[pp.min(0).tolist(),pp.max(0).tolist()]})
# Adjacent substantial components are diagnostic clues, not safe edges.
trees={c:cKDTree(P[components[c]]) for c in large}
links=[]
for i,c in enumerate(large):
    x=components[c];lo=P[x].min(0);hi=P[x].max(0)
    for d in large[i+1:]:
        y=components[d];a=P[y].min(0);b=P[y].max(0)
        if np.any(a>hi+3) or np.any(b<lo-3):continue
        dist,j=trees[d].query(P[x]);k=int(np.argmin(dist))
        if dist[k]<=3:links.append({'components':[c,d],'a':P[x[k]].tolist(),'b':P[y[j[k]]].tolist(),'distance':float(dist[k])})
print('large components',large_records,flush=True)
print('nearest adjacent substantial components',sorted(links,key=lambda r:r['distance'])[:70],flush=True)
diagnostics={}
for name,mark in marks.items():
    d=np.linalg.norm(P[:,:2]-mark[:2],axis=1);ids=np.flatnonzero((d<=3)&(abs(P[:,2]-mark[2])<=5))
    cc=defaultdict(list)
    for j in ids:cc[int(labels[j])].append(j)
    choices=[]
    for c,j in cc.items():
        k=min(j,key=lambda i:float(d[i]+abs(P[i,2]-mark[2])))
        choices.append({'component':c,'size':len(components[c]),'nearbyNodes':len(j),'nearest':P[k].tolist(),'boundsENH':[P[components[c]].min(0).tolist(),P[components[c]].max(0).tolist()]})
    choices.sort(key=lambda x:-x['size'])
    diagnostics[name]={'selectedComponent':None if anchors[name] is None else int(labels[anchors[name]]),'nearbyComponents':choices[:16]}
    print('components near',name,diagnostics[name],flush=True)
gaps=[]
for a,b in [('airlock','plant'),('plant','hangar')]:
    if anchors[a] is None or anchors[b] is None:continue
    x=components[labels[anchors[a]]];y=components[labels[anchors[b]]]
    tree=cKDTree(P[y]);d,i=tree.query(P[x]);k=np.argsort(d)[:12]
    gaps.append({'from':a,'to':b,'nearestPairs':[{'a':P[x[j]].tolist(),'b':P[y[i[j]]].tolist(),'distance':float(d[j])} for j in k]})
    print('gap',a,b,gaps[-1],flush=True)
# Build exact triangle and brush spatial query for final path validation.
tbins=defaultdict(list);floormask=(nrm[:,2]>=.70*mag)&(mag>1e-10)
for i,(a,b) in enumerate(zip(np.floor(T.min(1)[:,:2]/2).astype(int),np.floor(T.max(1)[:,:2]/2).astype(int))):
    for k in itertools.product(*(range(a[j],b[j]+1) for j in range(2))):tbins[k].append(i)
tbins={k:np.asarray(v,int) for k,v in tbins.items()}
tlo=T.min(1);thi=T.max(1)
bbins=defaultdict(list)
for i,(_,q,lo,hi) in enumerate(brs):
    a=np.floor((lo[:2]-R)/2).astype(int);b=np.floor((hi[:2]+R)/2).astype(int)
    for k in itertools.product(*(range(a[j],b[j]+1) for j in range(2))):bbins[k].append(i)
def query(o,d,L,up_only=False):
    o=np.asarray(o);d=np.asarray(d);end=o+d*L;a=np.minimum(o,end)-.001;b=np.maximum(o,end)+.001
    c=np.floor(a[:2]/2).astype(int);e=np.floor(b[:2]/2).astype(int)
    ids=[tbins[k] for k in itertools.product(*(range(c[j],e[j]+1) for j in range(2))) if k in tbins]
    if not ids:return np.empty(0)
    ids=np.unique(np.concatenate(ids));mask=np.all(thi[ids]>=a,1)&np.all(tlo[ids]<=b,1)
    if up_only:mask &= floormask[ids]
    q=T[ids[mask]]
    if not len(q):return np.empty(0)
    a=q[:,0];u=q[:,1]-a;v=q[:,2]-a;p=np.cross(d,v);det=np.sum(u*p,1);good=abs(det)>1e-11
    inv=np.divide(1.,det,out=np.zeros_like(det),where=good);z=o-a;aa=np.sum(z*p,1)*inv;w=np.cross(z,u);bb=np.sum(w*d,1)*inv;ss=np.sum(v*w,1)*inv
    return ss[good&(aa>=-1e-6)&(bb>=-1e-6)&(aa+bb<=1+1e-6)&(ss>=-.001)&(ss<=L+.001)]
def floor_at(p):
    hit=query(np.array(p)+[0,0,.24],[0,0,-1],.48,True)
    if not len(hit):return None
    h=p[2]+.24-hit
    # At a raised adapter overlap, choosing the closest old floor
    # incorrectly places feet below the new deck and reports its top as
    # a head obstacle. For R3 choose the highest reachable support in
    # the same bounded step window; still enforce exact brush and sweep.
    if R3_LIFT and any(all(r['boundsENH']['min'][j]-.00001<=p[j]<=r['boundsENH']['max'][j]+.00001 for j in range(2)) for r in globals().get('adapters',[])):
        return float(h.max())
    return float(h[np.argmin(abs(h-p[2]))])
def brush_clear(p):
    c=np.array(p)+[0,0,H/2+.025]
    for i in bbins.get(tuple(np.floor(c[:2]/2).astype(int)),[]):
        bid,q,lo,hi=brs[i]
        if np.any(c<lo-[R,R,H/2]) or np.any(c>hi+[R,R,H/2]):continue
        if np.all(q[:,:3]@c<=expanded(q)+1e-5):return False
    return True
def edge_check(a,b):
    p,q=P[a],P[b];dx=q-p;L=np.linalg.norm(dx[:2]);steps=max(1,math.ceil(L/.085));out=[]
    for i in range(steps+1):
        v=p+dx*i/steps;h=floor_at(v)
        if h is None:return None
        v[2]=h
        if not brush_clear(v):return None
        # Whole footprint support, clearance at 5 offsets. Conservative
        # floor relief <=22cm; no step through closed source door.
        for e,n in [(0,0),(-R,0),(R,0),(0,-R),(0,R)]:
            z=v+[e,n,0];f=floor_at(z)
            if f is None or abs(f-h)>.22:return None
            if len(query([z[0],z[1],max(f,h)+.035],[0,0,1],H-.035)):return None
        if out and abs(v[2]-out[-1][2])>.22:return None
        out.append(v.copy())
    for p,q in zip(out,out[1:]):
        dx=q-p;L=np.linalg.norm(dx)
        if L<1e-8:continue
        side=np.array([-dx[1],dx[0],0]);side/=max(np.linalg.norm(side),1e-9)
        for o in [-R,0,R]:
            for h in [.22,.95,1.7]:
                if len(query(p+side*o+[0,0,h],dx/L,L)):return None
    return out
if R3_SURVEY:
    # Seek an additive lift at the REAL open upper ledge adjacent to the
    # lower hangar, without removing original solids or visual triangles.
    # Prior ramp crossed a guard/pipe. Here the upper docking plate and
    # car must fit an uninterrupted swept vertical prism.
    loid=int(labels[anchors['hangar']])
    low=P[components[loid]];up=P[(abs(P[:,2])<.10)&(P[:,0]>=43)&(P[:,1]>=-6)&(P[:,1]<=14)]
    tree=cKDTree(up)
    delta,nearest=tree.query(low,k=1)
    rows=[]
    def standing(q,check_floor=False,radius=.28):
        q=np.asarray(q,float)
        if not brush_clear(q):return False
        for dx,dy in [(0,0),(-radius,0),(radius,0),(0,-radius),(0,radius)]:
            z=q+[dx,dy,0]
            if check_floor:
                f=floor_at(z)
                if f is None or abs(f-q[2])>.10:return False
            if len(query(z+[0,0,.035],[0,0,1],H-.035)):return False
        return True
    # Prefer low node adjacent to upper deck, >=0.65m from upper floor.
    candidates=np.flatnonzero((delta>.65)&(delta<4.2)&(abs(low[:,2]+2)<.08))
    # Retest only previously measured six clear vertical prisms,
    # rather than enumerate the entire lattice a second time.
    prior={(80.5,2.5),(80.5,2.0),(64.5,1.0),(82.,1.0),(65.,1.0),(81.5,1.0)}
    candidates=[k for k in candidates if tuple(low[k,:2]) in prior]
    tested=0
    for k in candidates:
        q=low[k].copy();q[2]=-2
        if (round(q[0]*4)%2 or round(q[1]*4)%2):continue
        tested+=1
        # Car at low stop must be in clear volume, and the car footprint
        # must not intersect a source floor/ceiling anywhere in travel.
        if not standing(q,True):continue
        top=q.copy();top[2]=0
        ok=True
        for h in np.linspace(-2,0,17):
            for e,n in [(0,0),(-.6,-.6),(-.6,.6),(.6,-.6),(.6,.6),(-.6,0),(.6,0),(0,-.6),(0,.6)]:
                v=np.array([q[0]+e,q[1]+n,h])
                if not standing(v,False,.04):ok=False;break
                if h> -1.96 and len(query(v+[0,0,.004],[0,0,-1],.12)):ok=False;break
            if not ok:break
        if not ok:continue
        # Seek a true full-footprint upper landing, not a lattice node
        # right on the upper catwalk's narrow outer rim.
        for j in sorted(tree.query_ball_point(top,4.0),key=lambda j:np.linalg.norm(up[j]-top))[:80]:
            a=up[j].copy();L=float(np.linalg.norm(top-a))
            if not 1.0<=L<=4.0 or not standing(a,True):continue
            dv=top-a
            side=np.array([-dv[1],dv[0],0])/max(L,1e-8)
            # An actual 1.2m plate, including lateral clearance.
            if any(not standing(a+dv*t,False) for t in np.linspace(0,1,max(2,int(L/.12)))):continue
            if any(len(query(a+dv*t+side*s+[0,0,.065],[0,0,1],1.15)) for t in np.linspace(0,1,max(2,int(L/.12))) for s in [-.56,.56]):continue
            if any(len(query(a+side*s+[0,0,h],dv/L,L)) for s in [-.28,0,.28] for h in [.22,.95,1.7]):continue
            rows.append({'upper':a.tolist(),'carLow':q.tolist(),'carHigh':top.tolist(),'distance':L,'carWidth':1.2,'sourcePrism':'clear sampled; actual full foot support at source upper stop'})
            break
        if len(rows)>=6:break
    print('R3 lift survey',tested,'tested',json.dumps(rows),flush=True)
    dump(SP/'hangar-lift-survey-r3-tight.json',{'sourceBspSha256':idx['bspSha256'],'tested':tested,'candidates':rows,'status':'survey only; no new platform or permission'})
    sys.exit(0)
# A* initially on cheap brush-clear floor lattice, then lazy validate each
# edge. Invalid edges are permanently blacklisted and replan, rather than
# accept a route based on a proxy.
bad=set();checked={};bad_examples=[]
def astar(start,end):
    if start is None or end is None:return None,0
    queue=[(float(np.linalg.norm(P[start]-P[end])),0.,start)];cost={start:0.};parent={};pop=0
    while queue:
        _,g,a=heapq.heappop(queue)
        if g>cost[a]+1e-8:continue
        pop+=1
        if a==end:
            path=[a]
            while a!=start:a=parent[a];path.append(a)
            return path[::-1],pop
        for j in neighbors(a):
            k=(min(a,j),max(a,j))
            if k in bad:continue
            ng=g+float(np.linalg.norm(P[a]-P[j]))
            if ng>=cost.get(j,float('inf'))-1e-8:continue
            cost[j]=ng;parent[j]=a;heapq.heappush(queue,(ng+float(np.linalg.norm(P[j]-P[end])),ng,j))
    return None,pop
# Survey actual candidate interfaces along their measured nearest approaches.
# Preserve both open pose and invisible original brush IDs as evidence.
surveys=[]
for label,a,b in [('airlock-central',[-11,-10,0],[-8,-10,0]),('plant-central',[32,-29.5,0],[33.6,-29.5,.375]),('hangar-upper',[51,0,0],[54,0,-2])]:
    path=np.linspace(a,b,31);rows=[]
    for p in path:
        e,n,h=p;hits=query([e,n,h+1.0],[0,0,-1],3.0,True)
        hs=sorted(set(round(float(h+1-x),4) for x in hits),reverse=True)
        blocked=[]
        for j in bbins.get(tuple(np.floor(p[:2]/2).astype(int)),[]):
            bid,q,lo,hi=brs[j]
            c=p+[0,0,H/2+.025]
            if np.any(c<lo-[R,R,H/2]) or np.any(c>hi+[R,R,H/2]):continue
            if np.all(q[:,:3]@c<=expanded(q)+1e-5):blocked.append(int(bid))
        rows.append({'p':p.tolist(),'floorHeights':hs,'blockingBrushIds':blocked})
    surveys.append({'id':label,'rows':rows})
    print('interface',label,[(r['p'],r['floorHeights'],r['blockingBrushIds']) for r in rows[::3]],flush=True)
# Adapt only the measured short portal seams. Source solid brushes,
# door travel and all original render triangles remain unchanged.
adapters=[];links_exact=[];extra_edges=defaultdict(list)
if ADAPT:
    pub=ROOT/'public/models/world-v4/space/usstremor-v1/upper-adapters-v1';pub.mkdir(exist_ok=True)
    r2pub=pub.with_name('upper-adapters-r2');r2pub.mkdir(exist_ok=True) if R2 else None
    old_adapter_records={a['id']:a for a in read(SP/'upper-route-adapted.json')['adapters']} if R2 else {}
    def build_adapter(id,e0,e1,n0,n1,h0,h1,thickness,state,axis='E'):
        if R2 and id in old_adapter_records:
            r=old_adapter_records[id];f=ROOT/'public'/r['uri'].lstrip('/');assert hashlib.sha256(f.read_bytes()).hexdigest()==r['sha256']
            adapters.append(r);return enh(trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh().triangles)
        vertices=np.array([[e0,n0,h0],[e1,n0,h1],[e1,n1,h1],[e0,n1,h0]] if axis=='E' else [[e0,n0,h0],[e1,n0,h0],[e1,n1,h1],[e0,n1,h1]])
        low=vertices-[0,0,thickness]
        vv=np.concatenate([vertices,low])
        faces=np.array([[0,1,2],[0,2,3],[4,6,5],[4,7,6],[0,4,5],[0,5,1],[1,5,6],[1,6,2],[2,6,7],[2,7,3],[3,7,4],[3,4,0]])
        m=trimesh.Trimesh(vertices=pc(vv),faces=faces,process=False)
        m.fix_normals();m.visual.face_colors=np.tile([144,157,165,255],(len(m.faces),1))
        file=(r2pub if R2 else pub)/(id+'.glb');file.write_bytes(m.export(file_type='glb'))
        r={'id':id,'uri':'/'+file.relative_to(ROOT/'public').as_posix(),'sha256':hashlib.sha256(file.read_bytes()).hexdigest(),'bytes':file.stat().st_size,'boundsENH':{'min':vv.min(0).tolist(),'max':vv.max(0).tolist()},'supportVerticesENH':vertices.tolist(),'supportTriangles':[[0,1,2],[0,2,3]],'state':state}
        adapters.append(r);return enh(m.triangles)
    extra=[]
    extra.append(build_adapter('airlock-sill',-10.15,-8.85,-11.2,-8.8,.155,.155,.06,'deployed only at group 00 fully-open stop; retract before any door motion; no runtime authority'))
    extra.append(build_adapter('plant-entry-ramp',39.3,40.7,-29.25,-27.95,.405,.008,.06,'fixed candidate only; source plant wall and floor retained',axis='N'))
    extra.append(build_adapter('plant-entry-landing',39.3,40.7,-30.75,-29.25,.405,.405,.06,'fixed candidate landing overlaps original planting-bed curb',axis='N'))
    if R2:
        # Short bridge over the original central service trench, separate
        # physical deck. No source brush or obstacle is removed.
        extra.append(build_adapter('central-trench-bridge',10.1,17.9,24.0,26.0,.04,.04,.12,'fixed candidate; original trench retained'))
        extra.append(build_adapter('hangar-door-sill',42.55,43.95,3.0,5.0,.155,.155,.06,'group 10 fully open before deploy; stow before motion'))
        # Hangar lower deck is 2m below the upper ledge. A real wide
        # descending ramp begins beyond the original solid ledge.
        if not R3_LIFT:
            extra.append(build_adapter('hangar-ramp-lip',51.4,52.8,-1.05,1.05,.035,.035,.16,'fixed upper approach, source ledge retained'))
            extra.append(build_adapter('hangar-descent',52.8,60.8,-1.05,1.05,.035,-1.98,.16,'fixed ramp, candidate only'))
    # Re-index exact adapter meshes into the same geometry queries. Source
    # brush solids still apply; no collision suppression.
    old_len=len(T);new=np.concatenate(extra);T=np.concatenate([T,new])
    nt=np.cross(new[:,1]-new[:,0],new[:,2]-new[:,0]);nl=np.linalg.norm(nt,axis=1)
    floormask=np.concatenate([floormask,(nt[:,2]>=.7*nl)&(nl>1e-10)])
    tlo=T.min(1);thi=T.max(1)
    addbins=defaultdict(list)
    for i in range(old_len,len(T)):
        a=np.floor(tlo[i,:2]/2).astype(int);b=np.floor(thi[i,:2]/2).astype(int)
        for k in itertools.product(*(range(a[j],b[j]+1) for j in range(2))):addbins[k].append(i)
    for k,v in addbins.items():tbins[k]=np.unique(np.r_[tbins.get(k,np.empty(0,int)),v]).astype(int)
    def nearest_node(p):
        d=np.linalg.norm(P-np.asarray(p),axis=1);j=int(np.argmin(d));assert d[j]<.20,(p,P[j])
        return j
    def top_at(e,n,expected):
        o=np.array([e,n,expected+.23]);h=query(o,[0,0,-1],.46,True)
        return float(o[2]-h.min()) if len(h) else None
    def certify(id,a,b,guide):
        start=nearest_node(a);end=nearest_node(b)
        pts=[]
        for p,q in zip(guide,guide[1:]):
            p,q=np.array(p,float),np.array(q,float);count=max(1,math.ceil(np.linalg.norm((q-p)[:2])/.06))
            pts.extend([p+(q-p)*i/count for i in range(count)])
        pts.append(np.array(guide[-1],float));foot=[];fail=[]
        for p in pts:
            h=top_at(*p)
            if h is None:fail.append({'p':p.tolist(),'reason':'no center support'});continue
            v=p.copy();v[2]=h;foot.append(v)
            if not brush_clear(v):fail.append({'p':v.tolist(),'reason':'source brush'})
            for dx,dy in [(0,0),(-R,0),(R,0),(0,-R),(0,R)]:
                f=top_at(v[0]+dx,v[1]+dy,h)
                if f is None or abs(f-h)>.22:fail.append({'p':v.tolist(),'reason':'footprint support','offset':[dx,dy],'height':f});continue
                if len(query([v[0]+dx,v[1]+dy,max(f,h)+.035],[0,0,1],H-.035)):fail.append({'p':v.tolist(),'reason':'head clearance','offset':[dx,dy]})
        sweeps=0
        for p,q in zip(foot,foot[1:]):
            dx=q-p;L=np.linalg.norm(dx)
            if abs(dx[2])>.22:fail.append({'p':p.tolist(),'reason':'step','rise':float(dx[2])})
            if L<1e-8:continue
            side=np.array([-dx[1],dx[0],0]);side/=max(np.linalg.norm(side),1e-9)
            for o in [-R,0,R]:
                for h in [.22,.95,1.7]:
                    sweeps+=1
                    if len(query(p+side*o+[0,0,h],dx/L,L)):fail.append({'p':p.tolist(),'reason':'mesh sweep','offset':o,'height':h})
        rec={'id':id,'fromNode':P[start].tolist(),'toNode':P[end].tolist(),'sampleCount':len(foot),'supportProbes':5*len(foot),'sweepRays':sweeps,'failureCount':len(fail),'failureExamples':fail[:12],'status':'blocked'}
        if not fail and len(foot)==len(pts):
            path=np.array(foot);rec.update(status='offline-adapter-witness',samples=path.tolist(),distanceMetres=float(np.linalg.norm(np.diff(path,axis=0),axis=1).sum()),maxRise=float(np.max(abs(np.diff(path[:,2])))))
            k=(min(start,end),max(start,end));checked[k]=path if start==k[0] else path[::-1];extra_edges[start].append(end);extra_edges[end].append(start)
        links_exact.append(rec);print('adapter',id,rec['status'],rec['failureCount'],rec['failureExamples'][:4],flush=True)
    certify('airlock-sill',[-10.5,-10,0],[-8.5,-10,0],[[-10.5,-10,0],[-10.15,-10,.155],[-8.85,-10,.155],[-8.5,-10,0]])
    certify('plant-entry-ramp',[40,-27.75,0],[40,-31,.40],[[40,-27.75,0],[40,-27.95,.008],[40,-29.25,.405],[40,-30.75,.405],[40,-31,.40]])
    anchors['central']=nearest_node([0,-10,0])
    if R2:
        certify('central-trench-bridge',[10.25,25,0],[17.75,25,0],[[10.25,25,0],[17.75,25,0]])
        certify('hangar-door-sill',[42.5,4,0],[44,4,0],[[42.5,4,0],[42.55,4,.155],[43.95,4,.155],[44,4,0]])
        if not R3_LIFT:
            certify('hangar-descent',[51.5,0,0],[61,-.25,-2],[[51.5,0,.035],[52.8,0,.035],[60.8,0,-1.98],[61,-.25,-2]])
        else:
            anchors['lift-upper']=nearest_node([82.25,4,0] if R3_LIFT_B else [64.5,3.75,0])
            anchors['lift-lower']=nearest_node([80.5,2.5,-2] if R3_LIFT_B else [64.5,1,-2])
    # Permit only verified adapter edges, rather than modifying the
    # original search lattice or granting jump/teleport.
    original_neighbors=neighbors
    def neighbors(i):
        yield from original_neighbors(i)
        yield from extra_edges.get(i,[])
results=[]
for a,b in ([('airlock','lift-upper'),('lift-lower','hangar')] if R3_LIFT else [('airlock','central'),('airlock','plant'),('plant','hangar')] if ADAPT else [('airlock','plant'),('plant','hangar')]):
    tries=0;found=None;expanded_nodes=0
    while tries<30:
        tries+=1;path,pops=astar(anchors[a],anchors[b]);expanded_nodes+=pops
        if path is None:break
        out=[];fail=0
        for i,j in zip(path,path[1:]):
            k=(min(i,j),max(i,j))
            if k not in checked:checked[k]=edge_check(k[0],k[1])
            x=checked[k]
            if x is None:
                if k not in bad:bad_examples.append({'a':P[k[0]].tolist(),'b':P[k[1]].tolist()})
                bad.add(k);fail+=1;continue
            out.extend((x if i==k[0] else x[::-1])[:-1])
        print(a,b,'attempt',tries,'nodes',len(path),'failed edges',fail,'blacklisted',len(bad),flush=True)
        if not fail:
            out.append(P[path[-1]].copy());found=np.array(out);break
    rec={'from':a,'to':b,'attempts':tries,'searchNodes':expanded_nodes,'status':'unverified-no-exact-route'}
    if found is not None:
        rec.update(status='offline-actual-mesh-brush-witness',distanceMetres=float(np.linalg.norm(np.diff(found,axis=0),axis=1).sum()),samples=found.tolist(),sampleCount=len(found))
    results.append(rec);print(a,b,rec['status'],rec.get('distanceMetres'),flush=True)
dump(SP/('hangar-lift-r3-b-routes.json' if R3_LIFT_B else 'hangar-lift-r3-routes.json' if R3_LIFT else 'upper-route-r2.json' if R2 else 'upper-route-adapted.json' if ADAPT else 'upper-route-search.json'),{'sourceBspSha256':idx['bspSha256'],'latticeSpacing':S,'radius':R,'height':H,'sourceMeshes':sources,'clearLatticeNodes':len(P),'anchors':{k:None if i is None else P[i].tolist() for k,i in anchors.items()},'routes':results,'blockedEdges':len(bad),'blockedEdgeExamples':bad_examples[:250],'componentDiagnostics':diagnostics,'nearestComponentGaps':gaps,'substantialComponents':large_records,'adjacentComponentPairs':links,'interfaceSurveys':surveys,'adapters':adapters,'adaptedInterfaces':links_exact,'state':'offline candidate; no controller/authority'})
