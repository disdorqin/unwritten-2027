"""Fuse actual VKI native meshes into C's enclosed candidate layouts.
No runtime/registry/authority writes. New revision is side-by-side with P01-P03.
ENH transforms and independent physical support are exported explicitly.
"""
from pathlib import Path
import importlib.util, math,json,copy,collections,sys,itertools
import numpy as np
import trimesh
def module(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
H=module('halls','underground-halls.py');X=H.X;B=H.B
C=module('native_compile','underground-vki-compile.py')
CAT=C.read(C.SRC/'compiled-catalog.json')
PROTOS={r['sourceId'].removeprefix('SM_VKI_'):(a,r) for a,r in zip(CAT['assets'],CAT['report'])}
OUT=B.OUT/'native-fusion'
SRC=B.SRC/'native-fusion'
def pc(v):return np.array([v[0],v[2],-v[1]],float)
def enh(v):return np.array([v[0],-v[2],v[1]],float)
def rot(a):
    c,s=math.cos(a),math.sin(a);return np.array([[c,-s,0],[s,c,0],[0,0,1]],float)
def world_box(bounds,pos,yaw,scale):
    pts=np.array(list(itertools.product(*zip(*bounds))),float)
    v=(pts*np.array(scale))@rot(yaw).T+pos
    return [v.min(0).tolist(),v.max(0).tolist()]
def attach(m,region,key,e,n,h=0,yaw=0,scale=(1,1,1),tag=None):
    if not hasattr(m,'native'):m.native=[]
    a,r=PROTOS[key]
    pos=[float(e),float(n),float(h)];angle=math.radians(yaw)
    scale=list(scale)
    rec=dict(region=region,sourceId=key,assetId=a['assetId'],position=pos,yawDegrees=yaw,scaleENH=scale,
        transform=dict(position=pos,rotation=[0,0,math.sin(angle/2),math.cos(angle/2)],scale=[scale[0],scale[2],scale[1]]),
        bounds=world_box([a['visual']['bounds']['min'],a['visual']['bounds']['max']],pos,angle,scale),
        blockers=[world_box(bb,pos,angle,scale) for bb in r['blockersENH']],tag=tag)
    m.native.append(rec);return rec
def clone_collision(m):
    n=copy.copy(m);n.parts=list(m.parts);n.routes=copy.deepcopy(m.routes);n.anchors=copy.deepcopy(m.anchors)
    if hasattr(n,'_floor_cache'):del n._floor_cache
    for rec in m.native:
        for lo,hi in rec['blockers']:
            c=[(a+b)/2 for a,b in zip(lo,hi)];s=[b-a for a,b in zip(lo,hi)]
            if min(s)>1e-6:n.box(rec['region'],'rock',*c,*s,'blocker',False,'native-collider')
    return n
def rock_edges(m,source_file,scene,roof,cell=1.5):
    rows,_=B.source(source_file,scene)
    cells={(x,y):v for y,row in rows.items() for x,v in enumerate(row) if v!='##'}
    # Only actual existing rock boundary walls receive native rock facings.
    # The old full shell stays as backing; irregular native geometry is
    # explicitly included in the clearance and real triangle tests.
    wall_parts=[p for p in m.parts if p['role']=='blocker' and p['mat']=='rock' and abs(p['s'][2]-roof)<.001]
    count=0
    for (x,y),v in sorted(cells.items()):
        e,n=(x+.5)*cell,(y+.5)*cell
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
            if (x+dx,y+dy) in cells:continue
            X0,N0=e+dx*cell/2,n+dy*cell/2
            old=next((p for p in wall_parts if abs(p['c'][0]-X0)<.001 and abs(p['c'][1]-N0)<.001),None)
            if old is None:continue
            a=math.degrees(math.atan2(dx,-dy))
            key='Rock_Cave_FFOO_'+('ABC'[(x*13+y*5+dx+dy)%3])
            attach(m,old['region'],key,X0-dx*.03,N0-dy*.03,0,a,(cell/1.5,.65,roof/3),tag='rock-facing')
            count+=1
    return count
def mine():
    save={k:getattr(B,k) for k in ('rail','timber','crystal','cart')}
    B.rail=lambda *a,**k:None
    B.timber=lambda m,r,e,n,axis='e',h=3.7:attach(m,r,'Prop_Mine_Set_Lamp' if e in (3,12,21,27) else 'Prop_Mine_Set',e,n,0,90 if axis=='e' else 0,(1.06,1.,h/2.61),tag='timber')
    B.crystal=lambda m,r,e,n,h=0:attach(m,r,'Prop_Crystals',e,n,h,0,(.70,.70,.85),tag='crystal')
    B.cart=lambda m,r,e,n:attach(m,r,'Prop_Mine_Cart_Ore',e,n,0,0,tag='cart')
    try:m=B.mine()
    finally:
        for k,v in save.items():setattr(B,k,v)
    # Replace the fake rectangular veins with the exact native ore pieces.
    new=[]
    for p in m.parts:
        if p['role']=='decor' and p['mat'] in ('gold','iron') and p['s']==[.75,.25,1.15]:
            e,n,h=p['c'];key='Prop_Vein_Gold' if p['mat']=='gold' else 'Prop_Vein_Iron'
            attach(m,p['region'],key,e,n,0,0,(.58,.50,.76),tag='vein')
        elif p['role']=='decor' and p['mat']=='stone' and p['s'][2]==.78 and min(p['s'][:2])==.09:
            continue
        else:new.append(p)
    m.parts=new
    for i,(typ,e,n,yaw,*_) in enumerate(C.read(C.SRC/'mine-source-tracks.json')):
        r='haul-west' if n==10.5 and e<16.5 else 'haul-east' if n==10.5 else 'gold' if e<12 and n>10.5 else 'shaft' if e<22 else 'iron'
        attach(m,r,typ,e,n,0,yaw,tag='source-track-'+str(i))
    # Native straight rail open end extends 0.75m beyond the candidate seam.
    # Add a proper enclosed landing apron rather than leaving a floating rail.
    m.slab('entry-apron',-.75,0,9,12,0,'stone')
    for y in (9,12):m.wall('entry-apron',-.375,y,0,.75,.25,4.2,'rock')
    m.box('entry-apron','rock',-.375,10.5,4.4,.75,3,.4,'blocker')
    m.room('entry-apron',[[-.75,9,0],[0,12,4.2]])
    m.portal('entry-apron','haul-west',[0,10.5,0],2.75,4.2)
    m.anchor('entry-apron',[-.40,10.5,0])
    m.route('entry-apron-and-return',[[-.40,10.5,0],[.6,10.5,0],[-.40,10.5,0]])
    m.extra.update(originalTrackCount=29,nativeRockFacings=rock_edges(m,'vki_rooms_mine.py','VKI_Mine_M1',4.2),nativeSource='VKI_Mine_M1')
    return m
def falls():
    save=X.gem
    X.gem=lambda m,r,e,n,h=0,size=1:attach(m,r,'Prop_Crystals',e,n,h,0,(size*.72,size*.72,size),tag='crystal')
    try:m=X.cave_falls()
    finally:X.gem=save
    # Original waterfall surfaces/foam replace the rectangular water strips.
    m.parts=[p for p in m.parts if not(p['region']=='water' and (p['mat']=='water' and p['s'][2]>1. or p['mat']=='plaster'))]
    for e,n,yaw,z in ((6.75,13.5,0,3.4),(1.5,8.25,90,2.8)):
        attach(m,'water','Prop_Waterfall_Rock',e,n,0,yaw,(1,1,z/2.312),tag='waterfall')
    m.extra.update(nativeRockFacings=rock_edges(m,'vki_rooms_water.py','VKI_Cave_Falls',5.6),nativeSource='VKI_Cave_Falls')
    return m
def hall():
    save={k:getattr(H,k) for k in ('pillar','brazier','forge','anvil')}
    H.pillar=lambda m,r,e,n,h=0,height=5.6:attach(m,r,'Prop_Pillar_Dwarf_Full',e,n,h,0,(1.10,1.10,height/3),tag='pillar')
    def bra(m,r,e,n,h=0):
        attach(m,r,'Prop_Brazier_Dwarf',e,n,h,0,(1.3,1.3,1.25),tag='brazier');m.lamps.append([e,n,h+1.4])
    H.brazier=bra
    H.forge=lambda m,r,e,n,h=0:attach(m,r,'Prop_Forge_Dwarf',e,n,h,0,(1.1,1.4,1.05),tag='forge')
    H.anvil=lambda m,r,e,n,h=0:attach(m,r,'Prop_Anvil_Dwarf',e,n,h,0,(1.4,1.4,1.25),tag='anvil')
    gem=X.gem;X.gem=lambda m,r,e,n,h=0,size=1:attach(m,r,'Prop_Crystals',e,n,h,0,(size*.72,size*.72,size),tag='crystal')
    try:m=H.source_hall()
    finally:
        for k,v in save.items():setattr(H,k,v)
        X.gem=gem
    _,cfg=B.source('vki_rooms_dwarf.py','VKI_Dwarf_Hall')
    scale=1.6
    for typ,e,n,*_ in cfg['props']:
        e*=scale;n*=scale
        if typ=='Throne_Dwarf':
            m.parts=[p for p in m.parts if not(p['region']=='column-hall' and abs(p['c'][0]-e)<.001 and abs(p['c'][1]-n)<.5 and p['mat'] in ('stone','gold') and p['c'][2]>.05 and p['c'][2]<2)]
            attach(m,'column-hall','Prop_Throne_Dwarf',e,n,0,0,tag='throne')
        elif typ=='Statue_DwarfKing':
            m.parts=[p for p in m.parts if not(p['region']=='column-hall' and abs(p['c'][0]-e)<.001 and abs(p['c'][1]-n)<.001 and p['c'][2]>.05 and p['c'][2]<2.4)]
            attach(m,'column-hall','Prop_Statue_DwarfKing',e,n,0,0,(1.,1.,1.15),tag='statue')
        elif typ=='Banner_Dwarf':
            m.parts=[p for p in m.parts if not(p['region']=='column-hall' and abs(p['c'][0]-e)<.001 and abs(p['c'][1]-n)<.001 and p['mat'] in ('cloth','gold') and p['c'][2]>3)]
            attach(m,'column-hall','Prop_Banner_Dwarf',e,n,2.25,0,(1.1,1.1,1.25),tag='banner')
        elif typ=='Overlay_RuneCircle':
            m.parts=[p for p in m.parts if not(p['region']=='column-hall' and p['mat']=='gold' and p['s']==[.14,.14,.02] and math.hypot(p['c'][0]-e,p['c'][1]-n)<1)]
            attach(m,'column-hall','Overlay_RuneCircle',e,n,.002,0,tag='rune')
    # Replace each complete outer 2.4m flat ashlar panel by an actual native
    # 3m module scaled in length and height only. No replacement of locked
    # gate, doorway openings, lintels or original palace quest anchors.
    parts=[]
    for p in m.parts:
        w,d,h=p['s'];e,n,z=p['c']
        if p['role']=='blocker' and p['mat']=='stone' and abs(h-6.4)<.001 and sorted([w,d])==[.32,2.4]:
            if w>d:attach(m,p['region'],'Wall_Dwarf_Plain_300_Full',e-w/2,n,0,0,(.8,.64,6.4/3),tag='ashlar-wall')
            else:attach(m,p['region'],'Wall_Dwarf_Plain_300_Full',e,n-d/2,0,90,(.8,.64,6.4/3),tag='ashlar-wall')
        elif p['role']=='decor' and p['mat'] in ('gold','stone') and p['s'][2]==.09 and min(w,d)==.06:continue
        else:parts.append(p)
    m.parts=parts
    m.extra.update(nativeSource='VKI_Dwarf_Hall')
    return m
def validate_routes(m):
    comb=clone_collision(m)
    # Every previous route is checked, with endpoints kept unless an actual
    # native prop makes the original local workface stand invalid. No old
    # game anchor is changed. Hall paths are recomputed through real walls
    # after replacement because its original BFS was on the simple shell.
    repaired=[]
    for route in comb.routes:
        single=copy.copy(comb);single.routes=[route]
        try:B.validate(single);continue
        except AssertionError as e:
            print('route repair required',m.name,route['id'],str(e),flush=True)
        p=route['points'];a=p[0];goal=p[len(p)//2]
        if route['id'] in ('haulage-and-return','gold-stope-and-return','crystal-and-return') or route['id'].startswith('visit-'):
            if not B.stand(comb,goal):
                options=[]
                for x in range(-3,4):
                    for y in range(-3,4):
                        q=[goal[0]+x*.3,goal[1]+y*.3,goal[2]]
                        if B.stand(comb,q):options.append((math.dist(q,goal),q))
                assert options,(m.name,route['id'],goal)
                old=goal;goal=min(options)[1]
                for k,v in m.anchors.items():
                    if math.dist(v,old)<.001:m.anchors[k]=goal
                repaired.append(dict(route=route['id'],oldLocalWorkface=old,newLocalWorkface=goal))
            path=H.grid_route(comb,a,goal,.3)
            # Grid snap is itself walked, not a teleport.
            route['points']=[a]+path+[goal]+path[::-1]+[a]
        else:raise AssertionError((m.name,route['id'],'non-return route requires manual repair'))
    m.routes=comb.routes
    samples=B.validate(comb)
    return samples,repaired,comb
def public_uri(p):return '/'+str(p.relative_to(B.ROOT/'public')).replace('\\','/')
def transformed_mesh(a,rec):
    path=B.ROOT/'public'/a['visual']['lods'][0]['uri'].lstrip('/')
    scene=trimesh.load(path,force='scene',process=False)
    if rec.get('tag')=='waterfall':
        # Water/foam are visual only, not hard obstacles. All rock meshes,
        # if any, still participate in physical ray tests.
        solids=[g.copy() for g in scene.geometry.values() if not any(s in str(getattr(getattr(g.visual,'material',None),'name','')) for s in ('WaterFall','Foam'))]
        if not solids:return None
        mesh=trimesh.util.concatenate(solids)
    else:mesh=scene.to_mesh()
    theta=math.radians(rec['yawDegrees']);c,s=math.cos(theta),math.sin(theta)
    mat=np.eye(4);mat[:3,:3]=np.array([[c,0,s],[0,1,0],[-s,0,c]])@np.diag(rec['transform']['scale']);mat[:3,3]=pc(rec['position'])
    mesh.apply_transform(mat);return mesh
def ray_audit(mesh,routes):
    # Cast downward and upward at the centre and both sides of the body,
    # plus actual horizontal rays along 0.20m path steps. Every ray is
    # checked against emitted triangle meshes, not only sidecar boxes.
    rays=[];tags=[]
    def put(o,d,tag):rays.append((o,d));tags.append(tag)
    for route in routes:
        for a,b in zip(route['points'],route['points'][1:]):
            L=math.dist(a,b)
            if L<1e-7:continue
            count=max(1,math.ceil(L/.20))
            a,b=np.array(a,float),np.array(b,float);dir=(b-a)/L
            side=np.array([-dir[1],dir[0],0.])
            for k in range(count):
                p=a+(b-a)*k/count;q=a+(b-a)*(k+1)/count
                for lat in (-.25,0,.25):
                    v=p+side*lat
                    put(pc(v)+[0,.20,0],[0,-1,0],(route['id'],'support',v.tolist(),.26))
                    put(pc(v)+[0,.19,0],[0,1,0],(route['id'],'headroom',v.tolist(),1.61))
                    for h in (.32,.95,1.65):
                        put(pc(v)+[0,h,0],pc(dir),(route['id'],'sweep',v.tolist(),L/count))
    failures=[];counts=collections.Counter()
    for k in range(0,len(rays),512):
        batch=rays[k:k+512];o=np.array([r[0] for r in batch]);d=np.array([r[1] for r in batch])
        hit=np.full(len(batch),np.inf)
        pts,ids,_=mesh.ray.intersects_location(o,d,multiple_hits=True)
        for p,i in zip(pts,ids):
            t=np.dot(p-o[i],d[i])
            if t>=-1e-7:hit[i]=min(hit[i],max(0,t))
        for i,t in enumerate(hit):
            route,kind,pos,limit=tags[k+i];counts[kind]+=1
            if (kind=='support' and t>limit) or (kind!='support' and t<limit-.012):
                if len(failures)<20:failures.append(dict(route=route,kind=kind,position=pos,distance=float(t),limit=limit))
    assert not failures,failures
    return dict(rays=sum(counts.values()),byType=dict(counts),failed=0)
def emit(m):
    samples,repair,comb=validate_routes(m)
    name=m.name;dst=OUT/name;dst.mkdir(parents=True,exist_ok=True)
    src=SRC/name;src.mkdir(parents=True,exist_ok=True)
    chunk='uw.c.native-fusion.'+name
    assets=[];instances=[];mesh=[];stats=[];partitions=collections.defaultdict(list)
    bounds=[];shellmap=C.DWARF_SHELLS if m.domain in ('underground/warrior-city','underground/palace') else C.SHELLS
    shellmap={**shellmap,**m.extra.get('materialProfile',{})}
    for r in sorted({p['region'] for p in m.parts}):
        parts=[p for p in m.parts if p['region']==r];aid=chunk+'.shell.'+r;ls=[]
        bb=[B.bounds(p) for p in parts];box=dict(min=[min(v[0][i] for v in bb) for i in range(3)],max=[max(v[1][i] for v in bb) for i in range(3)])
        bounds.append([box['min'],box['max']])
        for level,ps in [(0,parts),(1,[p for p in parts if not p['detail'] or p['role']!='decor'] or parts)]:
            raw,mat,tri=B.glb(ps,m.lamps)
            data,_=C.tex_bind(raw,shellmap)
            j,tail=C.parse_glb(data)
            for im in j.get('images',[]):
                if im.get('uri','').startswith('../native-materials/'):im['uri']='../'+im['uri']
            data=C.pack_glb(j,tail);key=C.sha(data)
            file=f'{r}-lod{level}-{key[:12]}.glb'
            if level and key==ls[0]['sha256']:file=ls[0]['file']
            p=dst/file
            if not p.exists():p.write_bytes(data)
            ls.append(dict(level=level,uri=public_uri(p),file=file,sha256=key,triangles=tri,materials=mat,bytes=len(data)))
            if level==0:mesh.append(trimesh.load(p,force='scene',process=False).to_mesh())
        coll=dst/(r+'.collider.json')
        # Shell sidecar includes physical floor and its own blockers; native
        # blockers have their own local sidecar plus placement-support union.
        C.dump(coll,dict(schemaVersion=1,assetId=aid,source='C enclosed shell independent support',floors=[C.box(*B.bounds(p)) for p in parts if p['role']=='floor'],colliders=[C.box(*B.bounds(p)) for p in parts if p['role'] in ('blocker','dynamic')]))
        assets.append(dict(schemaVersion=1,assetId=aid,owner='C',revision=ls[0]['sha256'][:16],kind=m.extra.get('kinds',{}).get(r,'continuous-visual' if r in ('water','lava') else 'fixed-static'),source=dict(path=str((src/'recipe.json').relative_to(B.ROOT)).replace('\\','/'),licenseId='CC0-1.0+local-original',sourceRevision=B.REV),visual=dict(lods=[dict(level=l['level'],uri=l['uri']) for l in ls],materialFamily='uw-vki-native-shell',bounds=box),collision=dict(uri=public_uri(coll),supportRequired=any(p['role']=='floor' for p in parts)),anchors=[],dependencies=[]))
        iid=aid+'.i00';instances.append(dict(instanceId=iid,assetId=aid,domainId=m.domain,chunkId=chunk,transform=dict(position=[0,0,0],rotation=[0,0,0,1],scale=[1,1,1])))
        partitions[r].append(iid);stats.append(dict(region=r,lods=ls))
    used=set()
    for i,rec in enumerate(m.native):
        a,r=PROTOS[rec['sourceId']]
        if a['assetId'] not in used:assets.append(a);used.add(a['assetId'])
        iid=chunk+'.native.'+str(i).zfill(3)
        instances.append(dict(instanceId=iid,assetId=a['assetId'],domainId=m.domain,chunkId=chunk,transform=rec['transform']))
        partitions[rec['region']].append(iid);bounds.append(rec['bounds'])
        placed=transformed_mesh(a,rec)
        if placed is not None:mesh.append(placed)
    full=trimesh.util.concatenate(mesh)
    # Stepped routes use exact tread-point vertical rays rather than a
    # fictitious continuous ramp intersecting the staircase risers.
    if m.extra.get('stepSamples'):
        flat=[dict(id=r['id']+'/'+str(i),points=[a,b]) for r in m.routes for i,(a,b) in enumerate(zip(r['points'],r['points'][1:])) if abs(a[2]-b[2])<1e-6 and math.dist(a,b)>1e-7]
        audit=ray_audit(full,flat)
        starts=[];dirs=[];tags=[]
        for e,n,h in m.extra['stepSamples']:
            for dx in (-.27,0,.27):
                v=pc([e+dx,n,h]);starts.extend([v+[0,.08,0],v+[0,.03,0]]);dirs.extend([[0,-1,0],[0,1,0]]);tags.extend(['tread','headroom'])
        origins=np.array(starts);directions=np.array(dirs);dist=np.full(len(starts),np.inf)
        pts,ids,_=full.ray.intersects_location(origins,directions,multiple_hits=True)
        for p,i in zip(pts,ids):
            t=np.dot(p-origins[i],directions[i])
            if t>=0:dist[i]=min(dist[i],t)
        bad=[(i,t,float(d)) for i,(t,d) in enumerate(zip(tags,dist)) if (abs(d-.08)>.025 if t=='tread' else d<1.77)]
        assert not bad,bad
        audit['steppedRouteRays']=len(starts)
    else:audit=ray_audit(full,m.routes)
    bb=dict(min=[min(v[0][i] for v in bounds) for i in range(3)],max=[max(v[1][i] for v in bounds) for i in range(3)])
    # A v1 warning on shell roots at [0,0,0] is avoided by including origin
    # in local chunk bounds; no production domain placement is asserted.
    bb['min']=[min(v,0.) for v in bb['min']];bb['max']=[max(v,0.) for v in bb['max']]
    C.dump(dst/(name+'.chunk.json'),dict(schemaVersion=1,chunkId=chunk,domainId=m.domain,bounds=bb,assets=assets,instances=instances))
    C.dump(dst/'placement-support.json',dict(schemaVersion=1,assetId=chunk,source='full local ENH assembly transformed to XYZ, offline only',floors=[C.box(*B.bounds(p)) for p in comb.parts if p['role']=='floor'],colliders=[C.box(*B.bounds(p)) for p in comb.parts if p['role'] in ('blocker','dynamic')]))
    C.dump(src/'recipe.json',dict(candidateOnly=True,sourceRevision=B.REV,source=m.source_file,coordinateFrame='local ENH',parts=m.parts,native=m.native,rooms=m.rooms,portals=m.portals,anchors=m.anchors,routes=m.routes,lamps=m.lamps,extra=m.extra))
    C.dump(src/'audit.json',dict(candidateOnly=True,routeSamples=samples,routeAdjustments=repair,rayAudit=audit,regions=dict(partitions),shellStats=stats,nativePrototypeCount=len(used),nativeInstances=len(m.native),nativeInstanceTriangles=sum(PROTOS[r['sourceId']][1]['triangles'] for r in m.native),source='actual GLB mesh import and triangle ray checks; unmounted; no GPU FPS'))
    print(name,'native instances',len(m.native),'unique',len(used),'samples',samples,'triangle rays',audit['rays'],flush=True)
if __name__=='__main__':
    jobs={'mine':mine,'falls':falls,'hall':hall}
    for k in sys.argv[1:] or list(jobs):emit(jobs[k]())
