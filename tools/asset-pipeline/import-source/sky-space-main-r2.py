"""DR2-1 offline full-size new sky island terrain, streets and starport.
Legacy core protected, old approach not mounted. Same A v1 asset contract.
"""
from sky_space_r2_common import *
from shapely.geometry import Polygon,Point,box,LineString
from shapely.ops import unary_union
from shapely import constrained_delaunay_triangles
from PIL import Image,ImageDraw
H=750.
P=Pack('sky','main-island-r2','sky')
base=load(BASE/'sky/three-source-v1/prototypes.json');P.reuse(base['assets'])
for filename in (BASE/'sky/functional-islands-v1').glob('*.chunk.json'):P.reuse(load(filename)['assets'])
# Old island outline radius <66m at H750; preserve a conservative 86m
# exclusion cylinder around every legacy core surface/anchor, including shaft.
old=Point(0,0).buffer(86,quad_segs=24)
outer=Polygon([(-480,-250),(72,-250),(120,-202),(120,202),(72,250),(-480,250),(-530,200),(-530,-200)])
land=outer.difference(old)
port=Polygon([(-700,-112),(-580,-112),(-580,40),(-700,40),(-730,10),(-730,-82)])
# Main rim ports, no old-city gate permission. Existing old south corridor is
# separately documented as reserved; don't obstruct its flight approach.
gaps=unary_union([box(118,27,122,37),box(-532,-37,-528,-27)])
port_gaps=box(-582,-37,-578,-27)
road_lines=[]
def road(points,w=8):
    l=LineString(points);road_lines.append(l.buffer(w/2,cap_style='square',join_style='round'));return points
loop=road([(-470,-170),(-120,-170),(101,-170),(101,170),(-120,170),(-470,170),(-470,-170)],10)
main=road([(-470,-32),(-360,-32),(-240,-32),(-120,-32)],10)
north=road([(-240,-32),(-240,170)],8)
south=road([(-240,-32),(-240,-170)],8)
east=road([(101,32),(120,32),(128,32),(131.6,32),(131.6,64),(192,64)],7)
west=road([(-470,-32),(-530,-32),(-580,-32),(-625,-32)],8)
port_paths=road([(-625,-80),(-625,8)],7)
plazas=[box(-270,-59,-211,-5),box(-176,-198,-115,-144),box(53,112,96,151),box(-654,-62,-597,-7)]
roads=unary_union(road_lines+plazas)
# Retained source towers, trees, furniture. Place full same-source house
# components, incl independent leaves; never scale an interior mismatch.
house_records=[]
def house(id,master,e,n,inward,zone):
    h=next(h for h in base['dwellings'] if h['id']==master)
    floor=load(BASE/'sky/three-source-v1'/master/'support.json')['floors'][0]
    op=next(o for o in floor['openings'] if o['kind']=='Entrance')
    t=np.array(op['b'][:2])-np.array(op['a'][:2]);t/=np.linalg.norm(t)
    v=np.array([-t[1],t[0]])
    if np.dot(v,np.mean(np.array(floor['outline'])[:,:2],axis=0))<0:v=-v
    angle=math.atan2(inward[1],inward[0])-math.atan2(v[1],v[0]);p=np.array([e,n,H])
    body=h['components'][0]['assetId'];bounds=aabb(P.assets[body]['visual']['bounds'],p,angle)
    occupied=box(*bounds['min'][:2],*bounds['max'][:2])
    assert (land if zone=='main' else port).buffer(-.25).covers(occupied),id
    assert all(not occupied.intersects(box(*r['bounds']['min'][:2],*r['bounds']['max'][:2])) for r in house_records),id
    for part in h['components']:
        t=part['transform'];q=t['rotation'];state=part.get('stateBinding')
        P.place(part['assetId'],id+'-'+part['instanceId'],rot(t['position'],angle)+p,2*math.atan2(q[1],q[3])+angle,t['scale'],None if not state else 'candidate.'+id+'.'+state)
    approach=p-np.array([*inward,0])*8
    road([tuple(approach[:2]),(e,n)],3.2)
    house_records.append({'id':id,'master':master,'zone':zone,'entranceENH':p.tolist(),'approachENH':approach.tolist(),'inwardEN':list(inward),'yawRadians':angle,'bounds':bounds,'support':P.assets[body]['collision']['uri'],'roomSource':master,'status':'same-source complete assembly; donor interior proof retained, new placement offline'})
# Four blocks of new residential and two port service houses.
for k,(e,n) in enumerate([(-435,-50),(-399,-50),(-354,-50),(-318,-50),(-435,-14),(-399,-14),(-354,-14),(-318,-14)]):
    house('main-house-'+str(k+1),base['dwellings'][k]['id'],e,n,(0,-1) if n<-32 else (0,1),'main')
house('port-waiting','house-25',-612,-55,(1,0),'port')
house('port-service','house-89',-612,0,(1,0),'port')
# Port runway with unobstructed 82 x 12 strip, repair and return taxiway.
runway=box(-696,-91,-684,-9);plazas.append(runway)
roads=unary_union(road_lines+plazas)
# Actual shared plaza pavilions and stone seating; separate supports.
def pavilion(lod):
    b=Mesh();c=[153,148,125,255];wood=[99,81,61,255];roof=[87,122,124,255]
    for e in [-5.5,5.5]:
        for n in [-4.,4.]:b.box([e,n,2.25],[.55,.55,4.5],c)
    b.box([0,0,4.55],[12.2,9.3,.25],wood)
    for e in [-6.1,6.1]:
        b.face([[e,-4.65,4.68],[0,-4.65,6.45],[0,4.65,6.45],[e,4.65,4.68]],roof)
    if lod==0:
        for e in [-5.4,5.4]:
            b.box([e,0,.48],[.48,5,.32],c);b.box([e,-2.0,.22],[.44,.4,.44],wood);b.box([e,2.0,.22],[.44,.4,.44],wood)
    return b
pav=pavilion(0);pavid=P.make('pavilion',pav,pavilion(1),{'kind':'open-pavilion','obstacles':pav.boxes,'groundSupport':'terrain'},kind='repeated-static')
for name,e,n in [('mother-west-pavilion',-258,-49),('academy-courtyard-pavilion',-150,-188),('starport-maintenance',-648,-52),('ring-shelter',-447,146)]:
    P.place(pavid,name,[e,n,H])
# Star-highland candidate: actual stair and platform, not another star gate.
# Place close to protected core yet on new land, not replacing old platform.
hi=Mesh();hi_far=Mesh();stone=[170,165,145,255];rail=[121,133,125,255]
for b in [hi,hi_far]:
    b.box([0,0,1.8],[22,18,3.6],stone,obstacle=False)
    for k in range(20):b.box([0,-9-(19-k)*.34-.17,(k+1)*.18/2],[4.0,.34,(k+1)*.18],stone,obstacle=False)
    for s in [-1,1]:
        b.box([s*10.8,0,4.18],[.35,18,1.16],rail)
        b.box([s*6.5,-8.8,4.18],[8.6,.35,1.16],rail)
        b.box([s*2.12,-12.4,1.5],[.25,6.8,1.0],rail,obstacle=False)
    b.box([0,8.8,4.18],[22,.35,1.16],rail)
    b.box([0,4,4.5],[1.5,1.5,1.8],[99,124,129,255])
    b.box([0,4,6.6],[.55,.55,2.6],[199,209,169,255])
high=P.make('star-view-terrace',hi,hi_far,{'kind':'stepped-terrace','supportPolygons':[{'polygon':[[-11,-9,3.6],[11,-9,3.6],[11,9,3.6],[-11,9,3.6]]}]+[{'polygon':[[-2,-9-(20-k)*.34,(k+1)*.18],[2,-9-(20-k)*.34,(k+1)*.18],[2,-9-(19-k)*.34,(k+1)*.18],[-2,-9-(19-k)*.34,(k+1)*.18]]} for k in range(20)],'guards':hi.boxes,'uniqueGate':'none; original gate preserved'},True)
P.place(high,'star-view-terrace',[69,133,H])
# Shared bridge scaled along longitudinal axis only; cross section unchanged.
bridge='uw.sky.annex.bridge64'
P.place(bridge,'main-residential-bridge',[120,32,H],0,(8/64,1,1))
P.place(bridge,'starport-bridge',[-580,-32,H],0,(50/64,1,1))
# Existing tree source reused, selected locations clear of roads/structures.
tree_positions=[(-493,-210),(-450,-210),(-390,-215),(-330,-214),(-271,-216),(-210,-215),(-84,-216),(30,-218),
                (-492,211),(-410,219),(-340,213),(-275,212),(-200,212),(-127,218),(20,216),(-505,78),
                (-380,77),(-320,82),(-180,94),(-117,120),(-376,-97),(-322,-100),(-177,-87),(113,-105),
                (-713,-60),(-714,-12),(-663,18)]
for i,(e,n) in enumerate(tree_positions):
    assert (land if e>-530 else port).covers(Point(e,n))
    P.place('uw.sky.tree.'+str(4101 if i%3==0 else 4103),'new-tree-'+str(i),[e,n,H],i*.7)
# Road/grass material and tapering underside share one piece per 64m cell.
# Actual support triangles are independently emitted from the near top;
# no render AABB physics. Far geometry has identical footprint.
def polys(g):
    if g.is_empty:return []
    if g.geom_type=='Polygon':return [g]
    if hasattr(g,'geoms'):return [p for x in g.geoms for p in polys(x)]
    return []
def lines(g):
    if g.is_empty:return []
    if g.geom_type=='LineString':return [g]
    if hasattr(g,'geoms'):return [p for x in g.geoms for p in lines(x)]
    return []
def terrain(zone,shape,openings):
    boundary=shape.boundary;guards=boundary.difference(openings)
    for i in range(math.floor(shape.bounds[0]/64),math.ceil(shape.bounds[2]/64)):
      for j in range(math.floor(shape.bounds[1]/64),math.ceil(shape.bounds[3]/64)):
        e0,n0=i*64,j*64;clip=shape.intersection(box(e0,n0,e0+64,n0+64))
        if clip.area<.001:continue
        surface=[];local_guards=[]
        def make(step,near):
            b=Mesh()
            def local(p,h):return [p[0]-e0,p[1]-n0,h]
            def depth(p):
                d=Point(p).distance(boundary)
                return -5-min(d,120)*.70+min(d,8)*.16*math.sin(p[0]*.09+p[1]*.13)
            for e in range(e0,e0+64,step):
              for n in range(n0,n0+64,step):
                sub=clip.intersection(box(e,n,e+step,n+step))
                for pp in polys(sub):
                  if pp.area<.00001:continue
                  for t in constrained_delaunay_triangles(pp).geoms:
                    coords=list(t.exterior.coords)[:3]
                    if not Polygon(coords).exterior.is_ccw:coords=coords[::-1]
                    center=t.centroid;shade=int(5*math.sin(e*.17+n*.21))
                    rgb=np.array([169,163,147] if roads.covers(center) else [112,139,107])+shade
                    top=[local(p,0) for p in coords];b.face(top,rgb.tolist()+[255])
                    b.face([local(p,depth(p)) for p in coords[::-1]],[94+shade,108+shade,111+shade,255])
                    if near:surface.append(top)
            for line in lines(boundary.intersection(box(e0,n0,e0+64,n0+64))):
                pts=list(line.coords)
                for x,y in zip(pts,pts[1:]):
                    if np.linalg.norm(np.array(y)-x)<.001:continue
                    b.face([local(x,0),local(y,0),local(y,depth(y)),local(x,depth(x))],[101,115,115,255])
            for line in lines(guards.intersection(box(e0,n0,e0+64,n0+64))):
                for x,y in zip(list(line.coords),list(line.coords)[1:]):
                    d=np.array(y)-x;L=float(np.linalg.norm(d))
                    if L<.01:continue
                    center=(np.array(x)+y)/2-[e0,n0];a=math.atan2(d[1],d[0])
                    b.box([*center,.57],[L,.36,1.14],[162,155,139,255],a)
                    if near:local_guards.append(b.boxes[-1])
            return b
        a=make(8,True);b=make(16,False)
        key=zone+'-terrain-'+str(i)+'-'+str(j)
        id=P.make(key,a,b,{'kind':'exact-independent-support-triangles','frame':'local ENH metres','trianglesENH':surface,'guards':local_guards,'rockBottomVisualOnly':True},True)
        P.place(id,key,[e0,n0,H],cell=(i,j,0))
terrain('main',land,gaps);terrain('port',port,port_gaps)
# Actual ground route witnesses use exact generated terrain top polygon and
# shared bridge supports, with conservative house/pavilion/tree exclusions.
bridge_polys=[box(119.93,28,128.07,36),box(-580.4,-36,-529.6,-28)]
support=unary_union([land,port,*bridge_polys,box(128,0,256,128)])
# Core protection and all independent original anchor coordinates unchanged.
# The proposed old-aircraft corridor connector is NOT built through old runway.
routes=[]
def route(id,pts,exempt=()):
    l=LineString(pts);assert support.buffer(.001).covers(l.buffer(.29,cap_style='flat')),(id,'unsupported')
    for h in house_records:
        if h['id'] in exempt:continue
        b=box(*h['bounds']['min'][:2],*h['bounds']['max'][:2])
        assert not l.buffer(.29).intersects(b),(id,h['id'])
    routes.append({'id':id,'pointsENH':[[*p,H] for p in pts],'lengthMetres':l.length,'supportWitness':'actual terrain polygon + bridge exact support; donor interiors separate; full mesh controller pending'})
route('main-ring',loop)
route('main-to-residential',[(101,32),(120,32),(128,32),(131.6,32),(131.6,64),(192,64)])
route('main-to-starport',[(-470,-32),(-530,-32),(-580,-32),(-625,-32),(-625,-80),(-680,-80),(-680,-76),(-690,-76),(-690,-80)])
for h in house_records:
    e,n,_=h['approachENH'];x,y,_=h['entranceENH']
    start=(e,-32) if h['zone']=='main' else (-625,n)
    route(h['id']+'-approach',[start,(e,n),(x,y)],(h['id'],))
route('star-highland-approach',[(101,110),(69,110),(69,117.1)])
# Source-derived plan preview; depicts actual geometry/placement, not real
# first-person runtime evidence. Do not count unconstructed old connector.
img=Image.new('RGB',(1240,800),(36,48,64));dr=ImageDraw.Draw(img)
def pix(p):return (int(45+(p[0]+750)*1.2),int(40+(330-p[1])*1.2))
def poly(g,color):
    for p in polys(g):
        dr.polygon([pix(q) for q in p.exterior.coords],fill=color)
        for r in p.interiors:dr.polygon([pix(q) for q in r.coords],fill=(36,48,64))
poly(land,(112,139,107));poly(port,(112,139,107));poly(old,(51,65,78));poly(roads.intersection(unary_union([land,port])),(169,163,147))
for p in bridge_polys:poly(p,(169,163,147))
for h in house_records:poly(box(*h['bounds']['min'][:2],*h['bounds']['max'][:2]),(165,106,74))
for e,n in tree_positions:
    x,y=pix((e,n));dr.ellipse((x-3,y-3,x+3,y+3),fill=(46,83,50))
for r in routes:dr.line([pix(p) for p in r['pointsENH']],fill=(244,224,143),width=2)
for label,p in [('Old core: protected',(0,0)),('Main residences',(-400,-32)),('Starport',(-680,-60)),('Star terrace',(90,133)),('Existing annex ->',(134,64))]:dr.text(pix(p),label,fill='white')
img.save(P.src/'plan-preview.png')
P.finish({'mainBoundsEN':list(outer.bounds),'mainAreaM2':land.area,'protectedCoreRadius':86,'portBoundsEN':list(port.bounds),'portAreaM2':port.area,'newHouses':house_records,'routes':routes,'runwayCandidateEN':list(runway.bounds),'legacyAnchorPolicy':'old core untouched, original star gate sole authority; old-core flight/foot connection pending','selection':['main-island-r2','residential-island-main-link-v2 (instead of v1)','functional-islands-v1'],'stateVariants':'shared geometry; original dream/ruin state mapping pending','starTerrace':'new observation terrace only, not gate'})
