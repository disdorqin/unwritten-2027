"""C-owned material/detail passes on prior buildings and underground rooms.
New native-fusion variants are side-by-side; old source and emitted assets remain intact.
"""
from pathlib import Path
import importlib.util,sys,math,copy
spec=importlib.util.spec_from_file_location('fusion',Path(__file__).with_name('underground-native-fusion.py'))
F=importlib.util.module_from_spec(spec);spec.loader.exec_module(F)
H,X,B=F.H,F.X,F.B
B.PALETTE['glass']=(.38,.55,.61)
HOUSE_MATS={'plaster':['T_VKI_PlasterIn',1.5],'floor':['T_VKI_Boards_NS',3.],'stone':['T_VKI_Flagstone',3.]}
CAMP_MATS={'floor':['T_VKI_Flagstone',3.]}
def init(m):
    if not hasattr(m,'native'):m.native=[]
    return m
def windows(m,r,y,lo,hi,h,wallheight):
    # Replace one full wall rectangle by four real wall sections and a
    # separately modelled glazed opening. Physical glazing is a blocker,
    # never an unmarked passage or fake hole in the building.
    e=(lo+hi)/2;w=1.15;z0=h+1.12;z1=h+2.3
    for x0,x1 in ((lo,e-w/2),(e+w/2,hi)):
        m.wall(r,(x0+x1)/2,y,h,x1-x0,.28,wallheight,'plaster')
    m.wall(r,e,y,h,w,.28,z0-h,'plaster')
    m.wall(r,e,y,z1,w,.28,h+wallheight-z1,'plaster')
    m.box(r,'glass',e,y,(z0+z1)/2,w,.075,z1-z0,'blocker',False,'glazed-window')
    for x in (e-w/2,e+w/2,e):m.box(r,'beam',x,y-.17,(z0+z1)/2,.08,.14,z1-z0+.12,'decor')
    for z in (z0,z1,(z0+z1)/2):m.box(r,'beam',e,y-.17,z,w+.16,.14,.09,'decor')
    m.box(r,'stone',e,y-.26,z0-.08,w+.30,.42,.13,'decor')
def house(m,w,d,levels=1):
    init(m)
    # Front wall changes only the selected rectangular wall pieces; keep
    # original physical doorway, lintel, existing stair and roof.
    old=list(m.parts);m.parts=[];count=0
    for p in old:
        e,n,h=p['c'];a,b,c=p['s']
        if p['role']=='blocker' and p['mat']=='stone' and abs(n)<1e-6 and abs(b-.28)<.001 and c>=2.99 and a>=2.6 and h<3.0:
            windows(m,p['region'],n,e-a/2,e+a/2,h-c/2,c);count+=1
        else:
            # Same full-height walls, refreshed lime plaster. Foundation
            # geometry stays stone, floor and old upper windows untouched.
            q=copy.deepcopy(p)
            if p['role']=='blocker' and p['mat']=='stone' and c>=2.99 and min(a,b)<=.30 and p['region'] not in ('stair','roof'):q['mat']='plaster'
            m.parts.append(q)
    for i in range(levels):
        z=i*3;r='facade'
        for e in (.15,w-.15):
            m.box(r,'beam',e,-.24,z+1.5,.19,.18,3.,'decor')
        m.box(r,'beam',w/2,-.23,z+2.94,w,.2,.18,'decor')
        # Low stone footing split at actual door.
        if i==0:
            for a,b in ((0,w/2-1.0),(w/2+1.0,w)):
                m.box(r,'stone',(a+b)/2,-.20,.22,b-a,.15,.44,'decor')
        for e in (.15,w-.15):
            for n in (2.7,5.4,8.1):
                if n<d-.3:m.box(r,'beam',-.18 if e<1 else w+.18,n,z+1.5,.18,.19,3,'decor')
    # Occupied regions get actual fittings and warm lighting, not just facade.
    m.extra.update(materialProfile=HOUSE_MATS,windowCount=count,kinds={**m.extra.get('kinds',{}),'door-leaf':'dynamic-interactive'},originalDoorAndStair=True)
    if levels==2:m.extra['stepSamples']=[[6.75,2+(i+.5)*.3,(i+1)/6] for i in range(18)]
    return m
def camp_house(kind):
    if kind=='dormitory':return house(B.lodge(),8,10,2)
    saved=X.bench
    if kind=='tools':
        X.bench=lambda m,r,e,n,h=0:F.attach(m,r,'Prop_Mine_Bench',e,n,h,0,(1.2,1.15,1),tag='workbench')
    try:m=X.building('camp-'+{'tools':'tool-house','canteen':'canteen','infirmary':'infirmary'}[kind],kind)
    finally:X.bench=saved
    if kind=='tools':
        # Original tool rack on a free sidewall, keeping the central aisle.
        F.attach(m,'interior','Prop_Mine_ToolRack',.55,4.35,0,-90,(.82,.82,.9),tag='tools')
    return house(m,9,9)
def warrior_shop(kind):
    saved={k:getattr(H,k) for k in ('forge','anvil')}
    H.forge=lambda m,r,e,n,h=0:F.attach(m,r,'Prop_Forge_Dwarf',e,n,h,0,(1.1,1.35,1.05),tag='forge')
    H.anvil=lambda m,r,e,n,h=0:F.attach(m,r,'Prop_Anvil_Dwarf',e,n,h,0,(1.25,1.25,1.15),tag='anvil')
    try:m=H.shop('warrior-'+kind,kind)
    finally:
        for k,v in saved.items():setattr(H,k,v)
    return house(m,9,9)
def campus():
    houses=[B.lodge(),X.building('camp-canteen','canteen'),X.building('camp-tool-house','tools'),X.building('camp-infirmary','infirmary')]
    m=init(X.campus(houses));m.extra['materialProfile']=CAMP_MATS
    # Detailed rock face on long perimeter. Real source instances every
    # 1.5m, deterministic variants; the 2m wide entrance remains clear.
    for e in [1.5+i*1.5 for i in range(33)]:
        for n,yaw in ((.22,0),(26.78,180)):
            F.attach(m,'shell','Rock_Cave_FFOO_'+('ABC'[int(e/1.5)%3]),e,n,0,yaw,(1,.55,8/3),tag='camp-rock')
    # Native mining yard furniture: two distinct work zones off the loop.
    for e in (8,21,33,44):
        F.attach(m,'street','Prop_Mine_Bench',e,3.05,0,0,tag='bench')
        F.attach(m,'rear','Prop_Mine_OrePile',e,25.4,0,0,(.85,.85,.85),tag='orepile')
    for e in (6,18,30,42):
        F.attach(m,'street','Prop_Mine_LanternPole',e,7.1,0,tag='lamp')
        m.lamps.append([e,7.1,2.3])
    return m
def crystal():
    old=X.gem
    X.gem=lambda m,r,e,n,h=0,size=1:F.attach(m,r,'Prop_Crystals',e,n,h,0,(size*.70,size*.70,size),tag='crystal')
    try:m=X.crystal_hall()
    finally:X.gem=old
    return init(m)
def river():
    old=B.cart
    B.cart=lambda m,r,e,n:F.attach(m,r,'Prop_Mine_Cart_Ore',e,n,0,0,tag='cart')
    try:m=X.river_transport()
    finally:B.cart=old
    return init(m)
def palace():
    saved={k:getattr(H,k) for k in ('pillar','brazier')}
    H.pillar=lambda m,r,e,n,h=0,height=5.6:F.attach(m,r,'Prop_Pillar_Dwarf_Full',e,n,h,0,(1.10,1.10,height/3),tag='pillar')
    def br(m,r,e,n,h=0):
        F.attach(m,r,'Prop_Brazier_Dwarf',e,n,h,0,(1.25,1.25,1.15),tag='brazier');m.lamps.append([e,n,h+1.9])
    H.brazier=br
    old=X.gem;X.gem=lambda m,r,e,n,h=0,size=1:F.attach(m,r,'Prop_Crystals',e,n,h,0,(size*.72,size*.72,size),tag='crystal')
    try:m=H.palace()
    finally:
        for k,v in saved.items():setattr(H,k,v)
        X.gem=old
    return init(m)
def city():
    m=H.city(H.residence(),H.shop('warrior-forge','forge'),H.shop('warrior-tavern','tavern'),H.shop('warrior-market','market'))
    init(m)
    m.extra['stepSamples']=[[20.5,y+10.6+(i+.5)*.3,h+(i+1)/6] for y,h in [(0,0),(16,3)] for i in range(18)]
    for e in (8,32.5,56):
        F.attach(m,'terrace-1','Prop_Mine_LanternPole',e,4,0,tag='lamp')
        m.lamps.append([e,4,2.3])
    # Existing residential openings and terrace supports remain unchanged.
    return m
if __name__=='__main__':
    jobs={**{'camp-'+k:(lambda k=k:camp_house(k)) for k in ('dormitory','canteen','tools','infirmary')},
          **{'warrior-'+k:(lambda k=k:warrior_shop(k)) for k in ('forge','tavern','market')},
          'warrior-residence':lambda:house(H.residence(),8,10,2),'campus':campus,'crystal':crystal,'river':river,'palace':palace,'city':city}
    for name in sys.argv[1:] or list(jobs):F.emit(jobs[name]())
