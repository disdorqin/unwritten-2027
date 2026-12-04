"""D-P02 offline residential annex: actual reused 8 dwellings + independent tiled terrain.
Never edits the legacy sky island or any runtime registries. The new datum and
chunk names are provisional, NOT approved network/entry anchors.
"""
from pathlib import Path
from copy import deepcopy
import json,math,hashlib,itertools
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
import sys
MAIN_LINK='--main-link' in sys.argv
variant='residential-island-main-link-v2' if MAIN_LINK else 'residential-island-v1'
SRC=ROOT/'assets-source/world-v4/sky'/variant
PUB=ROOT/'public/models/world-v4/sky'/variant
BASE=ROOT/'assets-source/world-v4/sky/three-source-v1'
SRC.mkdir(parents=True,exist_ok=True);PUB.mkdir(parents=True,exist_ok=True)
def load(p):return json.loads(p.read_text(encoding='utf-8'))
def dump(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf-8')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def yawq(a):return [0,math.sin(a/2),0,math.cos(a/2)]
def rotate(p,a):
    e,n,h=p;return np.array([e*math.cos(a)-n*math.sin(a),e*math.sin(a)+n*math.cos(a),h])
def pc(p):return [p[0],p[2],-p[1]]
def inst(a,id,p,yaw=0,scale=(1,1,1)):
    return {'assetId':a,'instanceId':id,'transform':{'position':list(map(float,p)),'rotation':yawq(yaw),'scale':list(map(float,scale))}}
def aabb(b,p,yaw):
    pts=np.array([rotate(v,yaw)+p for v in itertools.product(*zip(b['min'],b['max']))])
    return {'min':pts.min(axis=0).tolist(),'max':pts.max(axis=0).tolist()}
base=load(BASE/'prototypes.json')
assets={a['assetId']:a for a in base['assets']}
stats=load(BASE/'asset-stats.json')
magic=load(ROOT/'assets-source/world-v4/sky/magic-school-v1/index.json')
# Retain the original visual landmark source records. Academy is replaced
# below by the complete same-source assembly; do not mount both versions.
for r in magic:
    if r['id'] not in ['academy-wing','gothic-tower']:continue
    id='uw.sky.magicschool.'+r['id'];f=SRC/(r['id']+'-occupancy.json')
    dump(f,{'kind':'excluded-visual-footprint','boundsENH':r['boundsENH'],'walkable':False,'entry':False})
    assets[id]={'schemaVersion':1,'assetId':id,'owner':'D','revision':r['sha256'][:16],'kind':'fixed-static',
      'source':{'path':r['sourceObject']+' / '+r['nodeGroup'],'licenseId':r['license'],'sourceRevision':r['sourceRevision']},
      'visual':{'lods':[{'level':0,'uri':r['uri']}],'materialFamily':'sky-storybook','bounds':r['boundsENH']},
      'collision':{'uri':f.relative_to(ROOT).as_posix(),'supportRequired':False},'anchors':[],'dependencies':[]}

# 128m x 128m independently supported annex, four 64m spatial cells.
# Candidate position east/north of the old island; no authorized bridge.
E0,N0,H=128.,0.,750.
houses=[];cells={(i,j):[] for i in range(2) for j in range(2)}
for k,house in enumerate(base['dwellings']):
    col=k%4;row=k//4
    entrance=np.array([E0+16+32*col,64.+(14 if row else -14),H])
    s=load(BASE/house['id']/'support.json')['floors'][0]
    e=next(o for o in s['openings'] if o['kind']=='Entrance')
    t=np.array(e['b'][:2])-np.array(e['a'][:2]);t=t/np.linalg.norm(t)
    inward=np.array([-t[1],t[0]])
    if np.dot(inward,np.mean(np.array(s['outline'])[:,:2],axis=0))<0:inward=-inward
    angle=(math.pi/2 if row else -math.pi/2)-math.atan2(inward[1],inward[0])
    cell=(col//2,row)
    body=house['components'][0]['assetId'];box=aabb(assets[body]['visual']['bounds'],entrance,angle)
    assert box['min'][0]>=E0+64*cell[0]+.5 and box['max'][0]<=E0+64*(cell[0]+1)-.5
    assert box['min'][1]>=N0+64*row+.1 and box['max'][1]<=N0+64*(row+1)-.1
    assert (box['min'][1]>=67 if row else box['max'][1]<=61)
    for x in house['components']:
        x=deepcopy(x);t=x['transform'];p=rotate(t['position'],angle)+entrance
        q=t['rotation'];assert abs(q[0])+abs(q[2])<1e-8
        t['position']=p.tolist();t['rotation']=yawq(2*math.atan2(q[1],q[3])+angle)
        x['instanceId']='annex-'+x['instanceId']
        if 'stateBinding' in x:x['stateBinding']='candidate.annex.'+x['stateBinding']
        cells[cell].append(x)
    houses.append({'id':house['id'],'entranceENH':entrance.tolist(),'yaw':angle,'cell':list(cell),
      'occupiedBounds':box,'support':assets[body]['collision']['uri'],
      'approachENH':[entrance[0],64.+(3 if row else -3),H]})
# Landmark assembly is separated from the entrance approaches, no access claim.
for id,p in [('gothic-tower',[160.,107.,H])]:
    a='uw.sky.magicschool.'+id;b=aabb(assets[a]['visual']['bounds'],p,0)
    for h in houses:
        bb=h['occupiedBounds'];assert b['max'][0]<=bb['min'][0] or b['min'][0]>=bb['max'][0] or b['max'][1]<=bb['min'][1] or b['min'][1]>=bb['max'][1],(id,h['id'])
    cells[(int((p[0]-E0)//64),int(p[1]//64))].append(inst(a,'annex-'+id,p))
# Real two-level academy replaces the former cutaway landmark. It has its
# own source/indoor support; terrain remains independent and old city fixed.
academy=load(ROOT/'assets-source/world-v4/sky/academy-full-v1/assembly.json')
for a in academy['assets']:
    if a['assetId'] in assets:assert assets[a['assetId']]==a
    assets[a['assetId']]=a
p=np.array(academy['placementCandidateENH']);angle=academy['yawRadians']
body=aabb(assets['uw.sky.academy.shell']['visual']['bounds'],p,angle)
assert body['min'][0]>=192 and body['max'][0]<=256 and body['min'][1]>=64 and body['max'][1]<=128
for h in houses:
    bb=h['occupiedBounds'];assert body['max'][0]<=bb['min'][0] or body['min'][0]>=bb['max'][0] or body['max'][1]<=bb['min'][1] or body['min'][1]>=bb['max'][1],h['id']
for part in academy['components']:
    x=deepcopy(part);t=x['transform'];q=t['rotation']
    t['position']=(rotate(t['position'],angle)+p).tolist()
    t['rotation']=yawq(2*math.atan2(q[1],q[3])+angle)
    x['instanceId']='annex-'+x['instanceId']
    cells[(1,1)].append(x)

# Surface mesh and authored exact planar support are independent. 2m visual
# tessellation with road/courtyard material bands; cliffs taper underneath.
for (i,j),items in cells.items():
    origin=np.array([E0+64*i,N0+64*j,H]);id=f'terrain-{i}-{j}'
    vs=[];fs=[];colors=[]
    def face(pts,c):
        n=len(vs);vs.extend([pc(p) for p in pts])
        for k in range(1,len(pts)-1):fs.append([n,n+k,n+k+1]);colors.append(c)
    for e in range(0,64,2):
      for n in range(0,64,2):
        ew=origin[0]+e+1;nw=origin[1]+n+1
        road=(MAIN_LINK and ((128<=ew<=132 and 28<=nw<=36) or (128<=ew<=132 and 32<=nw<=64))) or abs(nw-64)<=4 or (abs(ew-192)<=4 and nw>=64) or (abs(ew-224)<=2.5 and 64<=nw<=97)
        path=any(abs(ew-h['entranceENH'][0])<=2 and min(64,h['entranceENH'][1])-1<=nw<=max(64,h['entranceENH'][1])+1 for h in houses)
        plaza=(abs(ew-160)<11 and abs(nw-107)<11) or (abs(ew-224)<17 and abs(nw-111)<17)
        shade=((e*13+n*7+i*3+j)%11)-5
        rgb=np.array([177,168,151] if road or path or plaza else [114,141,118])+shade
        face([(e,n,0),(e+2,n,0),(e+2,n+2,0),(e,n+2,0)],rgb.tolist()+[255])
    # Outer rim, tapered rock faces. All cells use the same world-space
    # profile at shared endpoints; no cliff appears on interior cell seams.
    edges=[]
    if i==0:edges.append(((0,64),(0,0)))
    if i==1:edges.append(((64,0),(64,64)))
    if j==0:edges.append(((0,0),(64,0)))
    if j==1:edges.append(((64,64),(0,64)))
    guard=[]
    for a,b in edges:
        a=np.array(a,float);b=np.array(b,float)
        def ring(p,layer):
            w=origin[:2]+p;delta=w-np.array([192.,64.])
            s=[1,.91,.62,.22][layer]
            v=np.array([192.,64.])+delta*s-origin[:2]
            h=[0,-7.,-19.,-34.][layer]
            if layer:h+=1.1*math.sin(w[0]*.17+w[1]*.13)
            return (*v,h)
        for z in range(16):
            p=a+(b-a)*z/16;q=a+(b-a)*(z+1)/16
            for l in range(3):
                c=[104+l*8,110+l*5,115+l*4,255]
                face([ring(q,l),ring(p,l),ring(p,l+1),ring(q,l+1)],c)
            face([ring(q,3),ring(p,3),(192-origin[0],64-origin[1],-39.5)],[133,132,124,255])
        # Open only the two NEW annex-to-annex physical bridge ports.
        # They are valid only when the full offline functional annex package
        # is mounted; no modification to the old city's perimeter.
        delta=b-a;axis=0 if abs(delta[0])>0 else 1
        base=origin[:2];aa=a+base;bb=b+base
        lo,hi=sorted([a[axis],b[axis]])
        gap=None
        if MAIN_LINK and axis==1 and abs(aa[0]-128)<.001 and abs(bb[0]-128)<.001 and j==0:gap=32-base[1]
        if axis==1 and abs(aa[0]-256)<.001 and abs(bb[0]-256)<.001:gap=64-base[1]
        if axis==0 and abs(aa[1]-128)<.001 and abs(bb[1]-128)<.001:gap=192-base[0]
        spans=[(lo,hi)]
        if gap is not None:
            spans=[(lo,min(hi,gap-4)),(max(lo,gap+4),hi)]
        for s,t in spans:
            if t-s<.01:continue
            mid=(a+b)*.5;mid[axis]=(s+t)/2
            dims=[t-s,.5,1.15] if axis==0 else [.5,t-s,1.15]
            box=trimesh.creation.box(extents=[dims[0],dims[2],dims[1]],transform=trimesh.transformations.translation_matrix(pc([mid[0],mid[1],.575])))
            n=len(vs);vs.extend(box.vertices.tolist());fs.extend((box.faces+n).tolist());colors.extend([[166,157,142,255]]*len(box.faces))
            guard.append({'centerENH':[float(mid[0]),float(mid[1]),.575],'sizeENH':dims})
    mesh=trimesh.Trimesh(vertices=vs,faces=fs,face_colors=colors,process=False)
    scene=trimesh.Scene(mesh);path=PUB/(id+'.glb');path.write_bytes(scene.export(file_type='glb'))
    lo,hi=scene.bounds;bounds={'min':[float(lo[0]),float(-hi[2]),float(lo[1])],'max':[float(hi[0]),float(-lo[2]),float(hi[1])]}
    cp=SRC/(id+'-support.json')
    dump(cp,{'kind':'planar-support-with-perimeter-guards','frame':'ENH local metres',
      'polygon':[[0,0,0],[64,0,0],[64,64,0],[0,64,0]],'guardBoxes':guard,
      'cliffVisualOnly':True,'supportHeight':0,'status':'offline'})
    aid='uw.sky.annex.'+id
    assets[aid]={'schemaVersion':1,'assetId':aid,'owner':'D','revision':sha(path)[:16],'kind':'fixed-static',
      'source':{'path':'sky-space-residential-island.py','licenseId':'Project-authored','sourceRevision':variant},
      'visual':{'lods':[{'level':0,'uri':'/'+path.relative_to(ROOT/'public').as_posix()}],'materialFamily':'sky-storybook','bounds':bounds},
      'collision':{'uri':cp.relative_to(ROOT).as_posix(),'supportRequired':True},'anchors':[],'dependencies':[]}
    items.insert(0,inst(aid,'annex-'+id,origin))
    chunk=f'sky-v4-annex-{i}-{j}'
    used={x['assetId'] for x in items}
    while True:
        extra={d for a in used for d in assets[a]['dependencies']}-used
        if not extra:break
        used|=extra
    for x in items:x.update({'domainId':'sky','chunkId':chunk})
    manifest={'schemaVersion':1,'chunkId':chunk,'domainId':'sky','bounds':{'min':(origin+[0,0,-42]).tolist(),'max':(origin+[64,64,34]).tolist()},'assets':[assets[a] for a in sorted(used)],'instances':items}
    dump(SRC/(chunk+'.chunk.json'),manifest)
dump(SRC/'index.json',{'schemaVersion':1,'state':'offline replacement, mount instead of residential-island-v1 with main island and functional annexes atomically; no old-city entry' if MAIN_LINK else 'offline provisional; two new annex-only bridge ports require functional-islands-v1; no authorized old-city entry; alternative extension, do not duplicate street-p01','domainId':'sky','sizeENH':[128,128],'candidateOriginENH':[E0,N0,H],
    'chunks':[f'sky-v4-annex-{i}-{j}.chunk.json' for i,j in cells],
    'houses':houses,'terrainSupport':'4 exact 64m planar tiles; perimeter except two bridge ports, cliff visual only',
    'bridgePorts':[{'id':'workshop','positionENH':[256,64,H],'width':8,'requires':'functional-islands-v1'},{'id':'ecology','positionENH':[192,128,H],'width':8,'requires':'functional-islands-v1'}]+([{'id':'main-island','positionENH':[128,32,H],'width':8,'requires':'main-island-r2'}] if MAIN_LINK else []),
    'landmarks':['academy-full-v1 two-level interior candidate, replaces cutaway shell','gothic-tower P2 exterior only'],
    'academy':{'assembly':'assets-source/world-v4/sky/academy-full-v1/assembly.json','placementCandidateENH':academy['placementCandidateENH'],'yawRadians':angle,'occupiedBounds':body,'components':len(academy['components'])},
    'counts':{'dwellings':len(houses),'instances':sum(len(c) for c in cells.values())}})
print('annex:',len(houses),'dwellings,',sum(len(c) for c in cells.values()),'instances,',len(cells),'64m cells')
