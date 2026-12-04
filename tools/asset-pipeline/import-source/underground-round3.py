"""P0 offline transit and locked vault content. No new authority or game mount."""
import importlib.util,pathlib,math,sys,collections
spec=importlib.util.spec_from_file_location('fusion',pathlib.Path(__file__).with_name('underground-native-fusion.py'))
F=importlib.util.module_from_spec(spec);spec.loader.exec_module(F)
B,H,X=F.B,F.H,F.X
def model(name,domain,src='vki_rooms_dwarf.py'):
    m=B.Model(name,domain,src);m.native=[];return m
def lamp(m,r,e,n,h):
    m.lamp(r,e,n,h)
def roof(m,r,x0,x1,n0,n1,h):
    for i in range(math.ceil((x1-x0)/3)):
        a=x0+i*3;b=min(x1,a+3)
        m.box(r,'rock',(a+b)/2,(n0+n1)/2,h+.2,b-a,n1-n0,.4,'blocker')
def wall(m,r,axis,at,lo,hi,h,opening=None,width=3,top=0,mat='rock'):
    spans=[(lo,hi)] if opening is None else [(lo,opening-width/2),(opening+width/2,hi)]
    for a,b in spans:
        if b>a:
            e,n,w,d=(at,(a+b)/2,.32,b-a) if axis=='e' else ((a+b)/2,at,b-a,.32)
            m.wall(r,e,n,0,w,d,h,mat)
    if opening is not None:
        e,n,w,d=(at,opening,.32,width) if axis=='e' else (opening,at,width,.32)
        m.wall(r,e,n,top or 3,w,d,h-(top or 3),mat)
def pillar(m,r,e,n,height=6,h=0):
    F.attach(m,r,'Prop_Pillar_Dwarf_Full',e,n,h,0,(1.1,1.1,height/3),tag='pillar')
def brazier(m,r,e,n,h=0):
    F.attach(m,r,'Prop_Brazier_Dwarf',e,n,h,0,(1.2,1.2,1.1),tag='brazier')
    m.lamps.append([e,n,h+1.9])
def station():
    m=model('return-cage-station','underground/mine','vki_rooms_mine.py')
    # Actual 18x18 chamber; shaft void has no floor. Guard rails and closed
    # landing gate preserve the old cage permissions, no teleport surrogate.
    for r,x0,x1,n0,n1 in [('waiting',0,18,0,9),('west-bay',0,6,9,18),('east-bay',12,18,9,18),('rear-service',6,12,15,18)]:
        m.slab(r,x0,x1,n0,n1,0,'stone');m.room(r,[[x0,n0,0],[x1,n1,5.6]])
    roof(m,'ceiling',0,18,0,18,5.6)
    wall(m,'shell','n',0,0,18,5.6,9,3.4);wall(m,'shell','n',18,0,18,5.6)
    for e in (0,18):wall(m,'shell','e',e,0,18,5.6)
    # Shaft visible as a real 6x6 hole and walls extending down 5m.
    for e in (6,12):
        m.wall('shaft-well',e,12,-5,.32,6,5,'rock')
        m.box('shaft-rail','iron',e,12,.62,.14,6,1.24,'blocker')
    m.wall('shaft-well',9,15,-5,6,.32,5,'rock')
    m.wall('shaft-well',9,9,-5,6,.32,5,'rock')
    m.box('shaft-rail','iron',9,15,.62,6,.14,1.24,'blocker')
    for a,b in ((6,7.3),(10.7,12)):m.box('shaft-rail','iron',(a+b)/2,9,.62,b-a,.14,1.24,'blocker')
    m.box('landing-gate','iron',9,9,1.15,3.4,.19,2.30,'dynamic',False,'closed-landing-gate')
    # Independent parked cage frame below landing, only visual until old lift
    # binds a transform and support lease.
    m.box('cage','wood',9,12,-3.65,3.1,3.1,.22,'decor')
    for e in (7.5,10.5):
        for n in (10.5,13.5):m.box('cage','iron',e,n,-2.4,.14,.14,2.4,'decor')
    for n in (10.5,13.5):m.box('cage','iron',9,n,-1.2,3.2,.14,.17,'decor')
    for e in (7.5,10.5):m.box('cage','iron',e,12,-1.2,.14,3.2,.17,'decor')
    for e in (7.5,10.5):m.box('hoist','iron',e,12,2.1,.08,.08,6.2,'decor')
    m.box('hoist','beam',9,12,5.0,6.8,.35,.4,'blocker')
    for e in (3,15):
        F.attach(m,'waiting','Prop_Mine_Bench',e,4,0,0,tag='bench')
        F.attach(m,'waiting','Prop_Mine_ToolRack',e,7.5,0,0,tag='tools')
        lamp(m,'waiting',e,6,2.8)
        F.attach(m,'west-bay' if e<9 else 'east-bay','Prop_Mine_LanternPole',e,13,0,tag='lamp')
        m.lamps.append([e,13,2.3])
    m.box('recall-post','stone',11,7.7,.6,.4,.45,1.2,'blocker')
    m.box('recall-post','gold',11,7.45,1.14,.21,.1,.2,'decor')
    for i in range(6):m.box('waiting','gold',6.8+i*.85,8.25,.014,.48,.12,.025,'decor')
    for id,p in [('entry',[9,.65,0]),('recall-stand',[11,6.9,0]),('landing-wait',[9,8.1,0]),('return',[9,.65,0]),('service',[9,16.6,0])]:m.anchor(id,p)
    for id,p in [('recall',[ [9,.65,0],[9,6.9,0],[11,6.9,0],[9,6.9,0],[9,8.1,0]]),('dry-service-loop',[[9,.65,0],[5,2,0],[5,16.6,0],[13,16.6,0],[13,2,0],[9,.65,0]])]:
        m.route(id,p+p[-2::-1] if id=='recall' else p)
    m.portal('waiting','west-bay',[5,9,0],2.6,5.6);m.portal('waiting','east-bay',[13,9,0],2.6,5.6)
    m.portal('west-bay','rear-service',[6,16.6,0],2.6,5.6);m.portal('rear-service','east-bay',[12,16.6,0],2.6,5.6)
    m.portal('waiting','cage',[9,9,0],3.4,2.3,'dynamicDoor')
    m.extra={'kinds':{'cage':'dynamic-interactive','landing-gate':'dynamic-interactive'},'physicalShaftVoid':[[6,9,-5],[12,15,0]],'requests':{'recall-stand':'old first-shaft recall (unbound)','cage':'old return transport (unbound)'},'protected':'old shaft coordinates, permissions and dynamic support unchanged'}
    return m
def vault():
    m=model('guard-vault-ring','underground/palace')
    # 36x44 enclosed hall. Solid inner vault and core gate are deliberately
    # nontraversable in this offline candidate. Both retreat aisles remain.
    for r,x0,x1,n0,n1 in [('ante',0,36,0,8),('arena',8,28,8,29),('west-retreat',0,8,8,36),('east-retreat',28,36,8,36),('vault-front',8,28,29,36),('locked-core',8,28,36,44),('west-core-shell',0,8,36,44),('east-core-shell',28,36,36,44)]:
        m.slab(r,x0,x1,n0,n1,0,'stone');roof(m,r,x0,x1,n0,n1,8.2);m.room(r,[[x0,n0,0],[x1,n1,8.2]])
    wall(m,'outer','n',0,0,36,8.2,18,4)
    wall(m,'outer','n',44,0,36,8.2)
    for e in (0,36):wall(m,'outer','e',e,0,44,8.2)
    for e in (7.2,28.8):
        for n in (10,17,24,31):pillar(m,'colonnade',e,n,8.2)
    for e in (12,24):
        for n in (10.5,27):brazier(m,'arena',e,n)
    # Defensive dais at back; traversal stays on existing flat ground.
    m.box('vault-front','stone',18,34,.23,4.6,2.2,.46,'blocker')
    for e in (10,26):
        F.attach(m,'vault-front','Prop_Statue_DwarfKing',e,33,0,180,(1.4,1.4,1.45),tag='statue')
    for e in (2.0,34.0):
        for n in (12,22,31):
            F.attach(m,'retreat-dressing','Prop_Crystals',e,n,0,0,(1.3,1.3,1.8),tag='crystal')
            m.lamps.append([e,n,2.7])
    # Hard boundary across whole rear chamber. Separate closed gate,
    # never a visible-only permission placeholder.
    for a,b in ((0,15.6),(20.4,36)):
        m.wall('core-barrier',(a+b)/2,36,0,b-a,.6,8.2,'stone')
    m.wall('core-barrier',18,36,5.2,4.8,.60,3,'stone')
    m.box('core-gate','iron',18,36,2.6,4.8,.35,5.2,'dynamic',False,'locked-core-gate')
    for e in (15,21):pillar(m,'core-barrier',e,35.65,8.2)
    for h in (.6,2.6,4.6):m.box('core-gate','gold',18,35.80,h,4.7,.09,.12,'decor')
    # Behind the barrier: sealed ship relic housing, genuinely enclosed
    # geometric interior, not a second ship or new collectible.
    m.box('locked-core','iron',18,40,.75,8,5.5,1.5,'blocker')
    for e in (14.3,21.7):
        m.box('locked-core','iron',e,40,2.55,.6,5.5,2.2,'blocker')
    m.box('locked-core','iron',18,42.4,2.6,7.4,.7,2.3,'blocker')
    m.box('locked-core','iron',18,40,3.9,8,5.5,.4,'blocker')
    m.prism('locked-core','crystal',18,40,1.5,1.5,1.5,2.1,10,.62,'decor')
    for e in (13.3,22.7):
        m.box('locked-core','gold',e,40,1.9,.16,5,.16,'decor')
    m.lamps.extend([[18,40,4.6],[18,6,4.5],[4,17,4.3],[32,17,4.3]])
    for id,p in [('entry',[18,.8,0]),('guard-ready',[18,13,0]),('retreat-west',[4,18,0]),('retreat-east',[32,18,0]),('vault-approach',[18,31,0]),('core-locked-view',[23,34.2,0]),('return',[18,.8,0])]:m.anchor(id,p)
    p=[[18,.8,0],[18,31,0],[23,31,0],[23,34.2,0]]
    m.route('arena-to-locked-core-return',p+p[-2::-1])
    for e in (4,32):
        p=[[18,.8,0],[18,5,0],[e,5,0],[e,34,0],[e,5,0],[18,5,0],[18,.8,0]]
        m.route('retreat-'+str(e),p)
    m.portal('ante','arena',[18,8,0],5,8.2)
    m.portal('ante','west-retreat',[4,8,0],5,8.2);m.portal('ante','east-retreat',[32,8,0],5,8.2)
    m.portal('arena','vault-front',[18,29,0],8,8.2)
    m.portal('vault-front','locked-core',[18,36,0],4.8,5.2,'dynamicDoor')
    m.extra={'kinds':{'core-gate':'dynamic-interactive'},'lockedCore':True,'state':'closed offline; no guardian/reward/key grant','requests':{'guard-ready':'original encounter (unbound)','vault-approach':'original vault (unbound)','core-gate':'original story lock (unbound)'},'protected':'dog stone, old guardian, old story and navigation core unchanged'}
    return m
def city_wall():
    m=model('warrior-wall-loop','underground/warrior-city')
    # Two distinct guard towers with open lower passages and elevated
    # city wall deck. Two full 18-riser stairs give a genuine return path.
    # Main flat route is validated separately from stepped support.
    for r,x0,x1,n0,n1 in [('street',0,30,0,12),('west-yard',0,8,12,22),('east-yard',22,30,12,22),('rear',8,22,12,22)]:
        m.slab(r,x0,x1,n0,n1,0,'stone');m.room(r,[[x0,n0,0],[x1,n1,7]])
    for e in (0,30):wall(m,'outer','e',e,0,22,7)
    wall(m,'outer','n',22,0,30,7);wall(m,'outer','n',0,0,30,7,15,3.6)
    roof(m,'roof',0,30,0,22,7)
    # Upper deck on the rear city wall. It is 3m high and 3.8m wide.
    m.slab('walkway',2,28,16,20,3,'stone',.30)
    for n in (16.05,19.95):
        for a,b in ((2,3),(5.2,24.8),(27,28)):
            m.box('walkway','stone',(a+b)/2,n,3.55,b-a,.2,1.1,'blocker')
    for e in (2.1,27.9):m.box('walkway','stone',e,18,3.55,.2,4,1.1,'blocker')
    for e in range(6,25,3):
        m.box('walkway','stone',e,19.95,4.25,.65,.34,.35,'decor')
    for e in (4.1,25.9):
        for i in range(18):
            n=10.6+(i+.5)*.3;h=(i+1)/6
            m.slab('stair-'+str(e),e-1.05,e+1.05,n-.15,n+.15,h,'stone',.16)
            for x in (e-1,e+1):m.box('stair-'+str(e),'stone',x,n,h+.5,.12,.3,1.0,'blocker')
        for x in (e-1.8,e+1.8):
            pillar(m,'guard-tower',x,20.75,7)
        m.lamps.append([e,14,4.5])
    for e in (6,24):
        brazier(m,'street',e,5);F.attach(m,'street','Prop_Statue_DwarfKing',e,1.8,0,0,tag='statue')
    m.anchor('entry',[15,.75,0]);m.anchor('return',[15,.75,0]);m.anchor('wall-walk',[15,18,3])
    m.anchor('west-stair',[4.1,10.35,0]);m.anchor('east-stair',[25.9,10.35,0])
    p=[[15,.75,0],[15,9,0],[9,9,0],[9,15,0],[21,15,0],[21,9,0],[15,9,0],[15,.75,0]]
    m.route('ground-ring',p)
    m.route('upper-wall-flat',[[4.1,17.6,3],[25.9,17.6,3],[4.1,17.6,3]])
    m.portal('street','west-stair',[4.1,10.6,0],1.88,3.8);m.portal('street','east-stair',[25.9,10.6,0],1.88,3.8)
    m.portal('west-stair','walkway',[4.1,16,3],1.88,3.8);m.portal('east-stair','walkway',[25.9,16,3],1.88,3.8)
    m.extra={'stairs':[{ 'east':e,'treads':[[e,10.6+(i+.5)*.3,(i+1)/6] for i in range(18)]} for e in (4.1,25.9)],'authority':'unplaced city outer ring, no palace gate unlock'}
    return m
if __name__=='__main__':
    jobs={'station':station,'vault':vault,'wall':city_wall}
    for key in sys.argv[1:] or list(jobs):F.emit(jobs[key]())
