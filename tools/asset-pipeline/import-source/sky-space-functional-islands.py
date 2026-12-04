"""Offline sky ecology/craft annexes, actual mesh and physical support data.
Reuses existing assets by stable ID. Does not install any engine, domain, or
authority. Must be considered together with residential-island-v1 bridge ports.
"""
from pathlib import Path
from copy import deepcopy
import json, math, hashlib, itertools, shutil
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/sky/functional-islands-v1'
PUB=ROOT/'public/models/world-v4/sky/functional-islands-v1'
BASE=ROOT/'assets-source/world-v4/sky/three-source-v1'
ECO=ROOT/'assets-source/world-v4/sky/ecology-v1'
CACHE=ROOT/'.evidence/v4-sources/vki-smithy'
H=750.
for p in [SRC,PUB,PUB/'smithy',SRC/'smithy']:p.mkdir(parents=True,exist_ok=True)
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def dump(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf-8')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def pc(p):return np.array([p[0],p[2],-p[1]],float)
def yawq(a):return [0,math.sin(a/2),0,math.cos(a/2)]
def rot(p,a):
    e,n,h=p;return np.array([e*math.cos(a)-n*math.sin(a),e*math.sin(a)+n*math.cos(a),h])
def bounds(scene):
    lo,hi=scene.bounds
    return {'min':[float(lo[0]),float(-hi[2]),float(lo[1])],'max':[float(hi[0]),float(-lo[2]),float(hi[1])]}
def box_bounds(lo,hi):return {'min':list(map(float,lo)),'max':list(map(float,hi))}
BASELINE='53992122f72afcbb0922f275f969bb5f4e229fbf'
VK='80e0952f6f2b52dcf292c7fbd32fc2be85f9eb01'
source=read(BASE/'prototypes.json')
assets={x['assetId']:x for x in source['assets']}
stats={}
def add_asset(id,files,cp,source_path,rev,lic,kind='fixed-static',support=False,anchors=(),deps=(),family='sky-storybook'):
    scenes=[trimesh.load(f,force='scene',process=False) for f in files]
    b=bounds(scenes[0])
    records=[{'bytes':f.stat().st_size,'sha256':sha(f),'triangles':sum(len(m.faces) for m in s.geometry.values())} for f,s in zip(files,scenes)]
    stats[id]={'lods':records,'bounds':b}
    assets[id]={'schemaVersion':1,'assetId':id,'owner':'D','revision':hashlib.sha256(''.join(r['sha256'] for r in records).encode()).hexdigest()[:16],
       'kind':kind,'source':{'path':source_path,'licenseId':lic,'sourceRevision':rev},
       'visual':{'lods':[{'level':i,'uri':'/'+f.relative_to(ROOT/'public').as_posix()} for i,f in enumerate(files)],'bounds':b,'materialFamily':family},
       'collision':{'uri':cp.relative_to(ROOT).as_posix(),'supportRequired':support},'anchors':list(anchors),'dependencies':list(deps)}
    return id

class Builder:
    def __init__(self):self.v=[];self.f=[];self.c=[]
    def face(self,ps,c):
        i=len(self.v);self.v.extend(pc(p).tolist() for p in ps)
        for j in range(1,len(ps)-1):self.f.append([i,i+j,i+j+1]);self.c.append(c)
    def mesh(self,m,c):
        i=len(self.v);self.v.extend(m.vertices.tolist());self.f.extend((m.faces+i).tolist());self.c.extend([c]*len(m.faces))
    def box(self,p,size,c,yaw=0):
        m=trimesh.creation.box(extents=[size[0],size[2],size[1]])
        m.apply_transform(trimesh.transformations.rotation_matrix(yaw,[0,1,0]));m.apply_translation(pc(p));self.mesh(m,c)
    def beam(self,a,b,width,depth,c):
        a,b=pc(a),pc(b);d=b-a;L=np.linalg.norm(d)
        if L<.001:return
        m=trimesh.creation.box(extents=[width,depth,L])
        m.apply_transform(trimesh.geometry.align_vectors([0,0,1],d/L))
        m.apply_translation((a+b)/2);self.mesh(m,c)
    def export(self,p):
        m=trimesh.Trimesh(vertices=self.v,faces=self.f,face_colors=self.c,process=False)
        p.write_bytes(trimesh.Scene(m).export(file_type='glb'))
        return p

def new_inst(a,id,p,yaw=0,scale=(1,1,1)):
    return {'assetId':a,'instanceId':id,'transform':{'position':list(map(float,p)),'rotation':yawq(yaw),'scale':list(map(float,scale))}}
def transformed_box(a,p,yaw):
    q=np.array([rot(v,yaw)+p for v in itertools.product(*zip(a['min'],a['max']))])
    return box_bounds(q.min(axis=0),q.max(axis=0))
cells={}
islands={'ecology':np.array([128.,192.,H]),'craft':np.array([320.,0.,H])}
for name in islands:
    for i in range(2):
        for j in range(2):cells[(name,i,j)]=[]
def place(name,a,id,p,yaw=0,scale=(1,1,1)):
    p=np.array(p,float);origin=islands[name];i,j=np.floor((p-origin)[:2]/64).astype(int)
    assert 0<=i<2 and 0<=j<2,(name,p)
    cells[(name,i,j)].append(new_inst(a,id,p,yaw,scale))
    return cells[(name,i,j)][-1]

# Conservatory: body/glazing exported from original project geometry. Its
# independent support lies in terrain; all obstacles are source-local boxes.
eco=read(ECO/'index.json')
for r in reversed(eco['records']):
    f=ROOT/'public'/r['uri'].lstrip('/')
    dep=['uw.sky.ecology.conservatory-glass'] if r['id']=='conservatory-body' else []
    add_asset('uw.sky.ecology.'+r['id'],[f],ECO/(r['id'].rsplit('-',1)[1]+'-support.json'),
       'goal-b-floating-garden-dome.ts greenhouse only',BASELINE,'Project-authored',
       deps=dep)
# Whole greenhouse fits in one cell; preserve 48x32 m geometry.
for r in eco['records']:place('ecology','uw.sky.ecology.'+r['id'],'ecology-'+r['id'],[160,224,H])

# L12 original smithy mesh sources. Canopy collision is post/beam positions,
# not the enclosing AABB; tools use conservative occupancy at feet height.
smithy=read(CACHE/'index.json')
for r in smithy:
    key=r['id'].split('_')[-1].lower()
    if key=='quenchTub'.lower():key='quenchtub'
    f=PUB/'smithy'/r['file'];shutil.copy2(CACHE/r['file'],f)
    lo,hi=r['blenderBounds']
    col={'kind':'conservative-occupied-object','boundsENH':box_bounds(lo,hi),'source':r['source']}
    if key=='canopy':
        col={'kind':'open-canopy','posts':[{'centerENH':[x,y,1.6],'sizeENH':[.55,.55,3.2]} for x in [-2.75,2.75] for y in [-2.75,2.75]],'roofHeightMin':3.0,'support':False}
    cp=SRC/'smithy'/(key+'.json');dump(cp,col)
    add_asset('uw.sky.craft.'+key,[f],cp,r['source'],VK,'CC0-1.0','repeated-static')
# Exact actual layout with clear central aisles. No new forge/reward authority.
# Canopy north edge at 45.45. Tall chimney intentionally outside roof.
craft=[]
def craft_place(key,id,e,n,yaw=0):
    x=place('craft','uw.sky.craft.'+key,id,[e,n,H],yaw);craft.append(x)
craft_place('canopy','forge-canopy',350,42)
craft_place('chimney','forge-chimney',350,47.5)
craft_place('bellows','forge-bellows',352,44,math.pi)
craft_place('anvil','forge-anvil',348,41)
craft_place('quenchtub','forge-quench',352,40)
craft_place('coalpile','forge-coal',346.5,46)
craft_place('canopy','repair-canopy',380,42)
craft_place('grindstone','repair-grindstone',378,42)
craft_place('anvil','repair-anvil',382,42)
craft_place('quenchtub','repair-quench',382,44)
craft_place('canopy','assembly-canopy-a',350,88)
craft_place('canopy','assembly-canopy-b',362,88)
# Real timber backing for two source tool boards; no floating workshop decor.
b=Builder();b.box([0,0,1.15],[2.2,.16,2.3],[115,82,55,255])
for e in [-1.04,1.04]:b.box([e,0,1.2],[.22,.30,2.4],[95,70,49,255])
p=b.export(PUB/'toolboard-backing.glb');cp=SRC/'toolboard-backing.json'
dump(cp,{'kind':'box','centerENH':[0,0,1.2],'sizeENH':[2.3,.3,2.4]})
aid=add_asset('uw.sky.craft.toolboard-backing',[p],cp,'D timber backing for L12 toolwall','functional-islands-v1','Project-authored','repeated-static')
for e,id in [(350,'forge'),(380,'repair')]:
    place('craft',aid,id+'-board-backing',[e,44.7,H])
    craft_place('toolwall',id+'-toolwall',e,44.55)
for e in [348,360]:
    place('craft','uw.sky.vki.table_small','assembly-table-'+str(e),[e,88,H])
    place('craft','uw.sky.vki.crate','assembly-crate-'+str(e),[e,90,H])
    place('craft','uw.sky.vki.chest','assembly-chest-'+str(e),[e+4,89,H])

# Two complete existing two-floor dwelling masters serve as seed archive and
# engineering store (shell + interior + doors all from same source).
houses=[]
def place_house(name,source_id,id,p,inward):
    h=next(h for h in source['dwellings'] if h['id']==source_id)
    floor=read(BASE/h['id']/'support.json')['floors'][0]
    e=next(o for o in floor['openings'] if o['kind']=='Entrance')
    t=np.array(e['b'][:2])-np.array(e['a'][:2]);t/=np.linalg.norm(t)
    v=np.array([-t[1],t[0]])
    if np.dot(v,np.mean(np.array(floor['outline'])[:,:2],axis=0))<0:v=-v
    angle=math.atan2(inward[1],inward[0])-math.atan2(v[1],v[0]);p=np.array(p,float)
    for part in h['components']:
        t=part['transform'];q=t['rotation'];assert abs(q[0])+abs(q[2])<1e-8
        x=place(name,part['assetId'],id+'-'+part['instanceId'],rot(t['position'],angle)+p,2*math.atan2(q[1],q[3])+angle,t['scale'])
        if part.get('stateBinding'):x['stateBinding']='candidate.'+id+'.'+part['stateBinding']
    body=h['components'][0]['assetId']
    houses.append({'id':id,'island':name,'assetId':body,'entranceENH':p.tolist(),'yaw':angle,'support':assets[body]['collision']['uri'],'occupiedBounds':transformed_box(assets[body]['visual']['bounds'],p,angle)})
place_house('ecology','house-25','seed-archive',[214,280,H],[1,0])
place_house('craft','house-89','engineering-store',[402,80,H],[0,1])

# Reuse existing procedural trees without copying binary models or loading an
# upstream runtime. Existing MIT license/seed ledger is preserved.
trees=read(ROOT/'assets-source/goal-world/alien-world/floating-garden/asset-manifest.json')['lods']
for seed in [4101,4103]:
    rr=sorted([r for r in trees if r['seed']==seed],key=lambda x:x['lod'])
    files=[ROOT/r['file'] for r in rr];assert all(sha(p).lower()==r['sha256'].lower() for p,r in zip(files,rr))
    mesh=trimesh.load(files[0],force='scene',process=False).to_mesh()
    foot=mesh.vertices[(mesh.vertices[:,1]>=-.02)&(mesh.vertices[:,1]<=1.8)]
    assert len(foot)>0
    lo,hi=foot.min(axis=0),foot.max(axis=0);cp=SRC/f'tree-{seed}-support.json'
    dump(cp,{'kind':'conservative trunk-foot envelope','boundsENH':box_bounds([lo[0],-hi[2],lo[1]],[hi[0],-lo[2],hi[1]]),'crownVisualOnly':True,'sourceNotice':'assets-source/goal-world/alien-world/floating-garden/EZ-TREE-NOTICE.md'})
    add_asset('uw.sky.tree.'+str(seed),files,cp,'legacy EZ-tree seed '+str(seed),rr[0]['commit'],'MIT','repeated-static')
for name,positions in {
    'ecology':[(140,204),(146,252),(140,282),(160,300),(176,288),(232,300),(242,236),(236,208),(210,248),(148,304)],
    'craft':[(334,26),(334,104),(438,26),(438,104),(406,28),(372,110)],
}.items():
    for k,(e,n) in enumerate(positions):
        place(name,'uw.sky.tree.'+str(4101 if k%3==0 else 4103),f'{name}-tree-{k}',[e,n,H],k*.57)

# A shared 64m engineering bridge (actual continuous deck + rail + truss).
# Level deck, two overlapping 0.5m end aprons; deck is independent S.
bridge_files=[]
for level in [0,1]:
    b=Builder();b.box([32,0,-.35],[65,8,.7],[155,148,132,255])
    for s in [-1,1]:
        b.box([32,s*3.82,.56],[65,.36,1.12],[167,159,143,255])
        b.box([32,s*3.82,1.16],[65,.5,.16],[190,180,157,255])
        b.box([32,s*3.0,-1.20],[64,.42,1.0],[94,107,110,255])
        for e in range(0,65,8 if level==0 else 16):
            b.box([e,s*3.82,.58],[.58,.58,1.20],[143,144,132,255])
        for e in range(0,64,8):
            z=-3.4-2.1*math.sin(math.pi*(e+4)/64)
            b.beam([e,s*3.0,-1.2],[e+4,s*3.0,z],.40,.36,[105,119,119,255])
            b.beam([e+4,s*3.0,z],[e+8,s*3.0,-1.2],.40,.36,[105,119,119,255])
        if level==0:
            for e in range(1,64,4):
                b.box([e,s*3.42,-.1],[.16,.25,.28],[123,129,120,255])
    for e in range(0,65,4 if level==0 else 8):
        b.box([e,0,-.92],[.32,7.6,.42],[107,114,113,255])
    # Deck tile inlay is flush, not raised trip-hazard geometry. Colors use
    # sub-deck surfaces just on top with no z-fight by replacing base top
    # only in LOD0? Keep the actual continuous surface single-layer instead.
    bridge_files.append(b.export(PUB/f'bridge-lod{level}.glb'))
cp=SRC/'bridge-support.json'
dump(cp,{'kind':'physical-bridge','frame':'local ENH metres, eastbound','supportPolygon':[[-.5,-4,0],[64.5,-4,0],[64.5,4,0],[-.5,4,0]],'height':0,
   'guardBoxes':[{'centerENH':[32,s*3.82,.62],'sizeENH':[65,.5,1.24]} for s in [-1,1]],'endApronOverlap':.5,'clearWidth':7.14,'noEntryAuthority':True})
bridge=add_asset('uw.sky.annex.bridge64',bridge_files,cp,'D project bridge geometry','functional-islands-v1','Project-authored','fixed-static',True,
    [{'id':'start','position':[0,0,0]},{'id':'end','position':[64,0,0]}])
bridge_instances=[new_inst(bridge,'bridge-residential-craft',[256,64,H]),new_inst(bridge,'bridge-residential-ecology',[192,128,H],math.pi/2)]

# Octagonal islands: clip each tile to the SAME exact top boundary. Geometry
# and support polygon are emitted independently from the shared source plan.
poly=np.array([[12,0],[116,0],[128,12],[128,116],[116,128],[12,128],[0,116],[0,12]],float)
def clip(subject,axis,val,greater):
    out=[]
    for p,q in zip(subject,subject[1:]+subject[:1]):
        inside=lambda x: x[axis]>=val-1e-8 if greater else x[axis]<=val+1e-8
        pi,qi=inside(p),inside(q)
        if pi:out.append(p)
        if pi!=qi:
            t=(val-p[axis])/(q[axis]-p[axis]);out.append(p+t*(q-p))
    return out
def rect_clipped(e,n,w,d):
    q=[p.copy() for p in poly]
    for axis,val,greater in [(0,e,True),(0,e+w,False),(1,n,True),(1,n+d,False)]:
        if not q:return []
        q=clip(q,axis,val,greater)
    return q
# Island paths with clear two-way bridge line; garden/forge paths tied to
# exact new housing entries. No claims about old island route.
routes={
 'ecology':[[[192,192,H],[192,204,H],[160,204,H],[160,244,H],[192,244,H],[192,280,H],[214,280,H],[215,280,H]],
            [[192,280,H],[192,308,H]]],
 'craft':[[[320,64,H],[432,64,H]],[[355,64,H],[355,46,H],[350,46,H]],[[385,64,H],[385,38,H],[380,38,H],[380,42,H]],
          [[350,64,H],[350,88,H]],[[362,64,H],[362,88,H]],[[402,64,H],[402,80,H],[402,81,H]]]
}
def road(name,e,n):
    for route in routes[name]:
        for a,b in zip(route,route[1:]):
            a,b=np.array(a[:2]),np.array(b[:2]);p=np.array([e,n]);d=b-a;t=np.clip(np.dot(p-a,d)/np.dot(d,d),0,1)
            if np.linalg.norm(p-a-d*t)<=3.6:return True
    return False
def rim_segments(name,i,j):
    # Split edges at 64m partition, and bridge port gaps. Exact closure on
    # every other outer boundary. No gap at the old sky-city world.
    output=[]
    for a,b in zip(poly,np.roll(poly,-1,axis=0)):
        ts={0.,1.};d=b-a
        for k in [0,1]:
            if abs(d[k])>1e-8:
                t=(64-a[k])/d[k]
                if 0<t<1:ts.add(t)
        t0=sorted(ts)
        for u,v in zip(t0,t0[1:]):
            p,q=a+d*u,a+d*v;m=(p+q)/2
            if min(1,int(m[0]//64))!=i or min(1,int(m[1]//64))!=j:continue
            gap=None;axis=0 if abs(q[0]-p[0])>abs(q[1]-p[1]) else 1
            if name=='ecology' and abs(p[1])+abs(q[1])<1e-8:gap=64.
            if name=='craft' and abs(p[0])+abs(q[0])<1e-8:gap=64.
            guardparts=[(p,q)]
            if gap is not None:
                low,high=sorted([p[axis],q[axis]])
                s=sorted([p,q],key=lambda v:v[axis]);guardparts=[]
                for x,y in [(low,min(high,gap-4)),(max(low,gap+4),high)]:
                    if y-x>.001:
                        pp=s[0].copy();qq=s[0].copy();pp[axis]=x;qq[axis]=y;guardparts.append((pp,qq))
            output.append((p,q,guardparts))
    return output

chunk_files=[]
for (name,i,j),items in cells.items():
    off=np.array([i*64,j*64],float);origin=islands[name]+[*off,0];guards=[];files=[]
    rim=rim_segments(name,i,j)
    for level,step in [(0,2),(1,8)]:
        b=Builder()
        for e in range(i*64,(i+1)*64,step):
            for n in range(j*64,(j+1)*64,step):
                q=rect_clipped(e,n,step,step)
                if len(q)<3:continue
                ew,nw=islands[name][:2]+[e+step/2,n+step/2]
                seed=(e*17+n*11+i*5+j*3)%13-6
                color=np.array([177,168,151] if road(name,ew,nw) else ([116,150,117] if name=='ecology' else [139,142,120]))+seed
                b.face([(*v,0) for v in np.array(q)-off],color.tolist()+[255])
        # Rock escarpment: four tapered irregular rings, seam shared. Explicit
        # cliff visual only, no walkable projection or fake heightmap.
        for p,q,gparts in rim:
            L=np.linalg.norm(q-p);count=max(1,math.ceil(L/(4 if level==0 else 12)))
            def ring(r,l):
                s=[1.,.92,.67,.35,.09][l];xy=np.array([64.,64.])+(r-[64.,64.])*s
                h=[0,-5,-15,-28,-38][l]
                if l:h+=math.sin(r[0]*.23+r[1]*.19)*1.2
                return (* (xy-off),h)
            for k in range(count):
                x=p+(q-p)*k/count;y=p+(q-p)*(k+1)/count
                for l in range(4):
                    color=[104+8*l,111+5*l,111+3*l,255]
                    b.face([ring(y,l),ring(x,l),ring(x,l+1),ring(y,l+1)],color)
                # Close the underside, outward downward winding; shared tip.
                b.face([ring(y,4),ring(x,4),(64-off[0],64-off[1],-42)],[133,132,124,255])
            for a,c in gparts:
                delta=c-a;mid=(a+c)/2-off;length=np.linalg.norm(delta);yaw=math.atan2(delta[1],delta[0])
                b.box([*mid,.575],[length,.5,1.15],[166,157,142,255],yaw)
                if level==0:
                    guards.append({'centerENH':[float(mid[0]),float(mid[1]),.575],'sizeENH':[float(length),.5,1.15],'yaw':yaw})
        id=f'{name}-terrain-{i}-{j}';files.append(b.export(PUB/f'{id}-lod{level}.glb'))
    cp=SRC/f'{id}-support.json'
    q=rect_clipped(i*64,j*64,64,64)
    dump(cp,{'kind':'planar-polygon-support','frame':'ENH local metres','polygon':[[float(v[0]),float(v[1]),0] for v in np.array(q)-off],'height':0,'guardBoxes':guards,'cliffVisualOnly':True,'offline':True})
    aid=add_asset('uw.sky.annex.'+id,files,cp,'D tiled annex geometry','functional-islands-v1','Project-authored','fixed-static',True)
    items.insert(0,new_inst(aid,id,origin))
    # Actual position bounds, not geometry bounds alone, drive V candidates.
    chunk=f'sky-v4-{id}'
    def emit(chunk,items,bounds):
        used={x['assetId'] for x in items}
        while True:
            missing={d for a in used for d in assets[a]['dependencies']}-used
            if not missing:break
            used|=missing
        for x in items:x.update({'domainId':'sky','chunkId':chunk})
        m={'schemaVersion':1,'chunkId':chunk,'domainId':'sky','bounds':bounds,'assets':[assets[a] for a in sorted(used)],'instances':items}
        f=SRC/(chunk+'.chunk.json');dump(f,m);chunk_files.append(f.name)
    emit(chunk,items,box_bounds(origin+[0,0,-44],origin+[64,64,25]))
for x in bridge_instances:
    p=np.array(x['transform']['position']);q=x['transform']['rotation'];yaw=2*math.atan2(q[1],q[3])
    bounds=transformed_box(assets[bridge]['visual']['bounds'],p,yaw)
    emit('sky-v4-'+x['instanceId'],[x],bounds)
# Existing island ports remain closed to old-city network, not new entrance.
dump(SRC/'index.json',{'schemaVersion':1,'domainId':'sky','state':'offline candidate only, no old-city port/entry; all new islands must mount atomically with residential bridge ports',
 'islands':[{'id':n,'originENH':v.tolist(),'extentMetres':[128,128],'outerPolygonEN':poly.tolist()} for n,v in islands.items()],
 'chunks':chunk_files,'houses':houses,'walkRoutes':routes,'bridges':bridge_instances,
 'roomPortalCandidates':[{'id':'conservatory','boundsENH':{'min':[136,208,H],'max':[184,240,H+9]},'portals':[{'id':'south','centerENH':[160,208,H],'clearWidth':15},{'id':'north','centerENH':[160,240,H],'clearWidth':15}],'supportOwner':'ecology terrain'}],
 'counts':{'newIslands':2,'terrainCells':8,'bridgeInstances':2,'houses':2,'workshopCanopies':4,'instances':sum(len(x) for x in cells.values())+2},
 'performance':{'V':'64m tiles + authored building/room dependency; shared trees/bridge LOD','S':'independent polygons, deck, guard and source occupancy sidecars','P':'both bridge destinations prewarm from prior tile','N':'none; no registered domain or runtime','cache':'source URI/hash, shared prototypes; no engine changes'}})
dump(SRC/'asset-stats.json',stats)
print('functional islands:',len(cells),'terrain cells,',len(chunk_files),'chunks,',sum(len(x) for x in cells.values())+2,'instances,',len(stats),'new/reused indexed assets')
