"""Derive actual offline room/PVS, collision cells, and source-route evidence.
Uses pinned author BSP and converted model records. No new runtime, no new
network domain, no legacy Weiyang entry and no borrowed gameplay code.
"""
from pathlib import Path
from collections import defaultdict
from functools import lru_cache
import numpy as np
import zipfile,struct,json,math,hashlib,itertools,heapq,sys
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/usstremor-v1'
OUT=SRC/'spatial-v1';OUT.mkdir(exist_ok=True)
PKG=ROOT/'.evidence/v4-sources/map-usstremor_1.1.dpk'
def load(p):return json.loads(p.read_text(encoding='utf8'))
def dump(p,x):p.write_text(json.dumps(x,indent=2,allow_nan=False)+'\n',encoding='utf8')
def sha(b):return hashlib.sha256(b).hexdigest()
index=load(SRC/'index.json');collision=load(SRC/'collision.json')
b=zipfile.ZipFile(PKG).read('maps/usstremor.bsp')
assert sha(b)==index['bspSha256']
def lump(i):
    o,n=struct.unpack_from('<ii',b,8+8*i);return b[o:o+n]
planes=np.array(collision['planes'],np.float64)
nodes=np.frombuffer(lump(3),dtype='<i4').reshape(-1,9)
leaves=np.frombuffer(lump(4),dtype='<i4').reshape(-1,12)
leaf_faces=np.frombuffer(lump(5),dtype='<i4')
leaf_brushes=np.frombuffer(lump(6),dtype='<i4')
vis=lump(16);clusters,stride=struct.unpack_from('<ii',vis);assert (clusters,stride)==(1817,232)
raw=np.frombuffer(vis[8:],dtype=np.uint8).reshape(clusters,stride)
pvs=np.unpackbits(raw,axis=1,bitorder='little')[:,:clusters].astype(bool)
def leaf_at(p):
    i=0;p=np.asarray(p)
    while i>=0:
        node=nodes[i];plane=planes[node[0]]
        i=int(node[1] if np.dot(plane[:3],p)>=plane[3] else node[2])
    return -i-1
def cluster_at(p):
    leaf=leaf_at(p)
    return -1 if leaf==0 else int(leaves[leaf,0])
chunks=index['staticChunks'];cell_ids=[c['id'] for c in chunks]
face_cell={f:i for i,c in enumerate(chunks) for f in c['sourceFaceIds']}
assert len(face_cell)==sum(len(c['sourceFaceIds']) for c in chunks)
cluster_cells=np.zeros((clusters,len(chunks)),np.uint8)
leaf_records=[]
for i,l in enumerate(leaves):
    cluster=int(l[0]);f0,n=map(int,l[8:10]);b0,nb=map(int,l[10:12])
    assert f0>=0 and f0+n<=len(leaf_faces) and b0>=0 and b0+nb<=len(leaf_brushes)
    ids=sorted({face_cell[int(f)] for f in leaf_faces[f0:f0+n] if int(f) in face_cell})
    if 0<=cluster<clusters:
        cluster_cells[cluster,ids]=1
    leaf_records.append({'leaf':i,'cluster':cluster,'area':int(l[1]),'visualCells':ids})
# Map exact original PVS to actual converted visual cells. Self visibility
# retained. Potentially visible is conservative: never a collision decision.
vis_cells=(pvs.astype(np.int32)@cluster_cells.astype(np.int32)>0)|cluster_cells.astype(bool)
packed=np.packbits(vis_cells,axis=1,bitorder='little').tobytes()
(OUT/'cluster-visual-cells.bin').write_bytes(packed)
# Each node is a reference into ORIGINAL shared convex-plane table. Leaf
# bounds are metadata; do not substitute these AABBs for actual support.
dump(OUT/'bsp-leaf-lookup.json',{'planeSource':'../collision.json','nodeFormat':['plane','positiveChild','negativeChild'],
   'nodes':nodes[:,:3].tolist(),'leafFormat':['cluster','area','visualCellIndices'],
   'leaves':[[x['cluster'],x['area'],x['visualCells']] for x in leaf_records],'negativeChildEncoding':'leaf = -child - 1','sourceBspSha256':index['bspSha256']})

# Original convex brush planes have all 6 axial bounds. Keep exact planes
# in the existing collision.json and emit only integer index references.
def brush_bounds(q):
    lo=np.full(3,-np.inf);hi=np.full(3,np.inf)
    for n,d in zip(q[:,:3],q[:,3]):
        ax=int(np.argmax(np.abs(n)))
        if abs(abs(n[ax])-1)<1e-6 and np.linalg.norm(np.delete(n,ax))<1e-6:
            if n[ax]>0:hi[ax]=min(hi[ax],d)
            else:lo[ax]=max(lo[ax],-d)
    assert np.isfinite(lo).all() and np.isfinite(hi).all() and np.all(hi>=lo-1e-6)
    return lo,hi
world=collision['models'][0]['brushes']
cellsize=np.array([64.,64.,16.])
s_cells=defaultdict(list);brush_data=[]
for br in world:
    q=planes[br['planes']];lo,hi=brush_bounds(q)
    first=np.floor((lo-.001)/cellsize).astype(int);last=np.floor((hi+.001)/cellsize).astype(int)
    for c in itertools.product(*(range(x,y+1) for x,y in zip(first,last))):
        s_cells[c].append(br['brush'])
    brush_data.append((br['brush'],q,lo,hi,True))
dump(OUT/'support-cells.json',{'frame':'source ENH metres (1/32 source unit)','planeTable':'../collision.json',
   'cellSizeENH':cellsize.tolist(),'cells':[{'cell':[int(v) for v in c],'brushIds':sorted(ids)} for c,ids in sorted(s_cells.items())],
   'query':'union neighbor cell brush IDs then evaluate exact convex halfspaces; no AABB floor or support','notMounted':True})
# Source dynamics: convert original angle/lip model extent to candidate slide.
# Opening is a geometry pose, not permission. Preserve grouping and real
# separate model brushes (including the two invisible blockers).
by_model={m['model']:m for m in collision['models']}
doors=[];lift=None
for m in index['dynamicModels']:
    model=m['model'];src=m['sourceMove'];kind=m['entityClass']
    lo=np.array(m['sourceModelBounds']['min']);hi=np.array(m['sourceModelBounds']['max'])
    if kind=='func_door':
        a=float(src.get('angle',0));v=np.array([0.,0.,1.]) if a==-1 else np.array([0.,0.,-1.]) if a==-2 else np.array([math.cos(math.radians(a)),math.sin(math.radians(a)),0.])
        v[np.abs(v)<1e-8]=0
        lip=float(src.get('lip',8))/32
        travel=max(0,np.dot(np.abs(v),hi-lo)-lip);delta=v*travel
        door={'model':model,'visualAsset':m['asset']['id'] if m['asset'] else None,'brushIds':[r['brush'] for r in by_model[model]['brushes']],
          'sourceGroup':src.get('group',src.get('targetname')),'closedPlacementENH':m['placementENH'],'openOffsetENH':delta.tolist(),
          'openPlacementENH':(np.array(m['placementENH'])+delta).tolist(),'travelMetres':travel,'sourceSpeedMetresPerSecond':float(src['speed'])/32 if 'speed' in src else None,
          'closedBounds':{'min':lo.tolist(),'max':hi.tolist()},'openBounds':{'min':(lo+delta).tolist(),'max':(hi+delta).tolist()},'authority':'not bound; source candidate only'}
        doors.append(door)
        # Candidate open geometry stays solid. Never remove door collision to
        # fabricate an open passage. Source door brush planes are absolute.
        for br in by_model[model]['brushes']:
            q=planes[br['planes']].copy();q[:,3]+=q[:,:3]@delta
            low,high=brush_bounds(q);brush_data.append((br['brush'],q,low,high,False))
    elif kind=='func_button':
        for br in by_model[model]['brushes']:
            q=planes[br['planes']].copy();low,high=brush_bounds(q)
            brush_data.append((br['brush'],q,low,high,False))
    elif kind=='func_train':
        lift={'model':model,'assetId':m['asset']['id'],'initialPlacementENH':m['placementENH'],'sourceBoundsLocal':m['sourceModelBounds'],
         'brushIds':[r['brush'] for r in by_model[model]['brushes']],'sourcePath':index['sourceCargoLiftPath'],
         'sourceSpeedMetresPerSecond':float(src['speed'])/32,'state':'unmounted; not route support or an accepted passenger lift'}
dump(OUT/'dynamic-geometry.json',{'doors':doors,'cargoLift':lift,'noRuntime':True,'openFormula':'axis from source angle; bounds extent along axis minus lip (source units / 32); validate actual dynamic motion in A/B'})
# Budget map; include cells whose original *whole-face* bounds reach another
# cell, conservatively prewarm neighbors, keep shared lights once.
cell_records=[]
for i,c in enumerate(chunks):
    p=ROOT/'public'/c['uri'].lstrip('/');data=p.read_bytes();d=json.loads(data[20:20+struct.unpack_from('<I',data,12)[0]])
    origin=np.array(c['originENH']);lo=origin+np.array(c['boundsENH']['min']);hi=origin+np.array(c['boundsENH']['max'])
    cs=np.array(c['cell']);neighbors=[n['id'] for n in chunks if n['id']!=c['id'] and np.max(np.abs(np.array(n['cell'])-cs))<=1]
    support_ids=[list(k) for k in sorted(s_cells) if np.all((np.array(k)+1)*cellsize>=lo-.001) and np.all(np.array(k)*cellsize<=hi+.001)]
    lm=sorted({q['extras']['sourceLightmap'] for mesh in d['meshes'] for q in mesh['primitives'] if q['extras']['sourceLightmap']>=0})
    cell_records.append({'id':c['id'],'cell':c['cell'],'uri':c['uri'],'sourceFaces':len(c['sourceFaceIds']),
      'sourceWorldBounds':{'min':lo.tolist(),'max':hi.tolist()},'geometryBytes':d['buffers'][0]['byteLength'],'downloadBytes':c['bytes'],'triangles':c['triangles'],
      'lightmapIds':lm,'supportCells':support_ids,'predictiveNeighborCells':neighbors})
dump(OUT/'index.json',{'sourceBspSha256':index['bspSha256'],'sourcePvsSha256':sha(vis),'clusterCount':clusters,
  'sourceLeafCount':len(leaves),'sourceNodeCount':len(nodes),'staticCells':cell_records,'sourceVisualCellOrder':cell_ids,
  'pvsBitset':{'file':'cluster-visual-cells.bin','sha256':sha(packed),'rows':clusters,'bytesPerRow':math.ceil(len(chunks)/8),'bitOrder':'little-endian bits; bit i maps staticCells[i]'},
  'sourceSupportCells':len(s_cells),'sourceDynamicModels':len(doors)+3,'sourceDoorCount':len(doors),'collision':'../collision.json',
  'V':'original PVS mapped to 40 cells, advisory not authority; include nearby/dynamic/shared deps',
  'S':'real source brushes, independent cell index, dynamic pose offsets; no new support rules in runtime',
  'P':'neighbor cells + route graph; prewarm source/target together',
  'N':'none until canonical accepted Weiyang integration','routeArtifacts':{'rawBrushWitness':'routes.json','rawClipMismatch':'visible-floor-report.json','machineDeckSupport':'machine-deck-support.json','machineDeckRoutes':'machine-deck-routes.json'},'state':'offline source-frame candidate'})
print('Tremor spatial:',clusters,'clusters,',len(leaves),'leaves,',len(s_cells),'support cells,',len(doors),'door candidates,',len(packed),'PVS bytes',flush=True)
# Offline route probes. Each candidate comes from a real static brush top,
# not visual geometry or a fake flat sample. Conservative expanded halfspace
# checks for radius 0.28m, height 1.8m; 2.5cm floor contact tolerance.
R=.28;HEIGHT=1.8
maxp=max(len(q) for _,q,*_ in brush_data)
B=len(brush_data);Q=np.zeros((B,maxp,4));Q[:,:,3]=1e6
LOW=[];HIGH=[];IS_WORLD=[]
for i,(_,q,lo,hi,is_world) in enumerate(brush_data):
    Q[i,:len(q)]=q;LOW.append(lo);HIGH.append(hi);IS_WORLD.append(is_world)
LOW=np.array(LOW);HIGH=np.array(HIGH);IS_WORLD=np.array(IS_WORLD)
expanded=Q[:,:,3]+R*np.linalg.norm(Q[:,:,:2],axis=2)+(HEIGHT/2)*np.abs(Q[:,:,2])
# 4m horizontal bins from exact axial bounds, with capsule margin.
bins=defaultdict(list)
for i,(lo,hi) in enumerate(zip(LOW,HIGH)):
    for e in range(math.floor((lo[0]-R)/4),math.floor((hi[0]+R)/4)+1):
        for n in range(math.floor((lo[1]-R)/4),math.floor((hi[1]+R)/4)+1):bins[e,n].append(i)
bins={k:np.array(v,int) for k,v in bins.items()}
@lru_cache(maxsize=300000)
def query(e,n):
    ids=bins.get((math.floor(e/4),math.floor(n/4)))
    if ids is None:return ()
    mask=(LOW[ids,0]-R<=e)&(HIGH[ids,0]+R>=e)&(LOW[ids,1]-R<=n)&(HIGH[ids,1]+R>=n)
    ids=ids[mask]
    if not len(ids):return ()
    q=Q[ids];horiz=q[:,:,0]*e+q[:,:,1]*n
    vert=q[:,:,2];delta=q[:,:,3]-horiz
    with np.errstate(divide='ignore',invalid='ignore'):
        upper=np.min(np.where(vert>1e-8,delta/vert,np.inf),axis=1)
        lower=np.max(np.where(vert<-1e-8,delta/vert,-np.inf),axis=1)
    valid=IS_WORLD[ids]&~np.any((np.abs(vert)<=1e-8)&(delta<-.0001),axis=1)&(upper>=lower-.0001)&(upper>=-22)&(upper<=10)
    result=[]
    # exact top plane with normal having at least 0.7 up component; steep
    # surfaces are not supports. For allowed stair treads use actual rise.
    for k in np.flatnonzero(valid):
        h=float(upper[k])
        if any(abs(h-r[0])<.001 for r in result):continue
        candidates=np.flatnonzero((vert[k]>1e-8)&(np.abs(delta[k]-vert[k]*h)<.001))
        if not len(candidates) or max(vert[k,candidates])<.7:continue
        center=h+HEIGHT/2+.025
        active=(LOW[ids,2]-HEIGHT<=center)&(HIGH[ids,2]+HEIGHT>=center)
        # Expanded halfspaces are a conservative intersection approximation:
        # reject possible collision rather than allow narrow corner clipping.
        inside=np.all(horiz+vert*center<=expanded[ids]+1e-5,axis=1)&active
        if np.any(inside):continue
        c=cluster_at([e,n,h+.95])
        if c<0 or cluster_at([e,n,h+1.72])<0:continue
        result.append((round(h,5),int(brush_data[ids[k]][0]),c))
    return tuple(sorted(result))
def sample(e,n):return query(round(float(e),4),round(float(n),4))
STEP=.75
def safe_anchor(label,origin,near_h):
    e,n,h=origin;candidates=[]
    for i in range(round(e/STEP)-3,round(e/STEP)+4):
        for j in range(round(n/STEP)-3,round(n/STEP)+4):
            ep,np_=i*STEP,j*STEP
            for y,br,c in sample(ep,np_):
                if abs(y-near_h)>3:continue
                distance=math.hypot(ep-e,np_-n)+2*abs(y-near_h)
                candidates.append((distance,(i,j,y),br,c))
    return min(candidates,default=None)
def edge(a,b):
    x,y,h=a[0]*STEP,a[1]*STEP,a[2];ex,ny,eh=b[0]*STEP,b[1]*STEP,b[2]
    L=math.hypot(ex-x,ny-y);count=math.ceil(L/.15)
    result=[]
    for k in range(1,count+1):
        t=k/count;e=x+(ex-x)*t;n=y+(ny-y)*t
        if k==count:
            r=next((r for r in sample(e,n) if abs(r[0]-eh)<.001),None)
        else:
            allowed=[r for r in sample(e,n) if -.22<=r[0]-h<=.22]
            r=min(allowed,key=lambda r:abs(r[0]-(a[2]+(eh-a[2])*t)),default=None)
        if r is None or abs(r[0]-h)>.221:return None
        h=r[0];result.append([round(e,4),round(n,4),h,r[1],r[2]])
    return result
def route(start,end,max_nodes=20000):
    # Grid is a search aid, not authority. Every accepted edge is re-probed
    # at <=15cm intervals using real planes and conservative capsule margin.
    def heuristic(a):return math.hypot((a[0]-end[0])*STEP,(a[1]-end[1])*STEP)+abs(a[2]-end[2])
    queue=[(heuristic(start),0,start)];cost={start:0.};parent={};steps={};popped=0
    min_e=min(start[0],end[0])-42;max_e=max(start[0],end[0])+42
    min_n=min(start[1],end[1])-42;max_n=max(start[1],end[1])+42
    while queue:
        f,g,a=heapq.heappop(queue)
        if g>cost[a]+1e-8:continue
        popped+=1
        if popped>max_nodes:break
        if a==end:
            chain=[a]
            while a!=start:a=parent[a];chain.append(a)
            chain.reverse()
            first=next(r for r in sample(start[0]*STEP,start[1]*STEP) if abs(r[0]-start[2])<.001)
            path=[[start[0]*STEP,start[1]*STEP,start[2],first[1],first[2]]]
            for k in chain[1:]:path.extend(steps[k])
            return path,popped
        for di,dj in [(1,0),(-1,0),(0,1),(0,-1),(1,1),(1,-1),(-1,1),(-1,-1)]:
            i,j=a[0]+di,a[1]+dj
            if not(min_e<=i<=max_e and min_n<=j<=max_n):continue
            for h,br,c in sample(i*STEP,j*STEP):
                if abs(h-a[2])>.78:continue
                nxt=(i,j,h);ng=g+STEP*math.hypot(di,dj)+abs(h-a[2])*.3
                if ng>=cost.get(nxt,math.inf)-1e-8:continue
                evidence=edge(a,nxt)
                if evidence is None:continue
                # Symmetric <=22cm vertical tolerance, reverse checked too.
                if edge(nxt,a) is None:continue
                cost[nxt]=ng;parent[nxt]=a;steps[nxt]=evidence;heapq.heappush(queue,(ng+heuristic(nxt),ng,nxt))
    return None,popped

locations=index['sourceLocations']
selected={'airlock':0,'hangar':0,'plant':0,'machine-entry':0,'machine-west':0,'machine-east':0,'machine-north':0}
refs={'airlock':next(x for x in locations if x['label']=='Air Lock'),'hangar':next(x for x in locations if x['label']=='Hangar'),'plant':next(x for x in locations if x['label']=='Plant Corridor'),
 'machine-entry':next(x for x in locations if x['label']=='Machine Core Entry'),
 'machine-west':next(x for x in locations if x['label']=='Machine Room' and abs(x['sourceENH'][0]-34.0625)<.1 and abs(x['sourceENH'][1]+36.625)<.1),
 'machine-east':next(x for x in locations if x['label']=='Machine Room' and abs(x['sourceENH'][0]-52.5)<.1),
 'machine-north':next(x for x in locations if x['label']=='Machine Room' and abs(x['sourceENH'][0]-34.0625)<.1 and abs(x['sourceENH'][1]+9.8125)<.1)}
anchors={}
for name,x in refs.items():
    anchor=safe_anchor(name,x['sourceENH'],x['sourceSolidBelow'])
    if anchor:
        _,a,br,c=anchor;selected[name]=a
        anchors[name]={'sourceMarker':x,'candidateFootENH':[a[0]*STEP,a[1]*STEP,a[2]],'brush':br,'cluster':c}
    else:anchors[name]={'sourceMarker':x,'candidateFootENH':None}
print('source anchor candidates',json.dumps(anchors),flush=True)
if '--anchors-only' in sys.argv:
    dump(OUT/'anchor-probes.json',anchors);sys.exit()
pairs=[('machine-entry','machine-west'),('machine-west','machine-east'),('machine-west','machine-north'),('airlock','plant'),('plant','hangar')]
results=[]
for s,t in pairs:
    if not selected[s] or not selected[t]:
        results.append({'from':s,'to':t,'status':'blocked-no-anchor'});continue
    path,n=route(selected[s],selected[t])
    if path is None:
        results.append({'from':s,'to':t,'status':'unverified-no-search-path','searchNodes':n});print('NO ROUTE',s,t,n,flush=True);continue
    dist=sum(math.dist(a[:3],b[:3]) for a,b in zip(path,path[1:]))
    rise=max(abs(a[2]-b[2]) for a,b in zip(path,path[1:]))
    rec={'from':s,'to':t,'status':'offline-brush-clearance-witness','distanceMetres':dist,'maxSubstepRise':rise,'searchNodes':n,'samples':path,'sourceClusters':sorted({p[4] for p in path})}
    results.append(rec);print('ROUTE',s,t,round(dist,3),len(path),'samples',n,'nodes, max rise',rise,flush=True)
dump(OUT/'routes.json',{'sourceBspSha256':index['bspSha256'],'radius':R,'height':HEIGHT,'maxSubstepMetres':.15,'maxStepRiseMetres':.22,'doorPose':'candidate open via actual translated source brushes; no lift support','anchors':anchors,'routes':results,'sampleFormat':['east','north','height','worldBrushId','bspCluster'],'state':'offline; visual floor and actual controller tests separate'})
print('completed',sum(r['status']=='offline-brush-clearance-witness' for r in results),'of',len(results),'route probes; cache',query.cache_info(),flush=True)
