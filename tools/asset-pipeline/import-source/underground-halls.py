"""C-only offline stone architecture and room assemblies. No engine mounts.
Run from registered worktree: python tools/asset-pipeline/import-source/underground-halls.py p03
"""
import importlib.util,pathlib,sys,math,collections,copy
spec=importlib.util.spec_from_file_location('expansion',pathlib.Path(__file__).with_name('underground-expansion.py'))
X=importlib.util.module_from_spec(spec);spec.loader.exec_module(X)
B=X.B;emit=B.emit
def model(name,domain):
    m=X.model(name,domain,'vki_rooms_dwarf.py')
    m.dependencies=['vki_fam_dwarf.py','vki_tex.py']
    return m
def pillar(m,r,e,n,h=0,height=5.6):
    for z,w,t in [(h+.16,1.10,.32),(h+.39,.92,.14),(h+height-.25,1.08,.28)]:
        m.box(r,'stone',e,n,z,w,w,t,'blocker')
    m.prism(r,'stone',e,n,h+.46,.39,.39,height-.90,8,1,'blocker',angle=math.pi/8)
    for z in (h+.62,h+height-.60):
        m.prism(r,'gold',e,n,z,.43,.43,.09,8,1,'decor',True,angle=math.pi/8)
def brazier(m,r,e,n,h=0):
    m.prism(r,'iron',e,n,h,.24,.24,.92,8,.8,'blocker')
    m.prism(r,'iron',e,n,h+.86,.42,.42,.30,10,1.1,'blocker')
    m.prism(r,'warm',e,n,h+1.13,.25,.25,.43,7,0,'decor')
    m.lamps.append([e,n,h+1.5])
def forge(m,r,e,n,h=0):
    m.box(r,'stone',e,n,h+.4,2.0,1.65,.8,'blocker')
    m.box(r,'stone',e-.83,n,h+1.45,.34,1.65,1.30,'blocker')
    m.box(r,'stone',e+.83,n,h+1.45,.34,1.65,1.30,'blocker')
    m.box(r,'stone',e,n+.68,h+1.4,1.66,.29,1.20,'blocker')
    m.box(r,'stone',e,n,h+2.25,2.05,1.75,.4,'blocker')
    m.box(r,'stone',e,n+.48,h+2.75,.66,.65,.65,'blocker')
    m.box(r,'warm',e,n+.50,h+1.12,1.32,.18,.38,'decor')
    m.lamps.append([e,n-.4,h+1.25])
def anvil(m,r,e,n,h=0):
    m.prism(r,'wood',e,n,h,.34,.34,.66,8,.92,'blocker')
    m.box(r,'iron',e,n,h+.76,.74,.38,.20,'blocker')
    m.box(r,'iron',e,n,h+.88,1.10,.36,.12,'decor')
def chest(m,r,e,n,h=0):
    m.box(r,'wood',e,n,h+.36,.96,.58,.72,'blocker')
    for x in (-.32,.32):m.box(r,'iron',e+x,n,h+.37,.08,.60,.74,'decor')
    m.box(r,'gold',e,n-.30,h+.44,.16,.06,.14,'decor',True)
def wall_door(m,r,axis,at,lo,hi,opening,width=1.8,h=0,ceiling=5.6):
    for a,b in ((lo,opening-width/2),(opening+width/2,hi)):
        if b-a>.02:
            e,n=(at,(a+b)/2) if axis=='e' else ((a+b)/2,at)
            w,d=(.30,b-a) if axis=='e' else (b-a,.30)
            m.wall(r,e,n,h,w,d,ceiling,'stone')
    e,n=(at,opening) if axis=='e' else (opening,at)
    w,d=(.30,width) if axis=='e' else (width,.30)
    m.wall(r,e,n,h+2.8,w,d,ceiling-2.8,'stone')
    for q in (-1,1):
        for z in (.22,2.60):
            e,n=(at,opening+q*(width/2+.14)) if axis=='e' else (opening+q*(width/2+.14),at)
            m.box(r,'gold',e,n,h+z,.37,.37,.12,'decor',True)
def source_hall():
    rows,cfg=B.source('vki_rooms_dwarf.py','VKI_Dwarf_Hall')
    m=model('dwarf-column-hall','underground/warrior-city')
    cells={(x,y):v for y,row in rows.items() for x,v in enumerate(row) if v!='##'}
    cell=2.4;scale=cell/1.5;roof=6.4
    hazard={'ll','vv'}
    def reg(x,y):
        if x<6:return 'chasm-bridge'
        if x>=14 and y>=4:return 'foundry'
        if y<3:return 'treasury' if x>=12 else 'vestibule'
        return 'column-hall'
    for (x,y),v in sorted(cells.items()):
        r=reg(x,y);e=(x+.5)*cell;n=(y+.5)*cell
        if v not in hazard:m.slab(r,x*cell,(x+1)*cell,y*cell,(y+1)*cell,0,'stone' if x%2 else 'floor')
        else:
            # No fake floor: molten channels and the chasm are visual-only.
            m.box('lava' if v=='ll' else 'chasm-depth','warm' if v=='ll' else 'rock',e,n,-.75 if v=='ll' else -3.0,cell,cell,.05,'decor')
        m.box(r,'rock',e,n,roof+.18,cell,cell,.36,'blocker')
        for dx,dy in [(1,0),(-1,0),(0,1),(0,-1)]:
            if (x+dx,y+dy) in cells:continue
            if x==0 and dx==-1 and y in (5,6):continue
            # The source S1 great gate remains closed, not a new quest route.
            if y==8 and dy==1 and x in (9,10):
                m.wall('sealed-gate',e,n+cell/2,0,cell,.40,roof,'stone')
                m.box('sealed-gate','iron',e,n+cell/2-.23,2.1,cell-.05,.12,4.2,'decor')
                m.box('sealed-gate','gold',e,n+cell/2-.32,2.1,.14,.12,3.4,'decor')
                continue
            m.wall(r,e+dx*cell/2,n+dy*cell/2,0,.32 if dx else cell,cell if dx else .32,roof,'rock' if x<6 else 'stone')
            if x>=6:
                for z in (.18,2.6,5.95):
                    m.box(r,'gold' if z==2.6 else 'stone',e+dx*cell/2-dx*.18,n+dy*cell/2-dy*.18,z,.06 if dx else cell,cell if dx else .06,.09,'decor',True)
        if v=='==':
            for dy in (-1,1):m.box(r,'stone',e,n+dy*(cell/2-.12),.48,cell,.19,.96,'blocker')
    # Source zone walls with full-height working door apertures; source
    # 1.5m narrow doors enlarged to player-scale 1.8m clear.
    wall_door(m,'foundry','e',14*cell,4*cell,8*cell,5.5*cell,1.9,ceiling=roof)
    wall_door(m,'vestibule','n',3*cell,8*cell,12*cell,10*cell,3.4,ceiling=roof)
    wall_door(m,'treasury','n',3*cell,12*cell,16*cell,13.5*cell,1.9,ceiling=roof)
    for prop in cfg['props']:
        typ,e,n=prop[:3];e*=scale;n*=scale
        if typ=='Pillar_Dwarf_Cut':pillar(m,'column-hall',e,n,height=roof)
        elif typ=='Brazier_Dwarf':brazier(m,reg(int(e/cell),int(n/cell)),e,n)
        elif typ=='Banner_Dwarf':
            m.box('column-hall','cloth',e,n,3.8,.92,.10,2.5,'decor')
            m.box('column-hall','gold',e,n,4.98,1.1,.12,.12,'decor',True)
        elif typ=='Throne_Dwarf':
            m.box('column-hall','stone',e,n,.20,2.45,1.8,.40,'blocker')
            m.box('column-hall','stone',e,n+.38,1.35,1.35,.45,1.90,'blocker')
            m.box('column-hall','gold',e,n,.74,1.4,.9,.32,'blocker')
        elif typ=='Statue_DwarfKing':
            m.box('column-hall','stone',e,n,.25,.92,.92,.50,'blocker')
            m.prism('column-hall','stone',e,n,.5,.35,.29,1.4,6,.75,'blocker')
            m.prism('column-hall','stone',e,n,1.9,.24,.24,.47,8,.7,'decor')
        elif typ.startswith('Chest'):chest(m,'treasury',e,n)
        elif typ=='Forge_Dwarf':forge(m,'foundry',e-.35,n)
        elif typ=='Anvil_Dwarf':anvil(m,'foundry',e,n)
        elif typ=='POI_Crucible':
            m.prism('foundry','iron',e,n,0,.80,.80,1.3,10,.9,'blocker')
            m.prism('foundry','warm',e,n,1.30,.55,.55,.08,10,1,'decor')
        elif typ=='Crystals':X.gem(m,'chasm-bridge',e,n,0,1.3)
        elif typ=='Overlay_RuneCircle':
            for j in range(12):
                a=2*math.pi*j/12;m.box('column-hall','gold',e+math.cos(a)*.78,n+math.sin(a)*.78,.01,.14,.14,.02,'decor')
    for r in sorted({reg(*p) for p in cells}):
        cs=[p for p in cells if reg(*p)==r];m.room(r,[[min(x for x,y in cs)*cell,min(y for x,y in cs)*cell,0],[(max(x for x,y in cs)+1)*cell,(max(y for x,y in cs)+1)*cell,roof]])
    m.portal('chasm-bridge','column-hall',[6*cell,6.5*cell,0],cell,roof)
    m.portal('column-hall','foundry',[14*cell,5.5*cell,0],1.9,2.8)
    m.portal('column-hall','vestibule',[10*cell,3*cell,0],3.4,2.8)
    m.portal('column-hall','treasury',[13.5*cell,3*cell,0],1.9,2.8)
    m.portal('column-hall','sealed-gate',[10*cell,9*cell,0],4.8,4.2,'dynamicDoor')
    # Find real collision-checked grid routes at 0.60m increments rather
    # than inferring connectivity from the upstream room graph.
    start=[1.2,15.6,0]
    for name,goal in [('column-hall',[24,14.4,0]),('foundry',[36,13.2,0]),('treasury',[32.4,5.4,0]),('vestibule',[24,5.4,0])]:
        path=grid_route(m,start,goal,.6)
        m.route('visit-'+name,path+path[-2::-1]);m.anchor(name,path[-1])
    m.anchor('entry',start);m.anchor('return',start)
    m.extra={'sourceGrid':[19,11],'cellMeters':cell,'sealedGate':True,'kinds':{'sealed-gate':'dynamic-interactive','lava':'continuous-visual'},'legacyQuest':'no new throne or treasury reward authority'}
    return m
def grid_route(m,start,goal,s=.6):
    def cell(p):return tuple(round(x/s) for x in p[:2])
    def point(c):return [round(c[0]*s,6),round(c[1]*s,6),0]
    a,b=cell(start),cell(goal);q=collections.deque([a]);prev={a:None};okay={}
    def stand(c):
        if c not in okay:okay[c]=B.stand(m,point(c))
        return okay[c]
    assert stand(a) and stand(b),(m.name,start,goal)
    while q:
        c=q.popleft()
        if c==b:
            out=[]
            while c is not None:out.append(point(c));c=prev[c]
            return out[::-1]
        for dx,dy in [(1,0),(-1,0),(0,1),(0,-1)]:
            p=(c[0]+dx,c[1]+dy)
            if p in prev or not stand(p):continue
            u,v=point(c),point(p)
            if all(B.stand(m,[(1-t)*u[i]+t*v[i] for i in range(3)]) for t in (.25,.5,.75)):
                prev[p]=c;q.append(p)
    raise ValueError((m.name,'no supported route',start,goal,len(prev)))
def residence():
    m=B.lodge('warrior-residence');m.domain='underground/warrior-city';m.textured=True
    m.source_file='vki_rooms_dwarf.py';m.dependencies=['vki_fam_dwarf.py','vki_tex.py']
    for e in (.38,7.62):
        for h in (0,3):m.box('facade','stone',e,-.21,h+1.5,.37,.18,2.92,'decor')
    m.extra={'prototype':'repeat in city only via explicit placement records','legacyAuthority':'unbound'}
    return m
def shop(name,use):
    m=model(name,'underground/warrior-city');r='interior'
    X.enclosure(m,r,0,9,0,9,ceiling=4.4,door=1.8)
    m.slab('porch',3,6,-2,0,0,'stone')
    m.box('door-leaf','wood',3.65,.75,1.1,.12,1.50,2.2,'dynamic',False,'leaf')
    m.anchor('hinge',[3.65,0,0])
    if use=='forge':
        forge(m,r,1.6,6.7);anvil(m,r,7.1,3.8)
        X.rack(m,r,7.2,7.8);X.bench(m,r,1.7,2.6)
        for x in (1.1,1.7,2.3):m.box(r,'iron',x,8.45,.2,.45,.50,.4,'blocker')
    elif use=='tavern':
        for n in (2.6,5.8):
            for e in (1.55,7.45):
                B.table(m,r,e,n,0,1.65,.85)
                m.box(r,'wood',e,n-.72,.23,1.4,.38,.46,'blocker')
        m.box(r,'wood',1.9,7.9,.55,2.8,1.0,1.1,'blocker')
        X.barrel(m,r,7.5,7.8)
    elif use=='market':
        for e in (1.5,7.5):
            for n in (2.2,5.4,7.9):
                B.table(m,r,e,n,0,1.6,.8);chest(m,r,e,n+.86)
                for k in range(3):m.box(r,'cloth',e-.45+k*.45,n,1.03,.32,.28,.23,'decor',True)
    else:raise ValueError(use)
    m.anchor('entry',[4.5,-1.4,0]);m.anchor('return',[4.5,-1.4,0]);m.anchor('service',[4.5,7.6,0])
    m.route('enter-service-return',[[4.5,-1.4,0],[4.5,7.6,0],[4.5,-1.4,0]])
    m.portal('porch',r,[4.5,0,0],1.8,2.25,'dynamicDoor')
    m.extra={'use':use,'doorState':'open-preview; unbound','legacyAuthority':'no NPC, commerce, or forge reward binding'}
    return m
def city(house,forge_shop,tavern,market):
    m=model('warrior-terraces','underground/warrior-city')
    rows=[[house,market,house],[house,tavern,house],[house,forge_shop,house]]
    placements=[];access=[];stairs=[]
    for i,row in enumerate(rows):
        y=16*i;h=3*i;r='terrace-'+str(i+1)
        m.room(r,[[0,y,h],[66,y+16,14]])
        # Partition actual courtyard support into disjoint strips; houses own
        # their floors and porches, so the city does not duplicate them.
        m.slab(r,0,66,y,y+1,h,'stone');m.slab(r,0,66,y+13,y+16,h,'stone')
        edge=0;pe=0
        for j,(b,x) in enumerate(zip(row,[4,28,52])):
            wide=8 if b is house else 9;depth=10 if b is house else 9
            center=x+wide/2;pw=1.2 if b is house else 1.5
            m.slab(r,edge,x,y+3,y+13,h,'stone')
            if depth<10:m.slab(r,x,x+wide,y+3+depth,y+13,h,'stone')
            m.slab(r,pe,center-pw,y+1,y+3,h,'stone')
            edge=x+wide;pe=center+pw
            offset=[x,y+3,h];entry=[center,y+1.6,h]
            placements.append(dict(instanceId='city-'+str(i)+'-'+str(j),assetPack=b.name,localOffset=offset,entry=entry,doorState='unbound'))
            access.append((i,b,offset,entry))
            m.portal(r,'city-'+str(i)+'-'+str(j),entry,1.4 if b is house else 1.8,2.25,'dynamicDoor')
        m.slab(r,edge,66,y+3,y+13,h,'stone');m.slab(r,pe,66,y+1,y+3,h,'stone')
        for e in (1.5,18,44,64):
            pillar(m,r,e,y+8,h,14-h)
            m.lamp(r,e,y+2,h+2.6)
        for e in (0,66):m.wall('city-shell',e,y+8,h,.48,16,14-h,'rock')
        if i<2:
            # Level change is a stone retaining face with an actual staircase,
            # 18 risers / 0.30m treads. Keep the middle 3m opening.
            for a,b in ((0,19),(22,66)):
                m.wall(r,(a+b)/2,y+16,h,b-a,.28,3,'stone')
            seq=[[20.5,y+10.4,h]]
            for k in range(18):
                n=y+10.6+(k+.5)*.3;top=h+(k+1)/6
                m.slab('stairs-'+str(i+1),19,22,n-.15,n+.15,top,'stone',.17)
                for e in (19.03,21.97):m.box('stairs-'+str(i+1),'stone',e,n,top+.46,.12,.30,.92,'blocker')
                seq.append([20.5,n,top])
            seq.append([20.5,y+16.6,h+3]);stairs.append(seq)
            m.portal(r,'terrace-'+str(i+2),[20.5,y+16,h+3],2.8,4)
    for e in range(2,66,4):m.box('city-ceiling','rock',e,24,14.2,4,48,.4,'blocker')
    for a,b in ((0,19),(22,66)):m.wall('city-shell',(a+b)/2,0,0,b-a,.5,14,'stone')
    m.wall('city-shell',33,48,6,66,.5,8,'rock')
    for e in (18.4,22.6):pillar(m,'city-gate',e,.8,height=6)
    m.box('city-gate','stone',20.5,.8,5.9,5.4,.7,.65,'blocker')
    for e in range(17,25):m.box('city-gate','stone',e,.8,6.5,.58,.65,.6,'decor',True)
    start=[20.5,.65,0];p=[start]+stairs[0]+stairs[1]+[[20.5,45,6]]
    m.route('three-terrace-return',p+p[-2::-1]);m.anchor('entry',start);m.anchor('return',start);m.anchor('upper-plaza',p[-1])
    combined=B.Model('warrior-city-assembly-check',m.domain,m.source_file);combined.parts=list(m.parts)
    for i,b,offset,entry in access:
        combined.parts.extend(X.translated(b,offset))
        # Main avenue and front street to each building. Independent house
        # routes include the full upper level, not just doorway crossings.
        y=i*16;h=i*3
        approach=[start]
        for j in range(i):approach+=stairs[j]
        approach += [[20.5,y+2.0,h],[entry[0],y+2.0,h]]
        interior=[[q[k]+offset[k] for k in range(3)] for q in b.routes[0]['points']]
        route=approach+interior+approach[::-1]
        combined.route('visit-'+str(i)+'-'+str(offset[0])+'-'+b.name,route)
    count=B.validate(combined)
    m.extra={'layoutPlacements':placements,'assembledRouteSamples':count,'residences':6,'terraces':3,'serviceBuildings':3,'stairsRisers':[18,18],'authority':'unplaced; no new city domain or rewards'}
    return m
def palace():
    m=model('palace-processional-hall','underground/palace')
    # 28m x 40m enclosed footprint: antechamber, full-height colonnade,
    # two side chambers and a deliberately sealed rear gate.
    for r,x0,x1,n0,n1 in [('entry',0,28,0,8),('nave',8,20,8,32),('west-gallery',0,8,8,32),('east-gallery',20,28,8,32),('rear',0,28,32,40)]:
        m.slab(r,x0,x1,n0,n1,0,'stone');m.room(r,[[x0,n0,0],[x1,n1,7.8]])
        for e in range(int(x0),int(x1),2):
            m.box(r,'rock',e+1,(n0+n1)/2,8.0,2,n1-n0,.4,'blocker')
    for e,n,w,d in [(0,20,.42,40),(28,20,.42,40),(14,40,28,.42),(6,0,12,.42),(22,0,12,.42)]:
        m.wall('perimeter',e,n,0,w,d,7.8,'rock')
    for e in (8.7,19.3):
        for n in (9.5,14.5,19.5,24.5,29.5):pillar(m,'colonnade',e,n,height=7.8)
        m.box('colonnade','stone',e,19.5,7.25,1.0,23,.4,'blocker')
    for e in (10.5,17.5):
        for n in (9,18,27,34):brazier(m,'nave',e,n)
    wall_door(m,'west-wall','e',8,0,8,4,2.2,ceiling=7.8)
    wall_door(m,'east-wall','e',20,0,8,4,2.2,ceiling=7.8)
    wall_door(m,'cross-wall','n',32,0,28,14,4,ceiling=7.8)
    for e in (1.8,26.2):
        for n in (11,17,23,29):
            m.box('gallery-dressing','stone',e,n,.28,1.15,1.15,.56,'blocker')
            X.gem(m,'gallery-dressing',e,n,.56,.85)
    for e in (10,18):
        m.box('rear','cloth',e,39.65,4.3,1.2,.14,3.7,'decor')
    for e in (5,23):
        chest(m,'rear',e,37.4)
    # Rear gate is solid at offline state. No route through the gate and no
    # collectible, trigger, guardian replacement, or permission grant.
    m.box('sealed-gate','iron',14,39.68,2.6,4.8,.24,5.2,'blocker')
    for e in (11.3,16.7):pillar(m,'sealed-gate',e,39.35,height=7.8)
    for h in (.5,2.6,4.7):m.box('sealed-gate','gold',14,39.51,h,4.65,.10,.14,'decor')
    for j in range(15):
        m.box('nave','gold',14,9+j*1.45,.01,.12,.8,.02,'decor',True)
    for name,p in [('entry',[14,.65,0]),('guard-approach',[14,36,0]),('west-gallery',[4,20,0]),('east-gallery',[24,20,0]),('return',[14,.65,0])]:m.anchor(name,p)
    p=[[14,.65,0],[14,36,0]];m.route('procession-and-return',p+p[-2::-1])
    for side,e in [('west',4),('east',24)]:
        p=[[14,.65,0],[14,4,0],[e,4,0],[e,31.3,0],[14,31.3,0],[14,36,0]]
        m.route(side+'-gallery-return',p+p[-2::-1])
    m.portal('entry','nave',[14,8,0],12,7.8)
    m.portal('nave','rear',[14,32,0],4,2.8)
    m.portal('rear','sealed-gate',[14,39.68,0],4.8,5.2,'dynamicDoor')
    m.extra={'kinds':{'sealed-gate':'dynamic-interactive'},'sealedGate':True,'legacyAuthority':'preserve original guardian, vault, dog stone, story and permission; no replacements'}
    return m
if __name__=='__main__':
    if len(sys.argv)!=2 or sys.argv[1]!='p03':raise SystemExit('usage: underground-halls.py p03')
    hall=source_hall();emit(hall)
    house=residence();smith=shop('warrior-forge','forge');tavern=shop('warrior-tavern','tavern');market=shop('warrior-market','market')
    for m in (house,smith,tavern,market,city(house,smith,tavern,market),palace()):emit(m)
