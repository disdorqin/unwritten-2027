"""C-P02/P03 local authoring recipes. Uses only the C offline asset writer,
never mounts any asset or changes the old game. Run with p02 or p03.
"""
import importlib.util, pathlib, sys, math, collections, copy, random
spec=importlib.util.spec_from_file_location('underground_build',pathlib.Path(__file__).with_name('underground-build.py'))
B=importlib.util.module_from_spec(spec);spec.loader.exec_module(B)
Model,emit=B.Model,B.emit
def model(name,domain,src='vki_rooms_mine.py'):
    m=Model(name,domain,src);m.textured=True;return m
def enclosure(m,r,x0,x1,n0,n1,h=0,ceiling=3.6,door=1.5,front=True,mat='stone'):
    # True outer wall, lintel and lateral openings. Full-height rear walls;
    # roof blocks clearance but is not claimed as walkable support.
    e=(x0+x1)/2;n=(n0+n1)/2;w=x1-x0;d=n1-n0
    m.slab(r,x0,x1,n0,n1,h,'floor')
    for x,y,ww,dd in [(x0,n,.28,d),(x1,n,.28,d),(e,n1,w,.28)]:
        m.wall(r,x,y,h,ww,dd,ceiling,mat)
    if front:
        for lo,hi in [(x0,e-door/2),(e+door/2,x1)]:
            m.wall(r,(lo+hi)/2,n0,h,hi-lo,.28,ceiling,mat)
        m.wall(r,e,n0,h+2.25,door,.28,ceiling-2.25,'wood')
        for x in (e-door/2-.07,e+door/2+.07):m.box(r,'beam',x,n0-.16,h+1.125,.12,.18,2.25,'decor')
        m.box(r,'beam',e,n0-.16,h+2.32,door+.3,.20,.16,'decor')
    else:m.wall(r,e,n0,h,w,.28,ceiling,mat)
    m.box(r,'rock',e,n,h+ceiling+.18,w+.22,d+.22,.36,'blocker')
    for x in (x0+.4,x1-.4):
        m.box(r,'beam',x,n,h+ceiling-.16,.28,d-.3,.30,'blocker')
        m.lamp(r,x,n0+2.1,h+2.5)
    for y in (n0+1,n1-1):m.box(r,'beam',e,y,h+ceiling-.16,w-.4,.28,.30,'blocker')
    m.room(r,[[x0,n0,h],[x1,n1,h+ceiling]])
    return [e,n0, h]
def rack(m,r,e,n,h=0):
    for x in (-.72,.72):
        m.box(r,'beam',e+x,n,h+1.2,.12,.62,2.4,'blocker')
    for y in (.38,1.05,1.73,2.25):
        m.box(r,'wood',e,n,h+y,1.55,.64,.09,'blocker')
        for i in range(3):m.box(r,'wood',e-.5+i*.5,n,h+y+.14,.26,.34,.22,'decor',True)
def bench(m,r,e,n,h=0):
    B.table(m,r,e,n,h,2.3,1.0)
    m.box(r,'iron',e+.65,n,h+.96,.43,.45,.22,'decor')
    m.box(r,'wood',e-.52,n,h+.93,.6,.24,.18,'decor')
def barrel(m,r,e,n,h=0):
    m.prism(r,'wood',e,n,h,.40,.4,.92,12,.91,'blocker')
    for z in (.16,.68):m.prism(r,'iron',e,n,h+z,.414,.414,.07,12,1,'decor',True)
def gem(m,r,e,n,h=0,size=1):
    # lower faceted shaft + pointed cap (single material family)
    for x,y,scale in [(0,0,1),(.36,.23,.65),(-.34,.16,.48)]:
        rr=size*.25*scale
        m.prism(r,'crystal',e+x*size,n+y*size,h,rr,rr,size*.64*scale,6,.72,'decor',scale<1,angle=.22)
        m.prism(r,'crystal',e+x*size,n+y*size,h+size*.64*scale,rr*.72,rr*.72,size*.40*scale,6,0,'decor',scale<1,angle=.22)
def building(name,use):
    m=model(name,'underground/mine');m.dependencies=['vki_tex.py']
    r='interior';p=enclosure(m,r,0,9,0,9,ceiling=3.8)
    m.slab('porch',3,6,-2,0,0,'stone')
    m.box('door-leaf','wood',3.82,.69,1.1,.12,1.4,2.2,'dynamic',False,'leaf')
    m.anchor('hinge',[3.82,0,0])
    # The central 2m aisle and the exit remain clear in every furnished use.
    if use=='canteen':
        for n in (2.7,6.0):
            B.table(m,r,1.6,n,0,1.65,1.05);B.table(m,r,7.4,n,0,1.65,1.05)
            for e in (.55,2.65,6.35,8.45):m.box(r,'wood',e,n,.26,.43,.75,.50,'blocker')
        m.box(r,'stone',1.4,8,.65,2.0,.95,1.3,'blocker')
        m.box(r,'warm',1.4,7.49,.65,.7,.05,.5,'decor')
        barrel(m,r,7.5,8)
    elif use=='tools':
        for e in (1.65,7.3):
            for n in (2.65,6.0):bench(m,r,e,n)
        rack(m,r,1.4,8.1);rack(m,r,7.4,8.1)
        for x in (1.0,1.4,1.8):m.box(r,'iron',x,7.74,1.4,.09,.12,.9,'decor',True)
    elif use=='infirmary':
        for e in (1.35,7.6):
            for n in (2.25,6.2):B.bed(m,r,e,n,0)
        rack(m,r,1.35,8.2);B.table(m,r,7.3,8,0,1.4,.75)
        for e in (2.3,6.7):m.box(r,'cloth',e,4.3,1.45,.08,1.4,1.6,'blocker')
    else:raise ValueError(use)
    m.anchor('entry',[4.5,-1.4,0]);m.anchor('return',[4.5,-1.4,0]);m.anchor(use,[4.5,7.6,0])
    m.portal('porch',r,p,1.5,2.25,'dynamicDoor')
    m.route('enter-use-return',[[4.5,-1.4,0],[4.5,7.6,0],[4.5,-1.4,0]])
    m.extra={'use':use,'doorState':'open-preview; unbound','kinds':{'door-leaf':'dynamic-interactive'}}
    return m
def translated(m,offset):
    result=[]
    for p in m.parts:
        b=copy.deepcopy(p);b['c']=[a+d for a,d in zip(b['c'],offset)]
        if 'faces' in b:b['faces']=[[[a+d for a,d in zip(v,offset)] for v in face] for face in b['faces']]
        result.append(b)
    return result
def campus(buildings):
    m=model('camp-campus','underground/mine')
    # Genuine street and continuous roof, independent house prototypes.
    m.slab('street',0,52,0,8,0,'stone');m.slab('rear',0,52,20,27,0,'floor')
    for x0,x1 in [(0,5.8),(8.2,18),(21,30),(33,42),(45,52)]:m.slab('street',x0,x1,8,10,0,'stone')
    m.room('street',[[0,0,0],[52,10,8]]);m.room('rear',[[0,20,0],[52,27,8]])
    for x0,x1 in [(0,3),(11,15),(24,27),(36,39),(48,52)]:m.slab('alleys',x0,x1,10,20,0,'stone')
    for x0,x1 in [(15,24),(27,36),(39,48)]:m.slab('rear',x0,x1,19,20,0,'stone')
    for e in (6,18,30,42,49):m.lamp('street',e,2.8,3.2)
    for e in range(2,53,4):
        m.box('ceiling','rock',e,13.5,8.2,4,27,.4,'blocker')
    for e,n,w,d in [(26,0,52,.38),(26,27,52,.38),(52,13.5,.38,27),(0,1.5,.38,3),(0,17,.38,20)]:
        m.wall('shell',e,n,0,w,d,8,'rock')
    m.anchor('mine-connector',[.8,5.5,0]);m.anchor('return',[.8,5.5,0]);m.route('street-loop',[[.8,5.5,0],[50,5.5,0],[50,23,0],[1.5,23,0],[1.5,5.5,0],[.8,5.5,0]])
    placements=[]
    combined=Model('camp-assembly-check','underground/mine','vki_rooms_mine.py');combined.parts=list(m.parts)
    for b,x in zip(buildings,[3,15,27,39]):
        offset=[x,10,0];combined.parts.extend(translated(b,offset))
        points=[[p[0]+x,p[1]+10,p[2]] for p in b.routes[0]['points']]
        path=[[.8,5.5,0],[points[0][0],5.5,0]]+points+[[points[0][0],5.5,0],[.8,5.5,0]]
        combined.route('visit-'+b.name,path)
        placements.append(dict(assetPack=b.name,localOffset=offset,entry=points[0],doorState='unbound'))
        m.portal('street',b.name,points[0],1.4,2.25)
    count=B.validate(combined)
    m.extra={'layoutPlacements':placements,'assembledRouteSamples':count,'assemblyAuthority':'unplaced','originalMineConnector':'survey-only; old return unchanged'}
    return m
def find_path(cells,start,goal):
    q=collections.deque([start]);prev={start:None}
    while q:
        p=q.popleft()
        if p==goal:
            result=[]
            while p is not None:result.append(p);p=prev[p]
            return result[::-1]
        for x,y in ((p[0]-1,p[1]),(p[0]+1,p[1]),(p[0],p[1]-1),(p[0],p[1]+1)):
            if (x,y) in cells and (x,y) not in prev:prev[(x,y)]=p;q.append((x,y))
    raise ValueError('no topology route')
def cave_falls():
    rows,cfg=B.source('vki_rooms_water.py','VKI_Cave_Falls')
    m=model('cave-falls','underground/mine-2','vki_rooms_water.py');m.dependencies=['vki_fam_water.py','vki_tex.py']
    cells={(x,y):v for y,row in rows.items() for x,v in enumerate(row) if v!='##'}
    hazard={'vv','~~','ss'};start=(0,3);goal=(15,5)
    eligible={p for p,v in cells.items() if v not in ('vv','~~')}
    path=find_path(eligible,start,goal)
    dry=set(path);roof=5.6
    for (x,y),v in sorted(cells.items()):
        r='west-cave' if x<7 else 'confluence' if x<12 else 'east-cave'
        e=(x+.5)*1.5;n=(y+.5)*1.5
        if v not in hazard or (x,y) in dry:
            m.slab(r,x*1.5,(x+1)*1.5,y*1.5,(y+1)*1.5,0,'wood' if v in ('ss','==') else 'stone')
        if v in ('ss','~~','vv'):
            h=-1.2 if v=='vv' else -.55
            m.box('water','water',e,n,h,1.5,1.5,.035,'decor')
        m.box(r,'rock',e,n,roof+.15,1.5,1.5,.3,'blocker')
        for dx,dy in [(1,0),(-1,0),(0,1),(0,-1)]:
            adjacent=(x+dx,y+dy)
            if adjacent in cells:continue
            if (x==0 and dx==-1 and y in (2,3)) or (x==15 and dx==1 and y in (4,5)):continue
            m.wall(r,e+dx*.75,n+dy*.75,0,.25 if dx else 1.5,1.5 if dx else .25,roof,'rock')
        if v in ('CR','SM','MG') and (x,y) not in dry:gem(m,r,e,n,0,.9)
        if v in ('ss','==') and (x,y) in dry:
            # Dry deck edge rails at only the actual exposed sides.
            for dx,dy in [(1,0),(-1,0),(0,1),(0,-1)]:
                p=(x+dx,y+dy)
                if p in cells and cells[p] in hazard and p not in dry:
                    m.box(r,'beam',e+dx*.70,n+dy*.70,.6,.10 if dx else 1.5,1.5 if dx else .10,1.2,'blocker')
    # Upper spring and tributary follow the source waterfall props.
    for e,n,z in [(6.75,13.5,3.4),(1.5,8.25,2.8)]:
        m.box('water','water',e,n,z/2,.65,.14,z,'decor')
        for x in (-.20,0,.20):m.prism('water','plaster',e+x,n-.18,-.45,.11,.20,.06,6,1,'decor',True)
    points=[[(x+.5)*1.5,(y+.5)*1.5,0] for x,y in path]
    m.route('source-west-east-dry-return',points+points[-2::-1])
    m.anchor('entry',points[0]);m.anchor('return',points[0]);m.anchor('far-bank',points[-1])
    def room_for(x):return 'west-cave' if x<7 else 'confluence' if x<12 else 'east-cave'
    for r in ['west-cave','confluence','east-cave']:
        cs=[p for p in cells if room_for(p[0])==r]
        m.room(r,[[min(x for x,y in cs)*1.5,min(y for x,y in cs)*1.5,-1.3],[(max(x for x,y in cs)+1)*1.5,(max(y for x,y in cs)+1)*1.5,roof]])
    for a,b in zip(path,path[1:]):
        if room_for(a[0])!=room_for(b[0]):m.portal(room_for(a[0]),room_for(b[0]),[(a[0]+b[0]+1)*.75,(a[1]+b[1]+1)*.75,0],1.5,5.6)
    m.extra={'sourceGrid':[16,10],'waterCells':sum(v in hazard for v in cells.values()),'dryDeckCells':[list(p) for p in path if cells[p]=='ss'],'kinds':{'water':'continuous-visual'},'permissions':'unbound; original -140 water authority preserved'}
    return m
def crystal_hall():
    m=model('crystal-hall','underground/crystal','vki_rooms_water.py')
    m.dependencies=['vki_tex.py','vki_fam_water.py']
    # Ring around real pool plus a continuous central bridge.
    for r,x0,x1,n0,n1 in [('west',0,10,0,18),('east',14,24,0,18),('south',10,14,0,5),('north',10,14,13,18),('bridge',10,14,8,10)]:
        m.slab(r,x0,x1,n0,n1,0,'stone' if r!='bridge' else 'wood')
        m.room(r,[[x0,n0,0],[x1,n1,7]])
    m.box('water','water',12,9,-.65,4,8,.06,'decor')
    for e,n,w,d in [(12,0,24,.4),(12,18,24,.4),(0,2,.4,4),(0,12,.4,12),(24,9,.4,18)]:
        m.wall('shell',e,n,0,w,d,7,'rock')
    for e in range(1,24,2):
        m.box('ceiling','rock',e,9,7.2,2,18,.4,'blocker')
    for n in (5.15,12.85):
        for e in (10.5,12,13.5):m.prism('pool-edge','rock',e,n,-.35,.38,.30,.54,7,.65,'blocker',True)
    for n in (8.08,9.92):
        m.box('bridge','beam',12,n,.61,4,.12,1.22,'blocker')
    for e,n,size in [(2,2,2),(2,15,2.5),(7,3,1.8),(7,15,2.9),(17,3,1.8),(21,14,3.1),(22,3,1.6),(17,15,2.1)]:
        gem(m,'west' if e<12 else 'east',e,n,0,size)
        m.prism('rock-dressing','rock',e+.4,n+.5,0,.75,.65,.45,7,.5,'blocker',True)
    for e,n in [(3,6),(21,6),(3,12),(21,12)]:m.lamp('west' if e<12 else 'east',e,n,3.1)
    m.anchor('entry',[.7,5,0]);m.anchor('return',[.7,5,0]);m.anchor('bridge',[12,9,0])
    p=[[.7,5,0],[5,5,0],[5,9,0],[19,9,0],[19,17,0],[5,17,0],[5,5,0],[.7,5,0]]
    m.route('pool-bridge-and-north-return',p)
    m.portal('west','bridge',[10,9,0],1.84,7);m.portal('bridge','east',[14,9,0],1.84,7)
    m.portal('east','north',[14,16,0],5,7);m.portal('north','west',[10,16,0],5,7)
    m.extra={'kinds':{'water':'continuous-visual'},'legacyMonkey':'preserve old socket and gate; no new collectible'}
    return m
def river_transport():
    m=model('river-transfer','underground/mine-2','vki_rooms_water.py')
    m.dependencies=['vki_fam_water.py','vki_fam_dwarf.py','vki_tex.py']
    for r,x0,x1,n0,n1 in [('near-bank',0,10,0,11),('near-bank',0,1,11,17),('near-bank',9,10,11,17),('near-bank',0,10,17,22),('far-bank',18,28,0,22),('dry-bridge',10,18,19,21)]:
        m.slab(r,x0,x1,n0,n1,0,'wood' if r=='dry-bridge' else 'stone')
    m.box('water','water',14,11,-.36,8,22,.06,'decor')
    for e,n,w,d in [(14,0,28,.35),(14,22,28,.35),(0,2,.35,4),(0,15,.35,14),(28,2,.35,4),(28,15,.35,14)]:
        m.wall('shell',e,n,0,w,d,7,'rock')
    for e in range(1,28,2):m.box('ceiling','rock',e,11,7.2,2,22,.4,'blocker')
    enclosure(m,'pump-room',1,9,11,17,ceiling=4.2,door=1.6)
    # Reachable maintenance aisle, three named physical machine sides.
    for e,n in [(2.3,13.4),(7.5,13.4),(2.3,15.8)]:
        m.box('pump-room','stone',e,n,.25,1.2,1.25,.5,'blocker')
        m.prism('pump-room','iron',e,n,.5,.55,.55,1.2,10,.8,'blocker')
        m.box('pump-room','iron',e,n,1.8,.25,1.3,.16,'decor')
        m.prism('pump-room','gold',e,n,1.65,.26,.26,.16,8,1,'decor',True)
    m.box('pump-room','iron',2.3,15.8,2.8,.16,.16,2,'decor')
    m.box('pump-room','iron',4.9,15.8,3.5,5.2,.16,.16,'decor')
    m.box('pump-room','iron',7.5,15.8,2.8,.16,.16,2,'decor')
    for n in (19.06,20.94):m.box('dry-bridge','beam',14,n,.61,8,.12,1.22,'blocker')
    for e in (10.4,13,15,17.6):m.box('dry-bridge','beam',e,20,-.85,.3,1.9,1.4,'blocker')
    # Bank railings leave only actual docking and bridge openings.
    for e in (9.94,18.06):
        for n0,n1 in [(0.3,6.5),(9.5,19),(21,21.7)]:
            m.box('near-bank' if e<14 else 'far-bank','beam',e,(n0+n1)/2,.6,.12,n1-n0,1.2,'blocker')
    # Independent boat geometry. No fake ride or new authority; static preview
    # at near pier, no player support until the original ferry state is bound.
    m.box('ferry-hull','wood',11.3,8,-.02,2.5,3.2,.26,'decor')
    for e in (10.1,12.5):m.box('ferry-hull','beam',e,8,.20,.14,3.3,.48,'decor')
    for n in (6.5,9.5):m.box('ferry-hull','beam',11.3,n,.20,2.5,.18,.48,'decor')
    m.box('ferry-hull','wood',11.3,8.75,.36,2.15,.40,.16,'decor')
    m.prism('ferry-hull','wood',12.15,7.55,-.1,.055,.055,2.6,8,1,'decor')
    # Transport depot on the far bank with rail, loading carts, racks.
    B.rail(m,'depot',(25,3),(25,17))
    for n in (3.5,14.5):B.cart(m,'depot',25,n)
    rack(m,'depot',26.9,17.8);barrel(m,'depot',26.3,5.8)
    m.box('depot','wood',25.8,19,.8,3.0,1.7,1.6,'blocker')
    for e,n in [(2,4),(8,8),(3,19),(22,8),(22,19),(26,13)]:m.lamp('near-bank' if e<14 else 'far-bank',e,n,3.2)
    m.anchor('entry',[.7,5.5,0]);m.anchor('return',[.7,5.5,0]);m.anchor('near-dock',[9.25,8,0]);m.anchor('far-dock',[18.75,8,0])
    for i,p in enumerate(([4.5,13.4,0],[5.5,13.4,0],[4.5,15.8,0])):m.anchor('maintenance-'+str(i+1),list(p))
    m.anchor('ferry-request',[9.25,8,0]);m.anchor('dry-bridge',[14,20,0])
    p=[[.7,5.5,0],[5,5.5,0],[5,10,0],[5,14,0],[5,15.8,0],[5,14,0],[5,10,0],[5,8,0],[9.25,8,0],[8.5,8,0],[8.5,9.8,0],[9.5,10,0],[9.5,20,0],[20,20,0],[20,8,0],[18.75,8,0]]
    # route uses dry bank width east of pump; may be corrected after actual sweep.
    m.route('pump-near-dock-dry-bridge-far-dock-return',p+p[-2::-1])
    for r,lo,hi in [('near-bank',[0,0,0],[10,22,7]),('far-bank',[18,0,0],[28,22,7]),('dry-bridge',[10,19,0],[18,21,7])]:m.room(r,[lo,hi])
    m.portal('near-bank','pump-room',[5,11,0],1.6,2.25);m.portal('near-bank','dry-bridge',[10,20,0],1.76,7);m.portal('dry-bridge','far-bank',[18,20,0],1.76,7)
    m.extra={'kinds':{'water':'continuous-visual','ferry-hull':'dynamic-interactive'},'requests':{'pump':'original U17; unbound','ferry':'original ferry runtime; unbound','return':'original return network; unbound'},'allWaterDryBypass':True}
    return m
def run_p02():
    houses=[B.lodge(),building('camp-canteen','canteen'),building('camp-tool-house','tools'),building('camp-infirmary','infirmary')]
    for m in houses[1:]+[campus(houses),cave_falls(),crystal_hall(),river_transport()]:emit(m)
if __name__=='__main__':
    if len(sys.argv)==2 and sys.argv[1]=='p02':run_p02()
    else:raise SystemExit('usage: underground-expansion.py p02')
