"""CR2/CR3 physical underground cells, reuse the existing C native pipeline.
All coordinates are unmounted local ENH; old candidates remain intact.
Proof is compositional: actual individual routes + actual two-mesh seam tests.
"""
from pathlib import Path
import importlib.util,copy,math,sys,json,hashlib,collections
import numpy as np
import trimesh
from PIL import Image,ImageDraw
def load(name,file):
    s=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(s);s.loader.exec_module(m);return m
L=load('link','underground-mine-camp-link.py');F,B,C=L.F,L.B,L.C
Z=load('finish','underground-finish.py');B.PALETTE.update(Z.B.PALETTE)
CAP=load('capacity','underground-capacity.py')
CITY=load('city','underground-city-assembly.py')
SIZE=48.;MID=24.;DIR={'W':(-1,0),'E':(1,0),'S':(0,-1),'N':(0,1)}
OPP={'W':'E','E':'W','N':'S','S':'N'}
ROOT=B.SRC/'scale-r2'
def digest(o):return C.sha(json.dumps(o,sort_keys=True,separators=(',',':')).encode())
def portalpoint(side,inset=0,axis=MID):
    return {'W':[inset,axis,0],'E':[SIZE-inset,axis,0],'S':[axis,inset,0],'N':[axis,SIZE-inset,0]}[side]
def model(name,domain,source='vki_rooms_mine.py'):
    m=B.Model('r2-'+name,domain,source);m.native=[];return m
def attach(m,r,key,e,n,h=0,yaw=0,scale=(1,1,1),tag=None):
    return F.attach(m,r,key,e,n,h,yaw,scale,tag=tag or key)
def slab_without(m,r,holes,x0=0,x1=SIZE,y0=0,y1=SIZE,h=0):
    xs=sorted({x0,x1,*[p for a,b,c,d in holes for p in (a,c)]})
    ys=sorted({y0,y1,*[p for a,b,c,d in holes for p in (b,d)]})
    for a,c in zip(xs,xs[1:]):
        for b,d in zip(ys,ys[1:]):
            if any(x<=((a+c)/2)<=z and y<=((b+d)/2)<=w for x,y,z,w in holes):continue
            m.slab(r,a,c,b,d,h,'stone')
def shell(m,opens,roof=7.,holes=(),stone=False):
    mat='stone' if stone else 'rock'
    slab_without(m,'floor',holes)
    for e in range(0,48,12):
        for n in range(0,48,12):m.box('ceiling',mat,e+6,n+6,roof+.2,12,12,.4,'blocker')
    # Real full-height walls; at a declared portal an actual aperture.
    for side in DIR:
        centers=opens.get(side,[]);spans=[];last=0.
        for center,width in sorted(centers):
            spans.append((last,center-width/2));last=center+width/2
        spans.append((last,SIZE))
        for a,b in spans:
            if b-a<.01:continue
            p=portalpoint(side,0,(a+b)/2)
            m.wall('wall-'+side,p[0],p[1],0,.36 if side in 'WE' else b-a,b-a if side in 'WE' else .36,roof,mat)
            # Sparse original rock faces with unchanged conservative backing.
            for v in np.arange(a+2.0,b-1.0,4.5):
                p=portalpoint(side,.18,float(v));yaw={'S':0,'N':180,'W':-90,'E':90}[side]
                if not stone:attach(m,'wall-'+side,'Rock_Cave_FFOO_'+('ABC'[int(v)%3]),p[0],p[1],0,yaw,(1.5,.55,min(roof/3,2.5)),tag='rock-face')
        for center,width in centers:
            p=portalpoint(side,0,center)
            m.wall('wall-'+side,p[0],p[1],3.8,.36 if side in 'WE' else width,width if side in 'WE' else .36,roof-3.8,mat)
            m.portal('room',side,p,width,3.8)
            # Stone jamb or timber frame outside the actual clear opening.
            for x in (center-width/2-.23,center+width/2+.23):
                p=portalpoint(side,.24,x)
                m.box('wall-'+side,'stone' if stone else 'beam',p[0],p[1],1.9,.42,.42,3.8,'blocker')
    m.room('room',[[0,0,0],[SIZE,SIZE,roof]])
    for e,n in ((10,10),(38,10),(10,38),(38,38)):
        if stone:attach(m,'pillars','Prop_Pillar_Dwarf_Full',e,n,0,0,(1.15,1.15,roof/3),tag='pillar')
        else:attach(m,'pillars','Prop_RockPillar_Full',e,n,0,0,(1.4,1.4,roof/3),tag='pillar')
    for e,n in ((8,19),(40,19),(8,29),(40,29)):
        m.lamp('lamps',e,n,3.1)
def open_routes(m,opens,center=[MID,MID,0]):
    m.anchor('activity',center)
    for side,items in opens.items():
        for k,(axis,width) in enumerate(items):
            p=portalpoint(side,.65,axis)
            # Dogleg to centre where an opening is offset from the main axis.
            q=[center,[p[0],center[1],0],p] if side in 'NS' else [center,[center[0],p[1],0],p]
            m.anchor(side+str(k),p);m.route('walk-'+side+str(k),q+q[-2::-1])
def plain_open(sides):return {s:[(MID,5.)] for s in sides}
def furnishing(m,kind):
    # Each cluster has distinct actual facilities, side aisles remain free.
    if kind in ('sorting','depot','workshop','warehouse','repair','industrial'):
        for e in (13,35):
            for n in (6,13,34,42):
                attach(m,'fixtures','Prop_Mine_Bench' if kind in ('sorting','workshop','repair') else 'Prop_Mine_OrePile',e,n,0,0,tag=kind)
        for e in (6,42):
            for n in (7,41):attach(m,'fixtures','Prop_Mine_Cart_Ore',e,n,0,0,tag='parked-cart')
        # Actual equipment tables and separate control/handling requests.
        for e in (15,33):
            B.table(m,'fixtures',e,16,0,3.2,1.4)
        m.anchor('handling-stand',[24,16,0]);m.route('handling-return',[[24,24,0],[24,16,0],[24,24,0]])
    elif kind in ('gold','iron','deep-stope','crystal','geology'):
        ore={'gold':'Prop_Vein_Gold','iron':'Prop_Vein_Iron','deep-stope':'Prop_Vein_Iron','crystal':'Prop_Crystals','geology':'Prop_Crystals'}[kind]
        for e in (5,43):
            for n in (5,12,36,43):
                attach(m,'deposits',ore,e,n,0,90 if e<24 else -90,(1.2,1.2,1.1),tag='old-ore-visual-unbound')
        for e in (14,34):
            for n in (9,39):attach(m,'deposits','Prop_Crystals',e,n,0,0,(1.4,1.4,2.),tag='crystal')
        m.anchor('workface-stand',[24,11,0]);m.route('workface-return',[[24,24,0],[24,11,0],[24,24,0]])
    elif kind in ('market','ritual','treasury','archives','guard','palace-wing','ship-approach','gate','civic','residential'):
        for e in (14,34):
            for n in (12,36):
                key='Prop_Statue_DwarfKing' if kind in ('ritual','gate','treasury','ship-approach') else 'Prop_Brazier_Dwarf'
                attach(m,'ornament',key,e,n,0,0,tag=kind)
        for e in (7,41):
            for n in (7,41):
                if kind in ('archives','market','civic'):B.table(m,'ornament',e,n,0,3,1.5)
                else:attach(m,'ornament','Prop_Brazier_Dwarf',e,n,0,0,tag='brazier')
        if kind in ('treasury','ship-approach'):
            # Closed relic display chamber, never a new collectible or
            # passage into the original locked core.
            m.wall('relic-wall',12,41,0,12,.4,4.2,'stone')
            for e in (6,18):m.wall('relic-wall',e,44,0,.4,6,4.2,'stone')
            m.wall('relic-wall',12,47,0,12,.4,4.2,'stone')
            m.box('relic-vault','iron',12,44,1.2,6,3,2.4,'blocker')
            m.anchor('sealed-relic-view',[12,39.4,0]);m.route('sealed-relic-return',[[24,24,0],[24,39.4,0],[12,39.4,0],[24,39.4,0],[24,24,0]])
    elif kind=='rest':
        for e in (10,38):
            for n in (8,40):B.bed(m,'rest',e,n,0);B.table(m,'rest',e+2,n,0)
    else:raise ValueError(kind)
def rails(m,sides):
    # VKI 1.5m track lattice; ports at 0/48, centre 24. Curve
    # native default joins east/south. Junction native default N/S/E?
    # Source mine records establish tee 0 -> E/W/S, 180 -> E/W/N.
    s=set(sides)
    for side in sorted(s):
        dx,dy=DIR[side]
        for k in range(1,16):
            attach(m,'track','Overlay_Track_Straight',MID+dx*k*1.5,MID+dy*k*1.5,0,90 if dx else 0,tag='rail')
        # One boundary tile for E/N only, no duplicated joint.
        if side in ('E','N'):attach(m,'track','Overlay_Track_Straight',MID+dx*24,MID+dy*24,0,90 if dx else 0,tag='rail-seam')
    if len(s)==4:key,yaw='Cross',0
    elif len(s)==3:
        key='Tee';yaw={'N':0,'S':180,'W':90,'E':-90}[next(iter(set(DIR)-s))]
    elif len(s)==2:
        if s=={'W','E'}:key,yaw='Straight',90
        elif s=={'N','S'}:key,yaw='Straight',0
        else:key,yaw='Curve',{frozenset(('E','S')):0,frozenset(('E','N')):90,frozenset(('W','N')):180,frozenset(('W','S')):-90}[frozenset(s)]
    elif len(s)==1:key,yaw='End',{'S':0,'N':180,'E':90,'W':-90}[next(iter(s))]
    else:return
    attach(m,'track','Overlay_Track_'+key,MID,MID,0,yaw,tag='rail-junction')
    m.extra['railPorts']=sorted(s)
def emit(m):
    # Keep immutable old versions, reuse already verified identical inputs.
    key=digest([m.name,m.domain,m.parts,m.native,m.routes,m.rooms,m.portals,m.anchors,m.lamps,m.extra,C.sha(Path(F.__file__).read_bytes()),C.sha(Path(B.__file__).read_bytes()),C.sha(Path(C.__file__).read_bytes()),C.sha((C.SRC/'compiled-catalog.json').read_bytes())])
    out=F.SRC/m.name;receipt=out/'scale-cache.json'
    if receipt.exists() and C.read(receipt).get('key')==key:
        base,man,r,c=L.load_pack(m.name,True)
        files=[B.ROOT/'public'/l['uri'].lstrip('/') for a in man['assets'] for l in a['visual']['lods']]
        files += [B.ROOT/'public'/a['collision']['uri'].lstrip('/') for a in man['assets']]
        old=C.read(receipt)
        if all(p.is_file() and C.sha(p.read_bytes())==old['outputs'].get(str(p.relative_to(B.ROOT)).replace('\\','/')) for p in files):
            print('SCALE_CACHE_HIT',m.name,flush=True);return
    F.emit(m)
    B.preview(m,out/'plan-preview.png')
    # Near geometry preview of the authored shell, explicitly not a game
    # screenshot. Native textured view uses existing Cycles adapter later.
    if m.name.startswith('r2-city-house-'):eye=[4.5,.85,1.65];target=[4.5,7.6,1.6]
    else:eye=[24,20,1.65];target=[24,32,2.]
    B.near_preview(m,out/'shell-near-preview.png',eye,target)
    base,man,r,c=L.load_pack(m.name,True)
    paths={B.ROOT/'public'/l['uri'].lstrip('/') for a in man['assets'] for l in a['visual']['lods']}
    paths.update(B.ROOT/'public'/a['collision']['uri'].lstrip('/') for a in man['assets'])
    C.dump(receipt,dict(key=key,outputs={str(p.relative_to(B.ROOT)).replace('\\','/'):C.sha(p.read_bytes()) for p in sorted(paths)}))
def grid(domain,prefix,layout,origin,external,rail=False,stone=False):
    """layout (x,y): kind. external maps cell to extra open side(s)."""
    cells=[]
    for (x,y),kind in sorted(layout.items()):
        sides=[s for s,(dx,dy) in DIR.items() if (x+dx,y+dy) in layout]+external.get((x,y),[])
        opens=plain_open(sides);m=model(prefix+'-'+kind+'-'+str(x)+'-'+str(y),domain,'vki_rooms_dwarf.py' if stone else 'vki_rooms_mine.py')
        shell(m,opens,8.5 if stone else 6.8,stone=stone);furnishing(m,kind);open_routes(m,opens)
        if rail:rails(m,sides)
        m.extra.update(function=kind,localPorts=opens,authority='unbound; no new ore, story, transport or key')
        emit(m);cells.append(dict(pack=m.name,offset=[origin[0]+SIZE*x,origin[1]+SIZE*y,0],xy=[x,y],kind=kind,opens=opens))
    return cells
def placed_pack(name,off,tag=None):
    base,m,r,c=L.load_pack(name,True)
    ch=L.positioned_chunk(base,m,tag or name,off);return ch,r,c
def mesh_of(ch,p):
    assets={a['assetId']:a for a in ch['assets']};mesh=[]
    center=F.pc(p);lo=center+[-2.5,-.5,-2.5];hi=center+[2.5,2.2,2.5]
    for i in ch['instances']:
        a=assets[i['assetId']]
        if a['kind']=='continuous-visual':continue
        t=i['transform'];bb=a['visual']['bounds'];q=t['rotation']
        # A ENH quaternion transforms all eight exact asset bounding corners.
        mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])[:3,:3]
        corners=np.array([[x,y,z] for x in (bb['min'][0],bb['max'][0]) for y in (bb['min'][1],bb['max'][1]) for z in (bb['min'][2],bb['max'][2])])
        s=t['scale'];pts=(corners*np.array([s[0],s[2],s[1]]))@mat.T+t['position']
        xyz=pts[:,[0,2,1]]*np.array([1,1,-1])
        if np.any(xyz.max(0)<lo) or np.any(xyz.min(0)>hi):continue
        v=L.instance_mesh(a,i);tri=v.triangles
        keep=np.all(tri.max(1)>=lo,axis=1)&np.all(tri.min(1)<=hi,axis=1)
        if np.any(keep):mesh.append(v.submesh([np.flatnonzero(keep)],append=True,repair=False))
    assert mesh,(ch['chunkId'],p)
    return trimesh.util.concatenate(mesh)
def pair_check(ch1,c1,off1,ch2,c2,off2,p,side,half=1.3):
    # 1.8 m on either side, actual physical seam (not duplicate cell proof).
    dx,dy=DIR[side];a=[p[0]-dx*half,p[1]-dy*half,p[2]];b=[p[0]+dx*half,p[1]+dy*half,p[2]]
    routes=[dict(id='physical-seam',points=[a,b,a])]
    comb=B.Model('seam','underground/mine','vki_rooms_mine.py')
    L.add_collision_model(comb,c1,off1,'a');L.add_collision_model(comb,c2,off2,'b');comb.routes=routes
    count=B.validate(comb)
    mesh=trimesh.util.concatenate([mesh_of(ch1,p),mesh_of(ch2,p)])
    ray=F.ray_audit(mesh,routes)
    return dict(samples=count,rays=ray['rays'],failed=0,route=routes[0]['points'])
def select(name):
    return C.read(B.SRC/'native-assembly'/name/'assembly.json')
def cost(chunks):
    return {k:v for k,v in CAP.asset_cost(chunks).items() if k!='resourceUris'}
def write_world(group,domain,cells,base=None,extras=(),seams=(),extra_data=None):
    """Existing selected base is included by exact reference; new geometry
    and original separate S stay explicit, not a visual-only world."""
    root=ROOT/group;root.mkdir(parents=True,exist_ok=True)
    chunks=list(base['chunks']) if base else [];ports=list(base.get('portals',[])) if base else [];placements=list(base.get('placements',[])) if base else []
    placed={};records=[];proofs=[];supports=[]
    for cell in cells:
        name=cell['pack'];off=cell['offset'];ch,r,c=placed_pack(name,off)
        chunks.append(ch);placements.append(dict(pack=name,offsetENH=off,chunkId=ch['chunkId'],source='native-fusion'))
        placed[name]=(ch,c,off,r)
        records.append(dict(pack=name,offsetENH=off,kind=cell['kind'],rooms=r['rooms'],localAnchors=r['anchors'],localRoutes=r['routes'],ports=cell['opens']))
        supports.append(dict(chunkId=ch['chunkId'],localSidecar='/models/world-v4/underground/native-fusion/'+name+'/placement-support.json',offsetENH=off,authority='unbound'))
    for name,off,tag in extras:
        ch,r,c=placed_pack(name,off,tag);chunks.append(ch);placed[tag or name]=(ch,c,off,r)
        placements.append(dict(pack=name,offsetENH=off,chunkId=ch['chunkId'],source='native-fusion'))
        supports.append(dict(chunkId=ch['chunkId'],localSidecar='/models/world-v4/underground/native-fusion/'+name+'/placement-support.json',offsetENH=off,authority='unbound'))
    if base:
        for p in base['placements']:
            name=p['pack'];off=p.get('offsetENH',p.get('localOffset'))
            if name=='warrior-three-source-annex':continue
            ch=next((q for q in chunks if q['chunkId']==p['chunkId']),None)
            if ch is None:continue
            native=(F.OUT/name/(name+'.chunk.json')).exists()
            _,_,r,c=L.load_pack(name,native)
            # Retain the unique placed-instance alias as well as the source
            # pack name. Repeated dwelling prototypes have different offsets.
            placed[name]=(ch,c,off,r)
            alias=p['chunkId'].removeprefix('uw.c.connected.')
            placed[alias]=(ch,c,off,r)
    cellsxy={tuple(c['xy']):c for c in cells if 'xy'in c}
    pairs=[]
    for (x,y),a in cellsxy.items():
        for s in ('E','N'):
            dx,dy=DIR[s];b=cellsxy.get((x+dx,y+dy))
            if b:
                for (axis,w) in a['opens'].get(s,[]):
                    assert any(abs(axis-k)<.01 for k,v in b['opens'].get(OPP[s],[]))
                    p=L.offset_points([portalpoint(s,0,axis)],a['offset'])[0];pairs.append((a['pack'],b['pack'],p,s))
    pairs+=list(seams)
    for a,b,p,s in pairs:
        c1,d1,o1,r1=placed[a];c2,d2,o2,r2=placed[b]
        proof=pair_check(c1,d1,o1,c2,d2,o2,p,s)
        proofs.append(dict(a=a,b=b,point=p,**proof))
        ports.append(dict(a=c1['chunkId'],b=c2['chunkId'],point=p,width=3.4,height=3.8,authority='unbound'))
    # The graph covers actual route-bearing regions, not an overall filled
    # boundary. Individual base assembly remains preserved and exact.
    ids=[c['chunkId'] for c in chunks];assert len(ids)==len(set(ids))
    bound=dict(min=[min(c['bounds']['min'][i] for c in chunks) for i in range(3)],max=[max(c['bounds']['max'][i] for c in chunks) for i in range(3)])
    world=dict(schemaVersion=1,worldId='uw.c.scale-r2.'+group,domains=[dict(domainId=domain,legacyDomainId=domain,chunks=ids)])
    result=dict(schemaVersion=1,candidateOnly=True,coordinateFrame='local ENH; not world placement',world=world,chunks=chunks,placements=placements,portals=ports,newCells=records,physicalSupport=supports,bounds=bound,authority='unbound',**(extra_data or {}))
    if base:
        for k in ('externalDonor','rooms'):
            if k in base:result[k]=base[k]
    C.dump(root/'assembly.json',result)
    cell_cost=[dict(pack=c['pack'],**cost([placed[c['pack']][0]])) for c in cells]
    C.dump(root/'audit.json',dict(candidateOnly=True,newCells=len(cells),newChunks=len(chunks)-(len(base['chunks']) if base else 0),seams=proofs,bounds=bound,totalCost=cost(chunks),cellCosts=cell_cost,scope='real local per-cell routes and actual two-mesh seams; not runtime or full-world walk'))
    im=Image.new('RGB',(1024,768),(26,28,32));d=ImageDraw.Draw(im);lo=bound['min'];hi=bound['max'];scale=min(930/(hi[0]-lo[0]+1),680/(hi[1]-lo[1]+1))
    def pix(p):return (45+(p[0]-lo[0])*scale,730-(p[1]-lo[1])*scale)
    for c in chunks:
        a,b=c['bounds']['min'],c['bounds']['max'];x,y=pix(a);u,v=pix(b)
        d.rectangle((x,v,u,y),outline='#8c8b80',fill='#4e514b')
    for c in cells:
        x,y=pix([c['offset'][0]+24,c['offset'][1]+24,0]);d.text((x-18,y),c['kind'],fill='white')
    for p in proofs:
        q=pix(p['point']);d.ellipse((q[0]-3,q[1]-3,q[0]+3,q[1]+3),fill='#e8b459')
    d.text((25,12),group+' - actual chunk extent / tested seams, offline',fill='white');im.save(root/'assembly-plan.png')
    print('SCALE_WORLD',group,len(chunks),len(proofs),bound,cost(chunks),flush=True)
    return result
def mine():
    domain='underground/mine'
    layout={(2,1):'sorting',(1,1):'gold',(0,1):'warehouse',(0,0):'repair',(1,0):'iron',(2,0):'rest',(0,2):'deep-stope',(1,2):'geology',(2,2):'crystal'}
    cells=grid(domain,'mine',layout,[-144,-61.5],{(2,1):['E'],(2,2):['E']},rail=True)
    lookup={tuple(c['xy']):c['pack'] for c in cells}
    # Existing crystal entry at [0,5,0]; align with north cell E aperture.
    # Original M1 entry apron extends west .75m; physical seam inspected.
    extras=[('crystal-hall',[0,53.5,0],None)]
    return write_world('mine',domain,cells,select('mine-camp-return-connected'),extras,[(lookup[(2,1)],'mine-m1',[0,10.5,0],'E'),(lookup[(2,2)],'crystal-hall',[0,58.5,0],'E')],dict(railGraph='new connected grid with native rails; original cart movement and switch authority unbound',candidateRailLoop=[lookup[p] for p in [(0,0),(1,0),(2,0),(2,1),(2,2),(1,2),(0,2),(0,1),(0,0)]]))
def river_cell(name,kind,side_ports):
    domain='underground/mine-2';m=model(name,domain,'vki_rooms_water.py')
    # Actual channel void: independent banks, riverbed below water and
    # physical dry bridges. Never use water visual bounds as walkable floor.
    shell(m,side_ports,8.2,holes=[(18,0,30,48)])
    m.box('river-bed','rock',24,24,-2.8,12,48,.5,'blocker')
    m.box('water','water',24,24,-.85,12,48,.08,'decor')
    for e in (18,30):
        m.wall('bank-revetment',e,24,-2.55,.3,48,2.55,'rock')
        for a,b in ((0,5),(9,21),(27,39),(43,48)):
            m.box('bank-rail','iron',e,(a+b)/2,.52,.12,b-a,1.04,'blocker')
    for n in (7,24,41):
        m.slab('dry-bridges',17.5,30.5,n-2,n+2,0,'stone')
        for y in (n-1.94,n+1.94):m.box('dry-bridges','iron',24,y,.55,12,.12,1.1,'blocker')
    # Original waterfalls sit off the navigable bridge surfaces.
    if kind=='upstream':
        for n in (13,33):attach(m,'water','Prop_Waterfall_Rock',24,n,-1.0,0,(2.,1.4,2.4),tag='waterfall')
    elif kind=='gorge':
        for e in (12,36):
            for n in (13,34):attach(m,'banks','Prop_Crystals',e,n,0,0,(1.9,1.9,2.1),tag='crystal')
    elif kind=='docks':
        for e in (15.2,32.8):
            for n in (15,33):
                m.box('dock','wood',e,n,.15,3.2,2.8,.3,'blocker')
                m.box('mooring','iron',e,n-1.8,.45,.22,.22,.9,'blocker')
        m.box('ferry-hull','wood',24,16,-.75,4.5,7,.6,'decor')
        m.box('ferry-deck','wood',24,16,-.36,4.3,6.4,.16,'decor')
        m.extra['kinds']={'ferry-hull':'dynamic-interactive','ferry-deck':'dynamic-interactive'}
        m.anchor('dock-west',[12.9,15,0]);m.anchor('dock-east',[35.1,15,0])
        m.route('west-dock-return',[[8,24,0],[8,15,0],[12.9,15,0],[8,15,0],[8,24,0]])
        m.route('east-dock-return',[[40,24,0],[40,15,0],[35.1,15,0],[40,15,0],[40,24,0]])
    elif kind=='downstream':
        for e in (12,36):
            for n in (13,34):attach(m,'banks','Prop_Mine_Cart_Ore',e,n,0,0,tag='cart')
    # Two independent bank routes join each other at actual bridges.
    # Each north/south aperture has its own matching physical bank.
    m.anchor('bridge',[24,24,0]);m.route('bank-to-bank-return',[[8,24,0],[40,24,0],[8,24,0]])
    m.route('dry-bypass-return',[[8,24,0],[8,7,0],[40,7,0],[40,41,0],[8,41,0],[8,24,0]])
    for side,ports in side_ports.items():
        for k,(axis,w) in enumerate(ports):
            p=portalpoint(side,.65,axis)
            if side in 'NS':
                q=[[axis,24,0],p]
            else:q=[[8 if side=='W' else 40,24,0],p]
            m.anchor(side+str(k),p);m.route('bank-port-'+side+str(k),q+q[-2::-1])
    m.extra.update(function=kind,localPorts=side_ports,waterIndependent=True,authority='unbound; existing water/ferry/pump unchanged')
    emit(m);return m
def river():
    domain='underground/mine-2';cells=[]
    # 4 connected 48m channel clusters, two functional wings and original
    # falls/transfer sections. Both banks cross every longitudinal seam.
    for y,kind in enumerate(['downstream','docks','gorge','upstream']):
        opens={}
        if y>0:opens['S']=[(8,5),(40,5)]
        if y<3:opens['N']=[(8,5),(40,5)]
        if y in (0,1):opens['W']=[(24,5)]
        if y in (1,3):opens['E']=[(24,5)]
        m=river_cell('river-'+kind,kind,opens)
        cells.append(dict(pack=m.name,offset=[0,48*y,0],xy=[0,y],kind=kind,opens=opens))
    for y,kind in [(0,'industrial'),(1,'repair')]:
        opens=plain_open(['E']+(['N'] if y==0 else ['S']))
        m=model('river-'+kind,domain,'vki_rooms_water.py')
        shell(m,opens,7.5);furnishing(m,kind);open_routes(m,opens)
        if kind=='repair':
            for e in (14,34):
                m.box('pump','iron',e,31,1.05,2.2,1.5,2.1,'blocker')
                m.box('pump','iron',e,32.8,1.8,.34,3.5,.34,'decor')
            for j,p in enumerate(([24,30,0],[24,33,0],[24,36,0])):
                m.anchor('maintenance-'+str(j+1),p);m.route('maintenance-'+str(j+1),[[24,24,0],p,[24,24,0]])
        m.extra.update(function=kind,localPorts=opens,authority='unbound')
        emit(m);cells.append(dict(pack=m.name,offset=[-48,48*y,0],xy=[-1,y],kind=kind,opens=opens))
    lookup={tuple(c['xy']):c['pack'] for c in cells}
    extras=[('river-transfer',[48,66.5,0],None),('cave-falls',[48,162.75,0],None)]
    return write_world('river',domain,cells,None,extras,[(lookup[(0,1)],'river-transfer',[48,72,0],'E'),(lookup[(0,3)],'cave-falls',[48,168,0],'E')],dict(originalDepthCandidates=['native-assembly/depth-minus140-to-minus165','native-assembly/depth-minus165-to-minus190'],depthAuthority='not mounted; original analytic slopes untouched'))
def house(kind):
    name='r2-city-house-'+kind
    if kind=='residence':
        m=Z.house(Z.H.residence(),8,10,2);m.name=name;m.domain='underground/warrior-city';return m
    m=B.Model(name,'underground/warrior-city','vki_rooms_dwarf.py');m.native=[]
    r='interior';p=Z.X.enclosure(m,r,0,9,0,9,ceiling=3.8)
    m.slab('porch',3,6,-2,0,0,'stone')
    m.box('door-leaf','wood',3.82,.69,1.1,.12,1.4,2.2,'dynamic',False,'leaf')
    m.room(r,[[0,0,0],[9,9,3.8]])
    m.anchor('hinge',[3.82,0,0]);m.anchor('entry',[4.5,-1.4,0]);m.anchor('return',[4.5,-1.4,0]);m.anchor(kind,[4.5,7.6,0])
    m.portal('porch',r,p,1.5,2.25,'dynamicDoor')
    m.route('use-and-return',[[4.5,-1.4,0],[4.5,7.6,0],[4.5,-1.4,0]])
    if kind=='bath':
        for e in (1.65,7.35):
            m.box('bath-basin','stone',e,5.8,.24,2.3,3.5,.48,'blocker')
            m.box('bath-water','water',e,5.8,.49,1.9,3.1,.025,'decor')
            for n in (4.1,7.5):m.box('bath-basin','stone',e,n,.51,2.3,.24,.15,'blocker')
            for x in (e-1.05,e+1.05):m.box('bath-basin','stone',x,5.8,.51,.20,3.5,.15,'blocker')
            attach(m,r,'Prop_Mine_Bench',e,1.6,0,0,(.8,.8,.8),tag='bath-bench')
        m.extra['kinds']={'bath-water':'continuous-visual'}
    elif kind=='guard':
        for e in (1.4,7.6):
            B.bed(m,r,e,4.,0);B.bed(m,r,e,7.,0)
        B.table(m,r,1.6,1.7,0,1.6,.7);attach(m,r,'Prop_Mine_ToolRack',7.5,1.5,0,0,(.75,.75,.75),tag='guard-rack')
    elif kind=='workshop':
        for e in (1.65,7.35):
            attach(m,r,'Prop_Mine_Bench',e,3.1,0,0,(.85,.85,.85),tag='workbench')
        attach(m,r,'Prop_Forge_Dwarf',1.65,7.2,0,0,(.65,.65,.75),tag='forge')
        attach(m,r,'Prop_Anvil_Dwarf',7.35,7.2,0,0,(.85,.85,.85),tag='anvil')
    else:raise ValueError(kind)
    for e in (1.1,7.9):m.lamp(r,e,4.5,2.8)
    m.extra.update(use=kind,doorState='open-preview; unbound',kinds={**m.extra.get('kinds',{}),'door-leaf':'dynamic-interactive'})
    return Z.house(m,9,9)
def city():
    domain='underground/warrior-city';cells=[];extras=[];seams=[]
    homes={k:house(k) for k in ('bath','guard','workshop','residence')}
    for m in homes.values():emit(m)
    layout={(0,0):('market',['workshop','bath']),(1,0):('civic',['guard','workshop']),(2,0):('gate',[]),(0,1):('residential',['residence','residence']),(1,1):('civic',[]),(2,1):('market',['bath','guard'])}
    origin=[-51.5,-96.]
    for (x,y),(kind,buildings) in sorted(layout.items()):
        sides=[s for s,(dx,dy) in DIR.items() if (x+dx,y+dy) in layout]
        if (x,y)==(1,1):sides+=['N']
        if (x,y)==(2,0):sides+=['E']
        opens=plain_open(sides)
        m=model('city-'+kind+'-'+str(x)+'-'+str(y),domain,'vki_rooms_dwarf.py')
        offsets=[];holes=[]
        for i,k in enumerate(buildings):
            e=3.5+32*i;n=29.5;w,d=(8,10) if k=='residence' else (9,9)
            offsets.append((k,e,n,w,d));holes.append((e,n,e+w,n+d))
        shell(m,opens,9.,holes,stone=True)
        # The new buildings own their interior support, and no column or
        # furniture is allowed inside their building envelopes.
        m.native=[p for p in m.native if not any(a-1.5<p['position'][0]<c+1.5 and b-1.5<p['position'][1]<d+1.5 for a,b,c,d in holes)]
        # South-side distinct market, civic, gate, residential street furnishings.
        for e in (8,16,32,40):
            if kind in ('market','civic'):
                B.table(m,'street-fixtures',e,9,0,2.8,1.2)
                attach(m,'street-fixtures','Prop_Mine_Bench',e,13,0,0,tag='stall')
            else:attach(m,'street-fixtures','Prop_Statue_DwarfKing' if kind=='gate' else 'Prop_Brazier_Dwarf',e,9,0,0,tag=kind)
        open_routes(m,opens)
        off=[origin[0]+48*x,origin[1]+48*y,0]
        for j,(k,e,n,w,d) in enumerate(offsets):
            center=e+w/2;entry=[center,n-1.4,0]
            q=[[24,24,0],[center,24,0],entry];m.route('house-approach-'+str(j),q+q[-2::-1])
            tag=m.name+'-house-'+str(j)
            extras.append((homes[k].name,[off[0]+e,off[1]+n,0],tag))
            seams.append((m.name,tag,[off[0]+center,off[1]+n,0],'N'))
            m.portal('room',tag,[center,n,0],1.4,2.25,'dynamicDoor')
        m.extra.update(function=kind,localPorts=opens,buildings=[dict(use=k,offset=[e,n,0]) for k,e,n,w,d in offsets],authority='unbound')
        emit(m);cells.append(dict(pack=m.name,offset=off,xy=[x,y],kind=kind,opens=opens))
    lookup={tuple(c['xy']):c['pack'] for c in cells}
    extras.append(('dwarf-column-hall',[92.5,-87.6,0],None))
    seams.extend([(lookup[(1,1)],'warrior-terraces-linked',[20.5,0,0],'N'),(lookup[(2,0)],'dwarf-column-hall',[92.5,-72,0],'E')])
    return write_world('city',domain,cells,select('warrior-city-connected'),extras,seams,dict(newAccessibleBuildings=8,previousCBuildings=9,existingDonorHomes=2,donorPolicy='retain original pinned donor homes and threshold evidence; no duplicate D binaries',cityGateCandidate='dwarf-column-hall',scope='three functional districts + prior three terraces; no original palace/forge authority bound'))
def palace():
    domain='underground/palace'
    # Eight actual new connected rooms and original joined processional and
    # guard halls. No alternate entry into the locked original core.
    layout={(0,0):'archives',(1,0):'gate',(2,0):'palace-wing',(0,1):'treasury',(1,1):'ritual',(2,1):'guard',(0,2):'ship-approach',(1,2):'palace-wing',(2,2):'rest'}
    # Keep sealed relic wall away from a through-route; only peripheral
    # relic chamber, never intersect the north portal.
    cells=grid(domain,'palace',layout,[-58,-144],{(1,2):['N']},stone=True)
    lookup={tuple(c['xy']):c['pack'] for c in cells}
    return write_world('palace',domain,cells,select('palace-guard-connected'),(),[(lookup[(1,2)],'palace-processional-linked',[14,0,0],'N')],dict(sealedCore='original guard-vault-ring unchanged, plus separate non-interactive sealed relic exterior',cityInterface='local south gate candidate only, no cross-domain authority'))
if __name__=='__main__':
    globals()[sys.argv[1]]()
