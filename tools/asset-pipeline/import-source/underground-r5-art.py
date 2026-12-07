"""R5 selected content variants. Real geometric detail, shared VKI assets,
unchanged old gameplay. Reuse C production and actual route/mesh audits."""
from pathlib import Path
import importlib.util,copy,math,sys
import numpy as np
s=importlib.util.spec_from_file_location('gate',Path(__file__).with_name('underground-r4-city-gate.py'));G=importlib.util.module_from_spec(s);s.loader.exec_module(G)
Q,R,F,B,C=G.Q,G.R,G.F,G.B,G.C
B.PALETTE.update(slate=(.17,.20,.23),rust=(.42,.23,.12),moss=(.16,.24,.15),cyan=(.11,.58,.67),goldtrim=(.56,.37,.14),amberglass=(.95,.62,.23))
ROOT=B.SRC/'r5'
def variant(old):
    m=Q.model_from(old);m.name='r5-'+old.removeprefix('r2-').removeprefix('r3-').removeprefix('r4-')
    m.extra.update(r5Previous=old,authority='unbound',artReferences=['docs/参考图/underground/43-mine-timber-supports.webp','docs/参考图/underground/58-underground-waterfall.webp','docs/参考图/underground/61-warrior-city-street.webp','docs/参考图/underground/68-golem-hall.webp'])
    m.extra['materialProfile']={**m.extra.get('materialProfile',{}),'slate':['T_VKI_CaveRock',1.5],'rust':['T_VKI_CaveRock',1.5]}
    return m
def beam(m,r,mat,a,b,w,d,role='blocker'):
    a,b=np.array(a,float),np.array(b,float);u=b-a;u/=np.linalg.norm(u)
    side=np.cross(u,[0,1,0]);side/=np.linalg.norm(side);other=np.cross(u,side)
    p=[(a+x*side*w/2+y*other*d/2).tolist() for x,y in [(-1,-1),(1,-1),(1,1),(-1,1)]]
    q=[(np.array(v)+b-a).tolist() for v in p]
    G.solid(m,r,mat,[p[::-1],q]+[[p[i],p[(i+1)%4],q[(i+1)%4],q[i]] for i in range(4)],role)
def native_rock(m,r,e,n,z,seed,scale=1.):
    rx=(.7+(seed%5)*.19)*scale;ry=(.65+(seed%3)*.24)*scale;ht=(.6+(seed%4)*.36)*scale
    m.prism(r,'rock' if seed%3 else 'slate',e,n,z,rx,ry,ht,5+seed%3,.48,role='blocker',angle=seed*.57)
def mine(old):
    m=variant(old)
    if 'sorting' in old:
        # Strong first-person rhythm: timber frames above the main N rail,
        # diagonal braces, ore racks, faceted strata away from walk axes.
        for p in m.parts:
            if p['region']=='floor' and p['role']=='floor':p['mat']='floor'
        for n in (6,12,18,30,36,42):
            for side in (-1,1):
                e=24+side*2.45
                m.box('timber-frames','beam',e,n,1.65,.32,.38,3.3,'blocker')
                m.box('timber-frames','stone',e,n,.18,.58,.62,.36,'blocker')
                for h in (.48,2.72):m.box('iron-collars','iron',e,n,h,.40,.46,.11,'blocker')
                beam(m,'timber-braces','wood',[e,n,2.35],[24+side*1.1,n,3.5],.24,.30)
            m.box('timber-frames','wood',24,n,3.55,5.3,.42,.36,'blocker')
            m.box('timber-frames','iron',24,n,3.55,.40,.47,.40,'blocker')
            m.lamp('signal-lamp',26.25,n-.30,2.4)
        for e in (5.5,42.5):
            for n in (5,11,17,31,37,43):
                native_rock(m,'stratified-rock',e,n,0,int(e+n),.9)
        # Raised real material piles, benches and work sorting stations.
        for e,n in ((15,10),(33,10),(15,38),(33,38)):
            m.box('sorting-rack','wood',e,n,.35,2.8,1.3,.70,'blocker')
            m.box('sorting-rack','iron',e,n,.78,2.95,1.45,.16,'blocker')
            for i in (-1,1):R.attach(m,'sorted-ore','Prop_Mine_OrePile',e+i*.65,n,.88,0,(.7,.7,.6),tag='ore-decoration-unbound')
    else:
        # Real crystal wall mass and smaller clusters on non-route pockets.
        for e,n in ((2.5,2.0),(21.5,1.5),(2.5,12.0),(21.5,13.0),(8,15.0),(16,3.0)):
            R.attach(m,'r5-crystal-pockets','Prop_Crystals',e,n,0,0,(1.35,1.35,1.65),tag='crystal')
            native_rock(m,'r5-rock-base',e,n,0,int(e+n),.65)
            m.lamps.append([e,n,1.15])
        for e,n in ((3,1.2),(21,16.4)):
            R.attach(m,'r5-stalagmites','Prop_Stalagmites',e,n,0,0,(1.0,1.0,1.6),tag='stone')
    return m
def river(old):
    m=variant(old)
    for p in m.parts:
        if p['region']=='floor' and p['role']=='floor':p['mat']='floor'
        if p['region'] in ('bank-rail','bank-revetment','dry-bridges') and p['mat']=='iron':p['mat']='stone'
    if 'upstream-source' in old:
        # Real multi-tier rock face around existing native water strips.
        # Keep bridges and both bank axes entirely clear.
        for n in (13,33):
            for e in (20.1,27.9):
                for j in range(3):native_rock(m,'waterfall-rock',e,n+(-.7 if j%2 else .7),-2.4+j*1.65,int(e+n+j),1.25)
                R.attach(m,'wet-rock-crystal','Prop_Crystals',e,n-1,-.75,0,(1.5,1.5,1.6),tag='crystal')
            for h in (0.8,2.3,3.8):
                m.box('waterfall-ledge','slate',24,n+1,h,5.2,.65,.45,'blocker')
            m.lamps.append([23,n-1,2.6]);m.lamps.append([25,n+1,.5])
    elif 'docks' in old:
        # Real masonry piers and overhead timber gantry at dock edges.
        for e in (15.2,32.8):
            for n in (15,33):
                m.box('dock-beam','beam',e,n,2.85,2.8,.30,.32,'blocker')
                for d in (-1.3,1.3):m.box('dock-beam','wood',e,n+d,1.45,.24,.24,2.9,'blocker')
        for e in (11,37):
            for n in (10,37):R.attach(m,'dock-crates','Prop_Mine_OrePile',e,n,0,0,(.7,.7,.7),tag='dock-cargo')
    for e in (16.7,31.3):
        for n in (2.5,11.5,17.5,30.5,36.5,45.5):
            native_rock(m,'bank-facets',e,n,0,int(e+n),.55)
    # Visible pipes on remote walls; independent water remains continuous.
    for e in (2.5,45.5):
        for n in (9,39):
            m.box('rust-pipes','rust',e,n,3.9,.30,15,.30,'blocker')
            for d in (-5,0,5):m.box('rust-pipes','iron',e,n+d,3.9,.46,.18,.46,'blocker')
    return m
def roof(m,w,d,z,rise,kind):
    # Real pitched roof, overhanging eaves and faceted slate tile courses.
    e0,e1=-.48,w+.48;n0,n1=-.55,d+.55
    for side in (-1,1):
        x=e0 if side<0 else e1
        p=[[x,n0,z],[w/2,n0,z+rise],[w/2,n1,z+rise],[x,n1,z]]
        q=[[v[0],v[1],v[2]+.16] for v in p]
        G.solid(m,'pitched-roof','slate',[p[::-1],q]+[[p[i],p[(i+1)%4],q[(i+1)%4],q[i]] for i in range(4)],'blocker')
        for j in range(1,9):
            t=j/9;xx=x+(w/2-x)*t;hh=z+rise*t+.18
            m.box('roof-courses','slate',xx,(n0+n1)/2,hh,.10,n1-n0,.11,'decor',True)
        m.box('eaves','beam',x,(n0+n1)/2,z-.06,.24,n1-n0,.20,'decor')
    for n in (n0,n1):
        p=[[e0,n,z],[e1,n,z],[w/2,n,z+rise]];q=[[v[0],n+.12,v[2]] for v in p]
        G.solid(m,'gable','stone',[p,q[::-1]]+[[p[i],p[(i+1)%3],q[(i+1)%3],q[i]] for i in range(3)],'blocker')
        beam(m,'gable-timber','beam',[e0,n-.05,z],[w/2,n-.05,z+rise],.19,.15,'decor')
        beam(m,'gable-timber','beam',[e1,n-.05,z],[w/2,n-.05,z+rise],.19,.15,'decor')
    m.box('roof-ridge','slate',w/2,(n0+n1)/2,z+rise+.18,.30,n1-n0,.20,'decor')
    if kind in ('forge','workshop','tavern','bath'):
        m.box('chimney','stone',w-1.25,d-1.25,z+rise*.55,.88,.88,rise*1.35,'blocker')
        m.box('chimney','slate',w-1.25,d-1.25,z+rise*1.23,1.1,1.1,.18,'blocker')
def house(old):
    m=variant(old);kind=old.split('-')[-1];two=kind=='residence';w,d=(8.,10.) if two else (9.,9.)
    z=6.18 if two else (4.18 if old.startswith('r2-') else 4.78)
    roof(m,w,d,z,1.62 if two else 1.85,kind)
    for p in m.parts:
        if p['mat']=='plaster' and p['role']=='blocker' and p['c'][1]<.2:p['mat']='stone'
        if p['region']=='porch' and p['role']=='floor':
            # Remove coplanar z-fight with street by real 3.5cm threshold
            # step. Support and visible geometry share the same new height.
            p['c'][2]+=.035
        if p['mat']=='glass':p['mat']='amberglass'
    for h in ([0,3] if two else [0]):
        for x in (.3,w-.3):
            for j in range(5):m.box('facade-quoins','stone',x,-.23,h+.30+j*.50,.48,.25,.42,'decor',True)
    # Source opening stays real, local stone arch is not a fake sealed door.
    G.arch(m,'door-arch',w/2,-.26,0,.96,1.36,.20,.18,9,'stone')
    m.box('lintel-emblem','goldtrim',w/2,-.38,2.70,.55,.13,.30,'decor',True)
    if kind in ('market','workshop','forge'):
        for e in (1.1,w-1.1):m.box('awning-support','beam',e,-.54,2.75,.16,.70,.18,'decor',True)
        m.box('awning','wood',w/2,-.57,2.83,w-.8,.75,.16,'blocker')
    if kind=='tavern':
        m.box('tavern-sign','wood',w-.85,-.60,2.55,.68,.22,.65,'decor')
        m.box('tavern-sign','goldtrim',w-.85,-.74,2.55,.28,.07,.32,'decor')
    if kind=='bath':
        for p in m.parts:
            if p['region']=='bath-water':p['mat']='water'
        m.extra['kinds']={**m.extra.get('kinds',{}),'bath-water':'continuous-visual'}
    m.extra['materialProfile']['stone']=['T_VKI_DwarfIn',1.5]
    return m
def citystreet(old):
    m=variant(old)
    # Actual vault rock breaks the flat cave ceiling above 9m eaves;
    # use irregular stone hangings and tall arch piers off house footprints.
    for n in (5,17,29,41):
        for e in (1.7,46.3):
            R.attach(m,'cave-overhang','Rock_Cave_FFOO_'+('ABC'[int(n)%3]),e,n,6.0,90 if e<24 else -90,(1.6,.8,1.0),tag='rock-face')
    for e in (18.5,29.5):
        for n in (5,43):R.attach(m,'street-lamp','Prop_Brazier_Dwarf',e,n,0,tag='brazier');m.lamps.append([e,n,1.5])
    for e in (22.2,25.8):
        for n in (4,12,36,44):m.box('street-kerb','stone',e,n,.025,.28,3.8,.05,'decor',True)
    return m
def palace(old):
    m=variant(old)
    if 'sealed-ship' in old:
        # Recessed beveled hull rib armor around unchanged cabin shell.
        # Preserve locked gate and interior route exactly; no second core.
        for n in (28.2,31.2,40.8,43.8):
            m.box('hull-ribs','slate',36.5,n,4.93,15.5,.43,.30,'blocker')
            for e in (29.0,44.0):m.box('hull-ribs','slate',e,n,2.2,.35,.48,4.4,'blocker')
        for n in (30.5,41.5):
            # Real angled armored shoulder plates and external engine canisters.
            beam(m,'hull-armor','slate',[29.0,n,4.1],[32.5,n,6.2],.35,2.6)
            beam(m,'hull-armor','slate',[44.0,n,4.1],[40.5,n,6.2],.35,2.6)
            m.box('engine-cowling','iron',42,n,5.15,3.8,2.0,1.10,'blocker')
            m.prism('engine-cap','rust',43.5,n,5.3,.76,.76,.60,10,role='blocker')
        m.box('ship-spine','slate',36.5,36,5.35,9.5,14.6,1.1,'blocker')
        for n in (33.1,38.9):
            for h in (.8,2.1,3.5):m.box('hull-trim','rust',28.75,n,h,.12,2.5,.17,'decor')
        # Gate unchanged; frame outside its clear polygon, emissive strips.
        for n in (34.2,37.8):
            m.box('airlock-frame','slate',28.78,n,1.75,.42,.38,3.5,'blocker')
            m.box('airlock-light','cyan',28.52,n,2.1,.07,.12,1.2,'decor')
        m.box('airlock-frame','slate',28.75,36,3.43,.42,4.05,.34,'blocker')
        m.box('airlock-light','cyan',28.5,36,3.43,.06,2.7,.12,'decor')
        for e in (31.2,38.6,42.2):
            for n in (28.4,43.6):m.box('interior-conduit','cyan',e,n,2.8,1.7,.10,.12,'decor')
        m.lamps.extend([[27.7,34.2,2.3],[27.7,37.8,2.3]])
    else:
        # Distinct grand column axis and cool crystal/stone ornaments.
        for n in (8,18,30,40):
            G.arch(m,'ritual-arches',24,n,0,3.2,2.6,.60,.65)
        for e in (9,39):
            for n in (7,19,31,43):
                R.attach(m,'palace-crystal','Prop_Crystals',e,n,0,0,(1.35,1.35,1.7),tag='crystal')
                m.lamps.append([e,n,1.3])
        for e in (20,28):
            for n in (4,12,36,44):m.box('inlaid-border','goldtrim',e,n,.012,.20,3.7,.024,'decor',True)
    return m
GROUPS={
'mine':['r3-mine-sorting-2-1-rail-reviewed','r4-crystal-return-linked'],
'river':['r2-river-upstream-source','r2-river-docks'],
'city':['r2-city-house-bath','r2-city-house-workshop','r2-city-house-guard','r2-city-house-residence','warrior-residence','warrior-forge','warrior-tavern','warrior-market','r3-city-west-trade'],
'palace':['r3-palace-sealed-ship','r3-palace-east-ritual']}
def emit(old,group):
    fn={'mine':mine,'river':river,'city':house if ('house-' in old or old.startswith('warrior-')) else citystreet,'palace':palace}[group]
    m=fn(old)
    # Real alpha-blended independent water mesh, not a floor or HLOD.
    orig=C.tex_bind
    def bind(raw,shell=None):
        data,meta=orig(raw,shell);j,buf=C.parse_glb(data)
        for mat in j.get('materials',[]):
            if mat['name']=='uw-underground-water':
                p=mat['pbrMetallicRoughness'];p['baseColorFactor']=[.07,.32,.39,.60];p['roughnessFactor']=.24;p['metallicFactor']=.08;mat['alphaMode']='BLEND';mat['doubleSided']=True
            if mat['name'] in ('uw-underground-cyan','uw-underground-amberglass'):
                mat['emissiveFactor']=[.08,.37,.43] if 'cyan' in mat['name'] else [.44,.24,.06]
        return C.pack_glb(j,buf),meta
    try:C.tex_bind=bind;R.emit(m)
    finally:C.tex_bind=orig
    ROOT.mkdir(parents=True,exist_ok=True)
    print('R5_ART',old,m.name,len(m.parts),len(m.native),flush=True)
if __name__=='__main__':
    group=sys.argv[1]
    for old in sys.argv[2:] or GROUPS[group]:emit(old,group)
