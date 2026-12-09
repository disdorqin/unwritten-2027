"""R3 civic fabric: real mother-tree satellite garden, starport repair hangar,
cloud watchtower, and academy court; all additive to selected sky packages."""
from sky_space_r2_common import *
from PIL import Image,ImageDraw
p=Pack('sky','civic-r3','sky');H=750.
stone=[169,161,144,255];dark=[99,110,112,255];wood=[107,83,62,255];roof=[82,112,120,255];gold=[202,181,125,255]
green=[81,124,93,255];earth=[109,95,72,255];blue=[116,187,177,255]
def paving(m,e,n,w,d):
    m.box([e,n,.006],[w,d,.012],stone,obstacle=False)
def crystal(m,e,n,h,r,level):
    sides=6 if level==0 else 4
    rings=[(0,r*.78),(.22*h,r),(.73*h,r*.8),(h,0)]
    for (z1,r1),(z2,r2) in zip(rings,rings[1:]):
        for k in range(sides):
            a=2*math.pi*k/sides;b=2*math.pi*(k+1)/sides
            m.face([[e+r1*math.cos(a),n+r1*math.sin(a),z1+.35],[e+r1*math.cos(b),n+r1*math.sin(b),z1+.35],[e+r2*math.cos(b),n+r2*math.sin(b),z2+.35],[e+r2*math.cos(a),n+r2*math.sin(a),z2+.35]],blue if k%2 else [91,156,154,255])
def garden(level):
    m=Mesh()
    paving(m,0,0,44,36)
    # The primary east-west and north-south aisles remain wide.
    for e in [-13,13]:
      for n in [-10,10]:
        m.box([e,n,.30],[12,8,.60],stone);m.box([e,n,.63],[11,7,.12],earth)
        for j in range(5 if level==0 else 3):
            x=e+(j%3-1)*2.2;y=n+(j//3-.5)*3
            m.box([x,y,.9],[1.4,1.4,.44],green)
        for j in range(3):
            crystal(m,e+(j-1)*2.2,n,1.1+j*.40,.45+j*.12,level)
    for e in [-7,7]:
      for n in [-4,4]:
        m.box([e,n,.48],[3,.65,.18],wood)
        m.box([e-1.1,n,.22],[.32,.55,.44],stone);m.box([e+1.1,n,.22],[.32,.55,.44],stone)
    # Two narrow ornamental basins, not support; their solids and water
    # are away from the centre cross walk.
    for n in [-15,15]:
        for e in [-4,4]:m.box([e,n,.24],[.45,3,.48],stone)
        for y in [-1.3,1.3]:m.box([0,n+y,.24],[8.4,.4,.48],stone)
        m.box([0,n,.12],[7.5,2.2,.24],[85,144,157,255])
    return m
m=garden(0);a=p.make('crystal-court',m,garden(1),{'kind':'real obstacles on independent main terrain','boxes':m.boxes,'terrainOwnsSupport':True,'motherTree':'original canonical tree retained, this is a satellite court'},False)
p.place(a,'crystal-court',[-115,0,H])
# The court links the original ring through the existing main road.
# Keep ground overlay flush and no secondary orbital entrance.
m=Mesh();paving(m,0,0,4,20)
a=p.make('court-approach',m,None,{'kind':'visual surface overlay; terrain owns support'},False)
p.place(a,'court-approach',[-120,-24,H])
def hangar(level):
    m=Mesh()
    # 26m wide x 24m long, 7.5m high, open full height east entrance
    # (local +E). Side and rear walls, actual roof and distinct work bays.
    for n in [-11.8,11.8]:
        m.box([0,n,3.0],[26,.4,6],stone)
    m.box([-12.8,0,3.0],[.4,24,6],stone)
    for n in [-10.5,10.5]:
        m.box([12.65,n,3],[.7,3,6],stone)
    m.box([12.65,0,6.15],[.7,24,.55],wood)
    # Double pitched roof, north/south slopes, closed triangular ends.
    for s in [-1,1]:
        m.face([[-13.5,0,8.2],[13.5,0,8.2],[13.5,s*12.5,6.0],[-13.5,s*12.5,6.0]],roof)
        m.face([[-13.5,s*12.5,6],[-13.5,0,8.2],[-13.5,0,6]],wood)
        m.face([[13.5,s*12.5,6],[13.5,0,6],[13.5,0,8.2]],wood)
    for e in [-10,-5,0,5,10]:
        for n in [-11.4,11.4]:
            m.box([e,n,3],[.45,.5,6],wood)
            m.beam([e,n,6],[e,0,8.05],.28,.34,wood)
        m.beam([e,-11.2,5.9],[e,11.2,5.9],.22,.22,wood)
    # actual repair benches, storage, wing cradle on both side strips.
    for s in [-1,1]:
        for e in [-8,-2,4]:
            m.box([e,s*9,1.0],[3.8,1.5,.18],wood)
            m.box([e-1.5,s*9,.45],[.35,1.2,.9],dark)
            m.box([e+1.5,s*9,.45],[.35,1.2,.9],dark)
            m.box([e,s*10.2,1.8],[3.6,.6,3.5],dark)
        m.box([-9,s*6.6,.75],[2.5,2,.25],gold)
    paving(m,0,0,25,22)
    if level==0:
        for e in range(-9,13,3):
            for s in [-1,1]:m.box([e,s*4.8,.018],[1.1,.12,.018],gold,obstacle=False)
    return m
m=hangar(0);a=p.make('repair-hangar',m,hangar(1),{'kind':'real roof walls fixtures on independent terrain','boxes':m.boxes,'entranceWidthMetres':18,'entranceClearHeight':5.8,'terrainOwnsSupport':True},False)
p.place(a,'starport-repair-hangar',[-657,9,H])
# Watchtower: real stairs + raised open platform + canopy. No gate.
rise=.18;run=.34;steps=20;high=rise*steps
def watch(level):
    m=Mesh()
    # actual rectangular raised platform on four solid piers.
    for x in [-4.8,4.8]:
      for y in [-4.8,4.8]:m.box([x,y,high/2],[.85,.85,high],stone)
    m.box([0,0,high-.19],[12,12,.38],stone,obstacle=False)
    for k in range(steps):
        y=-6-(steps-k-.5)*run;h=(k+1)*rise
        m.box([0,y,h/2],[2.8,run,h],stone,obstacle=False)
    for s in [-1,1]:
        for y in [-5.8,5.8]:m.box([s*5.8,y,high+.7],[.55,.55,1.4],stone)
        m.box([s*5.8,0,high+.55],[.25,12,1.1],stone)
        m.box([s*3.9,-5.8,high+.55],[4.1,.25,1.1],stone)
        for y in [-5,5]:m.box([s*5,y,high+2.7],[.32,.32,5.4],wood)
        m.beam([s*1.35,-6-steps*run,.92],[s*1.35,-6,high+.92],.13,.13,wood)
    m.box([0,5.8,high+.55],[12,.25,1.1],stone)
    # roof arch / clock beam and side benches; central path unobstructed
    for s in [-1,1]:
        m.face([[-6.3,0,high+6.5],[6.3,0,high+6.5],[6.3,s*6.3,high+5.4],[-6.3,s*6.3,high+5.4]],roof)
        m.box([s*3.9,1.8,high+.45],[.7,3.4,.2],wood)
    m.box([0,3.4,high+.9],[1.35,1.35,1.8],dark)
    m.box([0,3.4,high+2.05],[.55,.55,.5],gold)
    if level==0:
        for k in range(0,steps,3):
            y=-6-(steps-k-.5)*run;h=(k+1)*rise
            for s in [-1,1]:m.box([s*1.35,y,h+.45],[.1,.1,.90],wood)
    return m
m=watch(0);surfs=[{'polygon':[[-6,-6,high],[6,-6,high],[6,6,high],[-6,6,high]]}]
for k in range(steps):
    y=-6-(steps-k)*run;h=(k+1)*rise
    surfs.append({'polygon':[[-1.4,y,h],[1.4,y,h],[1.4,y+run,h],[-1.4,y+run,h]]})
a=p.make('cloud-watchtower',m,watch(1),{'kind':'independent stair and deck support','supportPolygons':surfs,'guardsAndFixtures':m.boxes,'riseMetres':rise,'treadMetres':run},True)
p.place(a,'cloud-watchtower',[30,145,H])
# Narrow actual academy entry court between two pre-existing houses.
# Keep exactly the original school central entrance unobstructed.
m=Mesh();paving(m,0,0,7.4,6.6)
for e in [-2.9,2.9]:
    m.box([e,0,.45],[.55,2.8,.22],wood)
    for n in [-.95,.95]:m.box([e,n,.18],[.42,.36,.36],stone)
a=p.make('academy-entry-court',m,m,{'kind':'ground overlay and seating','boxes':m.boxes,'terrainOwnsSupport':True},False)
p.place(a,'academy-entry-court',[224,91,H])
routes=[
 {'id':'mother-court','pointsENH':[[-120,-32,H],[-120,-18,H],[-120,0,H],[-101,0,H]],'return':'same actual path'},
 {'id':'starport-repair','pointsENH':[[-625,-32,H],[-625,9,H],[-644,9,H],[-657,9,H],[-666,9,H]],'return':'same actual entrance'},
 {'id':'watchtower','pointsENH':[[101,110,H],[30,110,H],[30,132.1,H]]+[[30,145-6-(steps-k-.5)*run,H+(k+1)*rise] for k in range(steps)]+[[30,140,H+high],[30,145,H+high]],'return':'same real steps'},
 {'id':'academy-court','pointsENH':[[224,64,H],[224,82,H],[224,94.4,H]],'return':'same actual path'}]
p.finish({'features':[{'id':'crystal-court','extentEN':[44,36],'placementENH':[-115,0,H],'function':'satellite plaza, no second mother tree'},{'id':'starport-repair-hangar','extentEN':[26,24],'placementENH':[-657,9,H],'function':'actual roof/benches/open service bay'},{'id':'cloud-watchtower','extentEN':[12,18.8],'placementENH':[30,145,H],'function':'walkable watch deck, no orbital gate'},{'id':'academy-entry-court','extentEN':[7.4,6.6],'placementENH':[224,91,H],'function':'entry axis seats and court'}],'routes':routes,'selection':['main-island-r2','residential-island-main-link-v2','functional-islands-v1','core-link-r3','civic-r3'],'originalCore':'unchanged','runtime':'offline only; source and new geometry must be mounted atomically'})
# Orthographic plan from actual generated feature placement/route metadata.
im=Image.new('RGB',(1000,650),(35,48,58));d=ImageDraw.Draw(im)
for k,f in enumerate(load(p.src/'index.json')['features']):
    x=25+(k%2)*490;y=25+(k//2)*320;d.text((x,y),f['id'],fill='white')
    e,n,_=f['placementENH'];w,z=f['extentEN'];s=min(360/w,220/z)
    d.rectangle((x+30,y+40,x+30+w*s,y+40+z*s),outline=(189,173,130),width=3)
    d.text((x+30,y+270),str(f['extentEN'])+' m; EN '+str([e,n]),fill='white')
im.save(p.src/'plan-preview.png')
