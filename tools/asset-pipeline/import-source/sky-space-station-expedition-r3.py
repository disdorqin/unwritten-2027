"""R3 actual auxiliary wing/port assembly. Existing 12 service rooms and
stairs are dependencies, not copies. Four fleet dock assemblies rigidly
repositioned into the same frame. Old canonical station/Tremor unchanged."""
from sky_space_r2_common import *
from PIL import Image,ImageDraw
import struct
S=BASE/'space';p=Pack('space','weiyang-expedition-r3','candidate-weiyang-service')
service=load(S/'weiyang-service-r2/index.json');fleet=load(S/'fleet-r3/index.json')
floor=[118,138,150,255];metal=[70,87,102,255];dark=[49,62,75,255];trim=[198,149,72,255];lite=[171,199,207,255]
def catwalk():
    m=Mesh();m.box([8,0,-.15],[16,1.72,.30],floor,obstacle=False)
    # Cross the existing stair core between the north/south flights.
    # No ceiling above stairs; do not replace or cover the old treads.
    for s in [-1,1]:
        m.box([8,s*.84,.55],[16,.08,1.10],metal)
        for e in [1,4,7,10,13,15]:m.box([e,s*.84,.58],[.12,.12,1.16],trim)
    return m
m=catwalk();bridge=p.make('core-catwalk',m,m,{'kind':'actual bridge support','polygon':[ [0,-.86,0],[16,-.86,0],[16,.86,0],[0,.86,0]],'guards':m.boxes},True,kind='repeated-static')
for h in [-6,0,6]:p.place(bridge,'core-catwalk-'+str(h),[27,0,h],cell=(0,0,int(h)))
# Real enclosed rooms; room frame E0..22, N[-7.5,7.5]. Entry at E0,
# lower room exit at E22; upper glass is a separate actual alpha material.
def room(kind,lod):
    m=Mesh();m.box([11,0,-.15],[22,15,.30],floor,obstacle=False)
    m.box([11,0,3.65],[22,15,.3],metal)
    for s in [-1,1]:
        # Keep actual entrance corridor >=3m wide at both ends.
        m.box([0,s*4.55,1.75],[.25,5.9,3.5],metal)
        m.box([0,s*1.55,1.2],[.28,.15,2.4],trim)
    m.box([0,0,3.02],[.25,3.2,.96],metal)
    if kind=='expedition':
        for s in [-1,1]:m.box([22,s*4.75,1.75],[.25,5.5,3.5],metal)
        m.box([22,0,3.03],[.25,4,.94],metal)
    else:m.box([22,0,1.75],[.25,15,3.5],metal)
    for s in [-1,1]:
        n=s*7.4
        if kind=='observation':
            m.box([11,n,.48],[22,.25,.96],metal)
            m.box([11,n,3.2],[22,.25,.6],metal)
            for x in [0,4.4,8.8,13.2,17.6,22]:m.box([x,n,1.9],[.26,.30,2.12],dark)
        else:m.box([11,n,1.75],[22,.25,3.5],metal)
    for x in [2,7,12,17,21]:m.box([x,0,3.43],[.15,11,.09],lite,obstacle=False)
    # R5 industrial near detail. Rails, conduit trunks and panels are
    # mounted on the outside strips, never across the central corridor.
    if lod==0:
        for s in [-1,1]:
            m.box([11,s*7.18,.18],[21.6,.10,.27],dark)
            m.box([11,s*6.87,3.28],[21.6,.12,.13],trim)
            if kind!='observation':
                for x in [2.5,7.5,12.5,17.5]:
                    m.box([x,s*7.16,2.67],[4.35,.14,.55],dark)
                    m.box([x,s*7.06,2.67],[3.85,.065,.35],metal)
                    for j in [-1.35,0,1.35]:
                        m.box([x+j,s*7.00,2.67],[.12,.055,.34],trim)
                    m.beam([x-1.8,s*6.84,3.16],[x+1.8,s*6.84,3.16],.12,.13,metal)
            else:
                for x in [2.2,6.6,11,15.4,19.8]:
                    m.box([x,s*7.04,.83],[3.8,.11,.10],trim)
            # Flush deck stripe marks sit below sweep clearance.
            for x in np.arange(2,21,2):
                m.box([float(x),s*1.65,.003],[1.35,.08,.006],trim,obstacle=False)
        for x in [2,7,12,17,21]:
            for s in [-1,1]:m.box([x,s*3.9,3.38],[.22,.60,.14],lite,obstacle=False)
    # Distinct actual furniture/equipment, not recolored room clones.
    if kind=='observation':
        for s in [-1,1]:
            for x in [5,12,18]:
                m.box([x,s*5.6,.46],[3.4,.9,.22],dark)
                m.box([x-1.2,s*5.6,.20],[.35,.7,.4],metal);m.box([x+1.2,s*5.6,.20],[.35,.7,.4],metal)
            m.box([18,s*3.1,.62],[2.2,1.5,1.24],metal)
            m.box([18,s*3.1,1.30],[1.9,1.3,.12],lite)
        m.box([20.2,0,1.0],[.9,2.0,2.0],dark)
    elif kind=='comms':
        for s in [-1,1]:
            for x in [5,10,15,19]:
                m.box([x,s*5.6,.9],[3.4,1.3,1.8],metal)
                m.box([x,s*5.45,1.9],[2.65,.15,.62],dark)
                if lod==0:
                    for dx in [-1.1,1.1]:
                        m.box([x+dx,s*5.22,1.34],[.18,.11,.19],trim)
                    for j in range(5):
                        m.box([x-.8+j*.40,s*5.21,1.43],[.10,.06,.08],lite)
                if lod==0:
                    for j in [-1,0,1]:m.box([x+j*.65,s*5.36,2.02],[.45,.025,.32],lite)
                m.box([x,s*3.6,.47],[.65,.65,.16],dark);m.box([x,s*3.6,.20],[.28,.28,.4],metal)
        m.box([19,0,1.0],[2.0,2.2,2.0],metal)
    else:
        for s in [-1,1]:
            for x in [4,9,14,18]:
                m.box([x,s*5.8,1.25],[3.2,1.8,2.5],metal)
                m.box([x,s*4.84,1.2],[2.8,.12,2.1],dark)
                m.box([x,s*4.76,1.12],[.32,.06,.35],trim)
                if lod==0:
                    for h in [.35,2.12]:m.box([x,s*4.75,h],[2.65,.08,.11],trim)
                    for dx in [-1.18,1.18]:m.box([x+dx,s*4.74,1.22],[.09,.10,1.7],metal)
            m.box([11,s*3.2,.48],[4.0,.8,.96],dark)
    return m
layouts=[(-6,'expedition','expedition-outfit-airlock'),(0,'comms','communications-briefing'),(6,'observation','panoramic-navigation')]
for h,kind,name in layouts:
    m=room(kind,0);a=p.make(kind+'-room',m,room(kind,1),{'kind':'actual room shell and furniture','floorPolygonENH':[[0,-7.5,0],[22,-7.5,0],[22,7.5,0],[0,7.5,0]],'obstacles':m.boxes,'portals':[{'positionENH':[0,0,0],'clearWidth':3.0,'clearHeight':2.5}]+([{'positionENH':[22,0,0],'clearWidth':3.8,'clearHeight':2.5}] if kind=='expedition' else [])},True)
    p.place(a,name,[43,0,h],cell=(0,0,h))
# Actual transparent window panels. Export GLB PBR BLEND material,
# never mistake transparent geometry for an open collision hole.
glass=Mesh()
for s in [-1,1]:
    for x in [2.2,6.6,11,15.4,19.8]:glass.box([x,s*7.4,1.9],[4.12,.11,1.89],[132,185,212,90],obstacle=True)
m=trimesh.Trimesh(vertices=glass.v,faces=glass.f,process=False)
m.visual=trimesh.visual.TextureVisuals(material=trimesh.visual.material.PBRMaterial(name='UW shared observation glazing',baseColorFactor=[.52,.73,.84,.24],metallicFactor=.05,roughnessFactor=.15,alphaMode='BLEND',doubleSided=True))
f=p.pub/'observation-glass.glb';f.parent.mkdir(parents=True,exist_ok=True);f.write_bytes(m.export(file_type='glb'))
r={'uri':'/'+f.relative_to(PUBLIC).as_posix(),'sha256':sha(f),'bytes':f.stat().st_size,'triangles':len(m.faces),'primitives':1,'bounds':{'min':enh(m.vertices).min(0).tolist(),'max':enh(m.vertices).max(0).tolist()}}
a=p.register('observation-glass',[r],{'kind':'solid glazing obstacle','boxes':glass.boxes,'support':False,'exteriorView':'shared orbital render space; no per-window camera'},False,source='D authored',family='shared-window-glazing')
p.place(a,'observation-glass',[43,0,6],cell=(0,0,6))
# Independent split sliding airlock leaves, real closed and open poses.
m=Mesh();m.box([0,0,1.29],[.20,1.87,2.5],dark)
for n in [-.72,.72]:m.box([.12,n,1.28],[.08,.12,.7],trim)
leaf=p.make('outfit-airlock-leaf',m,None,{'kind':'solid independently sliding leaf','boxes':m.boxes,'openOnlyWhenAuthorized':True},False,kind='dynamic-interactive')
opens={};leaves=[]
for s in [-1,1]:
    name='outfit-airlock-'+('left' if s<0 else 'right');closed=[65.24,s*.93,-6];op=[65.24,s*3.02,-6]
    p.place(leaf,name,closed,state='candidate.weiyang.outfit.'+name,cell=(1,0,-6));opens[name]={'position':op,'rotation':[0,0,0,1],'scale':[1,1,1]}
    leaves.append({'id':name,'closedENH':closed,'openENH':op,'motion':'slide sideways into frame pocket; actuator authority unbound'})
# R4: enclosed two-door pressure vestibule between the actual outfit room
# and unpressurized 144m berth spine. No atmosphere simulation or permission.
def port_chamber(near):
    m=Mesh();m.box([5.35,0,-.15],[10.7,8,.30],floor,obstacle=False)
    m.box([11.85,0,-.15],[2.3,3.6,.30],floor,obstacle=False)
    m.box([5.25,0,3.45],[10.5,8.3,.30],metal)
    for s in [-1,1]:
        m.box([5.25,s*4.06,1.65],[10.5,.18,3.3],metal)
        m.box([10,s*3.0,1.65],[.25,2.15,3.3],metal)
        m.box([11.65,s*1.75,.55],[1.7,.12,1.1],metal)
        if near:
            for x in [1.5,4,6.5,9]:
                m.box([x,s*3.94,1.65],[.17,.10,3.1],dark)
                m.box([x,s*3.77,2.55],[.9,.10,.15],lite)
    m.box([10,0,3.00],[.25,4,.60],metal)
    # Both tracks above leaf tops and actual walls on independent frame.
    for x in [.24,10.34]:m.box([x,0,2.65],[.26,8.3,.12],metal)
    for x in [2,5,8]:
        m.box([x,0,3.25],[.16,3,.08],lite,obstacle=False)
    return m
m=port_chamber(True)
a=p.make('port-connector',m,port_chamber(False),{'kind':'enclosed pressure vestibule and exterior apron','floorPolygons':[[[0,-4,0],[10.7,-4,0],[10.7,4,0],[0,4,0]],[[10.7,-1.8,0],[13,-1.8,0],[13,1.8,0],[10.7,1.8,0]]],'obstacles':m.boxes,'innerLeafPlaneE':.24,'outerLeafPlaneE':10.34,'pressure':'candidate inner/outer interlock; never both open outside offline geometry witness'},True)
p.place(a,'port-connector',[65,0,-6],cell=(1,0,-6))
for s in [-1,1]:
    name='dock-outer-airlock-'+('left' if s<0 else 'right');closed=[75.34,s*.93,-6];op=[75.34,s*3.02,-6]
    p.place(leaf,name,closed,state='candidate.weiyang.port.'+name,cell=(1,0,-6))
    opens[name]={'position':op,'rotation':[0,0,0,1],'scale':[1,1,1]}
    leaves.append({'id':name,'closedENH':closed,'openENH':op,'motion':'slide sideways outside outer frame; independent interlock unbound'})
# Select actual full dock assembly ONLY, no fleet exterior/asteroids duplication.
# Use one rigid rotation/translation, preserve the complete per-ship datum.
A={};I={}
for name in fleet['chunks']:
    c=load(S/'fleet-r3'/name)
    A.update({a['assetId']:a for a in c['assets']});I.update({i['instanceId']:i for i in c['instances']})
yaw=-math.pi/2;off=np.array([100.,0.,-6.])
def trans(v):return (rot(v,yaw)+off).tolist()
selected={'dock-spine'}
for ship in fleet['ships']:
    key=ship['id'];selected|={key+'-exterior','dock-'+key,*ship['interiorInstances'],*ship.get('externalModules',[])}
assert selected<=I.keys()
for key in sorted(selected):
    i=I[key];t=i['transform'];q=t['rotation'];a=2*math.atan2(q[1],q[3])+yaw
    p.reuse([A[i['assetId']]])
    st=i.get('stateBinding')
    pos=trans(t['position']);name='port-'+key
    p.place(i['assetId'],name,pos,a,t['scale'],'candidate.weiyang.port.'+key if st else None,cell=(math.floor(pos[0]/64),math.floor(pos[1]/64),-6))
    if key in fleet['openLeafPoses']:
        t=fleet['openLeafPoses'][key];q=t['rotation'];opens[name]={'position':trans(t['position']),'rotation':yawq(2*math.atan2(q[1],q[3])+yaw),'scale':t['scale']}
# Full new function routes from actual previous spine, connect actual
# selected dock, return through same doors. Each ship route from common hall.
routes=[
 {'id':'comms-room','pointsENH':[[20,0,0],[27,0,0],[43,0,0],[58,0,0]]},
 {'id':'observation-room','pointsENH':[[20,0,6],[27,0,6],[43,0,6],[58,0,6]]},
 {'id':'outfit-airlock','pointsENH':[[20,0,-6],[27,0,-6],[43,0,-6],[60,0,-6],[65,0,-6],[78,0,-6]]}]
for r in fleet['routes']:
    pts=[trans(q) for q in r['pointsENH']]
    routes.append({'id':'port-'+r['id'],'pointsENH':[[78,0,-6],*pts],'return':'same actual dock spine, aft leaf and aisle'})
stairs=[]
for h in [-6,0]:
    # Real existing switchback treads and mid-landing. Lower landing
    # south entry, upper north exit. Independent full path verification.
    q=[[23,-2,h],[26.85,-2,h]]
    q.extend([[27+(k+.5)*.33,-2,h+(k+1)*3/17] for k in range(17)])
    q.extend([[33.6,-2,h+3],[33.6,2,h+3]])
    q.extend([[27+(16.5-k)*.33,2,h+3+(k+1)*3/17] for k in range(17)])
    q.extend([[26.85,2,h+6],[23,2,h+6]])
    stairs.append({'id':'stair-'+str(h),'pointsENH':q})
# R4 real west access vestibules and sealed external approach corridors.
# Candidate world frame: E=256-localN, N=344+localE, H=localH.
# The existing canonical lower-north sealed wall and Tremor BSP are NOT removed.
# Shared 24m straight section with floor, wall, roof and industrial trim.
def tube(length,near=True):
    m=Mesh();m.box([length/2,0,-.15],[length,4,.30],floor,obstacle=False)
    m.box([length/2,0,3.45],[length,4.32,.30],metal)
    for s in [-1,1]:
        m.box([length/2,s*2.10,1.65],[length,.2,3.3],metal)
        m.box([length/2,s*1.97,.16],[length,.06,.32],dark)
        m.box([length/2,s*1.95,2.72],[length,.10,.12],trim)
        if near:
            # Actual conduit trunk and bolted panels along upper wall.
            m.box([length/2,s*1.84,2.98],[length,.12,.12],dark)
            for x in np.arange(1,length,3):

                m.box([float(x),s*1.89,1.7],[.12,.12,3.0],dark)
                m.box([float(x),s*1.85,.85],[.40,.09,.15],lite)
                m.box([float(x),s*1.79,1.22],[.68,.08,.48],metal)
                for dz in [-.14,.14]:m.box([float(x),s*1.74,1.22+dz],[.49,.04,.06],trim)
    for x in np.arange(1,length,3):
        m.box([float(x),0,3.24],[.18,2.4,.08],lite,obstacle=False)
    return m
def tube_asset(key,L):
    m=tube(L);return p.make(key,m,tube(L,False),{'kind':'local-enclosed-corridor','floorPolygonENH':[[0,-2,0],[L,-2,0],[L,2,0],[0,2,0]],'obstacles':m.boxes,'clearWidth':3.68,'clearHeight':3.15},True,kind='repeated-static')
shared=tube_asset('r4-corridor-24m',24)
# Vestibule shares existing west portal datum, wide enough to park both leaves.
m=Mesh();m.box([1.5,0,-.15],[3,8,.30],floor,obstacle=False);m.box([1.5,0,3.45],[3,8.3,.30],metal)
for s in [-1,1]:
    m.box([1.5,s*4.05,1.65],[3,.18,3.3],metal)
    m.box([3,s*3.05,1.65],[.22,2.1,3.3],metal)
m.box([3,0,2.96],[.22,4,.68],metal)
# Track on ceiling, clear of the moving leaves.
m.box([.46,0,2.64],[.32,8,.12],dark)
vest=p.make('r4-west-vestibule',m,m,{'kind':'local-enclosed-vestibule','floorPolygonENH':[[0,-4,0],[3,-4,0],[3,4,0],[0,4,0]],'obstacles':m.boxes},True,kind='repeated-static')
for h in [-6,0]:p.place(vest,'r4-west-vestibule-'+str(h),[-24,0,h],math.pi,cell=(-1,0,h))
# Lower north-mouth approach: stops 0.80 m outside old sealed wall center; clears old panel envelope.
# Cap is an actual immovable obstacle until an approved old portal exists.
l=tube_asset('r4-lower-approach',20.20)
p.place(l,'r4-lower-approach',[-27,0,-6],math.pi,cell=(-1,0,-6))
# Middle goes 7m west to a roomy elbow; then 136m towards Tremor.
l=tube_asset('r4-middle-first',5)
p.place(l,'r4-middle-first',[-27,0,0],math.pi,cell=(-1,0,0))
m=Mesh();m.box([0,0,-.15],[4,4,.30],floor,obstacle=False);m.box([0,0,3.45],[4.3,4.3,.30],metal)
# Entry east, exit south; keep exact shared edges clear.
m.box([-2.10,0,1.65],[.2,4.2,3.3],metal)
m.box([0,2.10,1.65],[4.2,.2,3.3],metal)
m.box([-.9,1.8,1.0],[.9,.18,1.8],dark)
m.box([0,0,3.25],[2.8,.18,.08],lite,obstacle=False)
el=p.make('r4-corridor-elbow',m,m,{'kind':'local-enclosed-elbow','floorPolygonENH':[[-2,-2,0],[2,-2,0],[2,2,0],[-2,2,0]],'obstacles':m.boxes},True)
p.place(el,'r4-middle-elbow',[-34,0,0],cell=(-1,0,0))
# 135m measured run from N=-2 to -137, split shared modules by real cell.
for j in range(5):
    q=[-34,-2-24*j,0];p.place(shared,'r4-tremor-tube-'+str(j),q,-math.pi/2,cell=(-1,math.floor((q[1]-12)/64),0))
tail=tube_asset('r4-tremor-tail',15)
p.place(tail,'r4-tremor-tail',[-34,-122,0],-math.pi/2,cell=(-1,-3,0))
# Solid pressure cap, both ends default permanently sealed. No triggers.
m=Mesh();m.box([0,0,1.65],[.30,4.2,3.3],metal)
m.box([.18,0,1.25],[.08,2.7,2.45],dark)
for s in [-1,1]:
    m.box([.235,s*1.25,1.25],[.07,.11,2.5],trim)
    for h in [.24,1.2,2.4]:m.box([.25,s*1.65,h],[.08,.16,.16],lite)
m.box([.24,0,2.8],[.08,1.6,.22],trim)
cap=p.make('r4-sealed-interface-cap',m,m,{'kind':'solid pressure bulkhead','obstacles':m.boxes,'openable':False,'permission':'never open without separately approved replacement seam'},False,kind='repeated-static')
p.place(cap,'r4-canonical-cap',[-47.20,0,-6],cell=(-1,0,-6))
p.place(cap,'r4-tremor-cap',[-34,-137,0],math.pi/2,cell=(-1,-3,0))
r4routes=[{'id':'r4-canonical-sealed-approach','pointsENH':[[-20,0,-6],[-24,0,-6],[-27,0,-6],[-46.35,0,-6]],'return':'same path to service spine; sealed cap not crossed'},
 {'id':'r4-tremor-sealed-approach','pointsENH':[[-20,0,0],[-24,0,0],[-27,0,0],[-34,0,0],[-34,-2,0],[-34,-136.1,0]],'return':'same path to service spine; sealed cap not crossed'}]
# Exact non-collinear control points, no double-transform, no new registry.
def world_service(x):return (rot(x,math.pi/2)+[256,344,0]).tolist()
def world_tremor(x):return (np.asarray(x)+[425,320,0]).tolist()
def frame_record(name,translation,angle,pts,f):
    return {'id':name,'translationENH':translation,'yawRadians':angle,'scale':[1,1,1],'controls':[{'localENH':q,'worldENH':f(q)} for q in pts],'space':'local ENH, metres; transform exactly once'}
joint={'service':frame_record('service',[256,344,0],math.pi/2,[[-24,0,-6],[0,4,0],[78,0,-6]],world_service),'tremor':frame_record('tremor',[425,320,0],0,[[-18.5,-10,0],[0,-10,0],[39,-35,.68]],world_tremor),'canonical':{'centerENH':[256,256,0],'decks':[-6,0,6],'outerRadius':40,'sealedLowerNorthENH':[256,296,-6],'originalFiveCabinsUnchanged':True,'actualOldBoundsENH':{'min':[201.92,203.76,-6.16],'max':[350.08,302.645,9.76]},'oldPortsENH':{'docking':[256,294,0],'bridge':[256,294,6],'broadcast':[218,256,0],'captain':[294,256,6],'reactor':[256,218,-6]},'oldGatePermissionsUnchanged':True},'endpoints':[{'id':'canonical','newCapWorldENH':world_service([-47.20,0,-6]),'oldSealedWallWorldENH':[256,296,-6],'status':'sealed; old bulkhead and support untouched, replacement requires approval'},{'id':'tremor','newCapWorldENH':world_service([-34,-137,0]),'originalInnerAirlockWorldENH':world_tremor([-18.5,-10,0]),'originalVisibleWestWallWorldENH':world_tremor([-25.875,-10,0]),'status':'sealed, no original brush/geometry removal; existing source airlock remains separate'}],'candidateBoundsDelta':'source visual extent may exceed existing 512m E and old minH -8; no registry change; review actual bounds before install','rejectedHangar':'all original R3 failed parts remain excluded; use the connected new port only after approval','pressure':'two independently closed vestibule leaves; distal caps fixed and non-traversable. No pressure simulation, EVA, transfer or new permission.'}
dump(p.src/'r4-joint-frames.json',joint)
p.finish({'r4InterfaceRoutes':r4routes,'r4JointFrames':'r4-joint-frames.json','serviceDependency':'weiyang-service-r2 (12 rooms and old stair mesh)','fleetDockSelection':'use selected port-* instances instead of fleet-r3 dock/interior instances; retain fleet exterior formations/asteroids only','rigidDockTransform':{'translationENH':off.tolist(),'yawRadians':yaw},'newRooms':[x[2] for x in layouts],'newRoomCount':3,'totalAuxiliaryRooms':15,'legacyFiveCabins':'unchanged separate canonical dependency; not counted as newly built','openLeafPoses':opens,'airlockLeaves':leaves,'routes':routes,'stairRoutes':stairs,'sourceDockRoutes':'fleet-r3/index.json','windowPolicy':{'glazing':'actual alpha blend material and solid collision obstacle','sharedRenderAssets':'alien/orbital-proxies-r3','perWindowCamera':False},'placementStatus':'service wing + port integrated and sealed west approaches built; canonical ring/Tremor bulkheads not penetrated; unpressurized dock boundary pending','pressureVestibule':{'innerPair':['outfit-airlock-left','outfit-airlock-right'],'outerPair':['dock-outer-airlock-left','dock-outer-airlock-right'],'closedByDefault':True,'interlock':'both-open only in offline geometry witness; production pressure/authorization/occupancy and sequenced door motion must be approved separately'},'runtime':'no gameplay/authority/registry'})
# Source-derived plan preview of assembled actual deck/port locations.
im=Image.new('RGB',(950,650),(24,37,49));d=ImageDraw.Draw(im)
def pix(q):return (round(70+(q[0]+24)*5),round(320-q[1]*3.6))
d.rectangle((pix([-24,4])[0],pix([-24,4])[1],pix([24,-4])[0],pix([24,-4])[1]),fill=(99,123,138))
d.rectangle((pix([27,.86])[0],pix([27,.86])[1],pix([43,-.86])[0],pix([43,-.86])[1]),fill=(120,138,151))
d.rectangle((pix([43,7.5])[0],pix([43,7.5])[1],pix([65,-7.5])[0],pix([65,-7.5])[1]),fill=(84,115,132))
d.rectangle((pix([65,1.8])[0],pix([65,1.8])[1],pix([78,-1.8])[0],pix([78,-1.8])[1]),fill=(125,147,157))
d.rectangle((pix([75,72])[0],pix([75,72])[1],pix([81,-72])[0],pix([81,-72])[1]),fill=(125,147,157))
for s in fleet['ships']:
    e,n,h=trans(s['originENH']);d.rectangle((pix([e-20,n+15])[0],pix([e-20,n+15])[1],pix([e+20,n-15])[0],pix([e+20,n-15])[1]),outline=(168,177,172),width=2);d.text(pix([e-8,n+8]),s['id'],fill='white')
for r in routes[2:]:d.line([pix(q) for q in r['pointsENH']],fill=(238,190,91),width=2)
d.text((20,20),'Lower auxiliary wing and 4 real berth assemblies (offline plan)',fill='white')
im.save(p.src/'plan-preview.png')
