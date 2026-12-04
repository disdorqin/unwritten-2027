"""DR2-3/R3: actual TLS-derived external equipment + same-datum pressure hull,
shared verified cabin, boarding docks and candidate battle-space assets.
Offline only; no flight, weapons, permissions, registry or gameplay.
"""
from sky_space_r2_common import *
from PIL import Image,ImageDraw
TLS=BASE/'space/tls-v1'
p=Pack('space','fleet-r3','candidate-fleet')
source=load(TLS/'index.json')
board=load(TLS/'boarding-v1/assembly.json')
seat=load(TLS/'cockpit-assembly.json')
sup=load(TLS/'boarding-v1/support-triangles.json')
donor=board['packs'][0]
p.reuse(load(BASE/'alien/shared-r2/assets.json'))
# All original shared geometry retains same IDs/URIs; refit parts are new stable masters.
ids={}
for r in board['assets']:
    key=r['id'];aid='uw.alien.shared-r2.'+key
    if aid not in p.assets:
        aid=p.register(key,[import_record(r)],{'kind':'source-local exact mesh reference','mesh':r['uri'],'supportTriangles':sup.get(key),'sourceSha256':r['sha256']},key in sup,kind='dynamic-interactive' if key=='aft-pressure-leaf' else 'repeated-static',source=r.get('source','TLS boarding'),license='MIT' if 'TLS' in r.get('source','') or r.get('license')=='MIT' else 'Project-authored',revision=source['sourceRevision'])
    ids[key]=aid
# Original exported TLS exterior material groups, transformed from actual node matrices.
colors={'accent':[184,116,56,255],'machinery':[53,63,74,255],'metal':[109,127,140,255],'paint':[162,176,181,255],'paint_big':[142,158,168,255],'paint_fine':[117,135,147,255],'structure':[64,78,89,255],'trim':[98,115,126,255],'lit':[208,235,247,255]}
def external(level):
    r=next(r for r in source['records'] if r['id']=='hull-lod'+str(level))
    assert sha(PUBLIC/r['uri'].lstrip('/'))==r['sha256']
    s=trimesh.load(PUBLIC/r['uri'].lstrip('/'),force='scene',process=False,skip_materials=True)
    out=[]
    for node in s.graph.nodes_geometry:
        mat,k=s.graph[node];m=s.geometry[k].copy();m.apply_transform(mat)
        v=enh(m.vertices);f=m.faces
        # Keep whole triangles on either lateral external wing, no central
        # skin/glazing from incompatible upstream exterior frame.
        if k=='glass':continue
        keep=(np.min(v[f][:,:,0],axis=1)>5.4)|(np.max(v[f][:,:,0],axis=1)<-5.4)
        if keep.any():out.append((k,v,f[keep]))
    return out
ext=[external(k) for k in range(3)]
CFG={
'interceptor':{'wing':(4.9,.24,.29),'nacelleN':-2.2,'section':2.45,'tail':2.7,'accent':[70,156,187,255]},
'escort':{'wing':(6.7,.34,.35),'nacelleN':-1.7,'section':2.85,'tail':3.2,'accent':[155,117,71,255]},
'expedition':{'wing':(5.4,.48,.44),'nacelleN':-3.6,'section':3.15,'tail':3.6,'accent':[95,145,118,255]},
'transport-engineering':{'wing':(8.1,.39,.41),'nacelleN':-3.4,'section':3.8,'tail':4.4,'accent':[183,119,66,255]}}
def hull(c,level):
    m=Mesh();shell=[124,142,152,255];dark=[65,80,91,255];trim=c['accent']
    # Exterior top and bottom sit outside actual hab_bay walls.
    # Original TLS interior front at N=3.38; donor cockpit itself owns all
    # glass ahead of N=3.38. Aft end open through original leaf/apron.
    stations=[(-7.31,c['tail'],3.05),(-5,c['section'],3.22),(0,c['section'],3.15),(3.32,2.28,2.76)]
    def ring(n,w,h):return [[-w+.35,n,-.42],[w-.35,n,-.42],[w,n,-.05],[w,n,h-.36],[w-.35,n,h],[-w+.35,n,h],[-w,n,h-.36],[-w,n,-.05]]
    for a,b in zip(stations,stations[1:]):
        A,B=ring(*a),ring(*b)
        for k in range(8):m.face([A[k],A[(k+1)%8],B[(k+1)%8],B[k]],shell if k in [3,4,5] else dark)
    for s in [-1,1]:
        # Outboard booms start outside actual corridor, attach to shell side.
        m.box([s*(c['section']+1.0),-2.0,1.12],[2.8,4.8,.8],dark,obstacle=False)
        m.box([s*(c['section']+.12),-3.5,1.05],[.24,6.0,.7],trim,obstacle=False)
        if level<2:
            for n in [-5.8,-3.8,-1.8,.2,2.2]:m.box([s*(c['section']+.05),n,2.1],[.12,.55,.25],trim,obstacle=False)
    # Native TLS mesh faces form actual outboard propulsion assemblies;
    # rigid per-axis transformation is explicit, no invented source datum.
    wx,ns,hs=c['wing']
    for name,v,f in ext[level]:
        q=v.copy()
        q[:,0]=np.sign(q[:,0])*(c['section']+.65+(abs(q[:,0])-5.4)*wx/9)
        q[:,1]=q[:,1]*ns+c['nacelleN'];q[:,2]=q[:,2]*hs+.8
        qmesh=trimesh.Trimesh(vertices=pc(q),faces=f,process=False);qmesh.remove_unreferenced_vertices()
        m.mesh(qmesh,colors.get(name,shell))
    # R5: segmented access plating, ribs and identification strip on
    # the exterior skin, never extrude into the common cabin.
    if level<2:
        for s in [-1,1]:
            for n in [-4.45,-3.0,-1.55,-.1,1.35]:
                m.box([s*(c['section']-.39),n,3.205],[.58,1.22,.045],trim,obstacle=False)
                if level==0:
                    m.box([s*(c['section']-.39),n,3.24],[.36,.09,.04],[78,93,104,255],obstacle=False)
            for n in [-4.7,-2.0,.7]:
                m.box([s*(c['section']+.07),n,2.55],[.12,1.45,.12],dark,obstacle=False)
    if c['tail']>4:
        for s in [-1,1]:
            m.box([s*3.85,-4.4,1.3],[1.1,5.2,2.6],trim,obstacle=False)
            m.box([s*3.85,-4.4,2.7],[1.25,5.3,.15],dark,obstacle=False)
    return m
hulls={}
for key,c in CFG.items():
    rr=[hull(c,k).export(p.pub/(key+'-hull-lod'+str(k)+'.glb')) for k in range(3)]
    hulls[key]=p.register(key+'-hull',rr,{'kind':'actual exterior mesh collision candidate','geometryUri':rr[0]['uri'],'support':False,'protectedCabinLocalENH':[[-2.2,-10.24,0],[2.2,7.66,2.65]],'datum':'shared boarding/cockpit ENH; no old exterior central skin','damageZones':['nose','pressure-shell','left-engine','right-engine'],'pressureSeal':'not certified'},source='TLS actual outboard triangles + project-authored exterior shell',license='MIT',revision=source['sourceRevision'],family='fleet-hull',anchors=[{'id':'aft-dock','position':[0,-9.88,0]},{'id':'pilot-eye','position':seat['seatEyeENH']}])
# Exterior far LOD is the actual shell plus original cockpit glazing/body
# not an invisible occupied region. Full interior loaded only while near.
def pad(lod):
    m=Mesh()
    # Recessed central berth, solid platform only aft and at sides.
    m.box([0,-19,-.22],[30,2,.44],[104,123,139,255],obstacle=False)
    m.box([0,-14.1,-.22],[3.16,7.8,.44],[104,123,139,255],obstacle=False)
    for s in [-1,1]:
        m.box([s*14.15,1,-.22],[1.7,38,.44],[104,123,139,255],obstacle=False)
        m.box([s*1.56,-14.1,.55],[.12,7.8,1.1],[65,82,97,255])
        m.box([s*13.35,1,.55],[.12,38,1.1],[65,82,97,255])
    for s in [-1,1]:
        m.box([s*14.8,0,.6],[.25,40,1.2],[65,82,97,255])
        m.box([s*14.1,-5,.035],[.18,9,.07],[208,157,67,255],obstacle=False)
    if lod==0:
        for s in [-1,1]:
            for n in [-10,-5,0,5,10]:m.box([s*14.5,n,.85],[.24,.24,.35],[207,175,86,255])
    return m
near=pad(0);dock=p.make('dock-deck',near,pad(1),{'kind':'independent planar dock','polygonsENH':[[[-15,-20,0],[15,-20,0],[15,-18,0],[-15,-18,0]],[[-1.58,-18,0],[1.58,-18,0],[1.58,-10.2,0],[-1.58,-10.2,0]]]+[[[s*13.3,-18,0],[s*15,-18,0],[s*15,20,0],[s*13.3,20,0]] for s in [-1,1]],'guards':near.boxes,'centralBerthOpenBelowHull':True},True,kind='repeated-static')
m=Mesh();m.box([0,0,-.2],[144,6,.4],[95,113,128,255],obstacle=False)
spine=p.make('hangar-approach-spine',m,m,{'kind':'planar support','polygon':[[-72,-3,0],[72,-3,0],[72,3,0],[-72,3,0]]},True)
p.place(spine,'dock-spine',[0,-22,0])
# R4: separate propulsion units are real external mesh components,
# source-datum attachments with independent damage/FX/hardpoint metadata.
# No weapon/fire logic, projectile, pressure seal or flight authority.
def engine_layout(key,c):
    x=c['section']+1.18
    # paired nacelles; heavy craft have a second higher nozzle per side.
    units=[(s*x,-5.25,1.12,.80 if key=='interceptor' else .94) for s in [-1,1]]
    if key in ['escort','transport-engineering']:
        units += [(s*x,-5.12,2.46,.56) for s in [-1,1]]
    return units
def engines(key,c,lod):
    m=Mesh();n=24 if lod==0 else 12 if lod==1 else 8
    for x,y,z,r in engine_layout(key,c):
        # Flared end ring and recessed throat are visible geometry, not
        # a bounding box or an always-on particle effect.
        rings=[(y+1.55,r*.68),(y+.4,r),(y-1.35,r*.92),(y-1.52,r*.73),(y-.98,r*.49)]
        for k in range(len(rings)-1):
            a,ra=rings[k];b,rb=rings[k+1]
            for j in range(n):
                t=j*math.tau/n;u=(j+1)*math.tau/n
                m.face([[x+ra*math.cos(t),a,z+ra*math.sin(t)],[x+ra*math.cos(u),a,z+ra*math.sin(u)],[x+rb*math.cos(u),b,z+rb*math.sin(u)],[x+rb*math.cos(t),b,z+rb*math.sin(t)]],(DARK if k==3 else c['accent'] if k==1 else [130,146,158,255]))
        for j in range(n):
            t=j*math.tau/n;u=(j+1)*math.tau/n;a=y-.98;rr=r*.49
            m.face([[x,a,z],[x+rr*math.cos(t),a,z+rr*math.sin(t)],[x+rr*math.cos(u),a,z+rr*math.sin(u)]],[90,173,199,255])
        if lod==0:
            for j in range(4):
                t=j*math.pi/2;xx=x+r*.95*math.cos(t);zz=z+r*.95*math.sin(t)
                m.box([xx,y-.45,zz],[.14,1.1,.14],[68,82,92,255],obstacle=False)
    return m
DARK=[49,64,76,255]
engine_ids={};engine_data={}
for key,c in CFG.items():
    rr=[engines(key,c,lod).export(p.pub/(key+'-r4-engines-lod'+str(lod)+'.glb')) for lod in range(3)]
    anchors=[];zones=[]
    for j,(x,y,z,r) in enumerate(engine_layout(key,c)):
        anchors.append({'id':'thruster-'+str(j),'position':[x,y-1.52,z],'directionENH':[0,-1,0],'radiusMetres':r*.73,'role':'exhaust FX anchor only'})
        zones.append({'id':'engine-'+str(j),'boundsLocalENH':[[x-r,y-1.52,z-r],[x+r,y+1.55,z+r]],'visualAsset':'separate engine bank, not independently destructible at present'})
    hardpoints=[{'id':'equipment-hardpoint-'+str(j),'position':[s*(c['section']+.75),-1.0,2.72],'directionENH':[0,1,0],'status':'empty fictional equipment attachment; no weapon mesh, payload or fire system'} for j,s in enumerate([-1,1])]
    engine_data[key]={'frame':'same hull/cockpit ENH metres','thrusters':anchors,'damageZones':zones,'equipmentHardpoints':hardpoints,'effectsPolicy':'off by default; no particle, weapon or damage runtime'}
    engine_ids[key]=p.register(key+'-r4-engines',rr,{'kind':'actual external nozzle-bank geometry reference','geometryUri':rr[0]['uri'],'support':False,'damageZones':zones,'role':'candidate exterior obstacle mesh'},source='D-authored external refit on retained TLS datum',license='Project-authored',family='fleet-propulsion',kind='repeated-static',anchors=[{'id':x['id'],'position':x['position']} for x in anchors])
openposes={};ships=[];routes=[]
for k,key in enumerate(CFG):
    e=(-54,-18,18,54)[k];origin=np.array([e,0,0]);p.place(dock,'dock-'+key,origin)
    p.place(hulls[key],key+'-exterior',origin)
    engine_name=key+'-r4-engine-bank';p.place(engine_ids[key],engine_name,origin)
    group=[]
    for j,r in enumerate(donor['instances']):
        name=key+'-cabin-'+str(j);pos=origin+r['positionENH'];state='candidate.fleet.'+key+'.hatch' if r['role']=='dynamic-entry-leaf' else None
        # Keep cabin whole as a room group for common future loader.
        p.place(ids[r['assetId']],name,pos,r['yawRadians'],state=state,cell=(k,0,1))
        group.append(name)
        if state:
            q=donor['openLeafPose'];openposes[name]={'position':(origin+q['positionENH']).tolist(),'rotation':yawq(q['yawRadians']),'scale':[1,1,1]}
    route=[[e,-22,0]]+[(origin+[x,y,0]).tolist() for x,y in donor['report']['routeEN']]
    routes.append({'id':key,'pointsENH':route,'return':'reverse same actual hatch and apron'})
    ships.append({'id':key,'originENH':origin.tolist(),'hull':hulls[key],'interiorInstances':group,'externalModules':[engine_name],'propulsionAndEquipment':engine_data[key],'interiorRoom':'ship-cabin','pilotEyeENH':(origin+seat['seatEyeENH']).tolist(),'boardingAnchorENH':(origin+seat['boardAnchorENH']).tolist(),'screenAnchors':seat['screenAnchors'],'dockAnchorENH':[e,-22,0],'role':'candidate; no gameplay authority','outerSourceTriangles':[sum(len(f) for _,v,f in x) for x in ext]})
# Exterior fleet silhouettes in genuinely separate space positions. Reuse
# far hull LOD and companion cockpit body/glass only; no duplicate interiors.
# Distant cockpit exterior-only proxy, shares actual glazing profile.
m=Mesh()
# actual forward glazing mesh retained unchanged as separate asset.
# opaque nose lower shell excludes glazing envelope.
m.box([0,4.65,.28],[3.4,2.65,.56],[115,134,147,255],obstacle=False)
m.box([0,6.75,.45],[2.4,1.4,.82],[108,128,138,255],obstacle=False)
for s in [-1,1]:
    m.beam([s*1.92,3.4,.3],[s*1.15,7.55,.7],.24,.42,[120,142,152,255])
    m.beam([s*1.88,5.25,2.44],[s*.85,7.55,1.15],.14,.14,[120,142,152,255])
nose=p.make('fleet-distant-nose',m,m,{'kind':'visual-only distant cockpit proxy'},False)
for k,key in enumerate(CFG):
    for i in range(3):
        x=[-180-55*i,420+110*k,32+20*i]
        p.place(hulls[key],f'formation-{key}-{i}',x,math.pi/2)
        p.place(engine_ids[key],f'formation-{key}-{i}-r4-engines',x,math.pi/2)
        p.place(nose,f'formation-{key}-{i}-nose',x,math.pi/2)
        p.place(ids['cockpit-glazing'],f'formation-{key}-{i}-glazing',x,math.pi/2)
# Large station exterior candidate with structural ring, hub and radial
# arms. Not the canonical traversable Weiyang or a new access point.
def station(lod):
    m=Mesh();sides=64 if lod==0 else 24;hullcol=[104,126,142,255];rim=[61,80,95,255]
    for i in range(sides):
        a=i*2*math.pi/sides;b=(i+1)*2*math.pi/sides
        def r(t,r,h):return [r*math.cos(t),r*math.sin(t),h]
        for rad in [62,76]:m.face([r(a,rad,-5),r(b,rad,-5),r(b,rad,5),r(a,rad,5)],hullcol)
        for h in [-5,5]:m.face([r(a,62,h),r(a,76,h),r(b,76,h),r(b,62,h)],rim)
    for k in range(8):
        a=k*math.pi/4;v=np.array([math.cos(a),math.sin(a),0])
        m.beam(v*15,v*69,5,5,hullcol)
        if lod==0:m.box((v*69+[0,0,6]).tolist(),[5,5,2],rim,obstacle=False)
    m.box([0,0,0],[32,32,20],hullcol,obstacle=False)
    for s in [-1,1]:m.box([s*26,0,0],[17,8,3],rim,obstacle=False)
    return m
m=station(0);st=p.make('station-exterior',m,station(1),{'kind':'visual-only station exterior candidate','noPlayableSurface':True},False)
p.place(st,'station-exterior',[0,210,0])
# Reuse real TLS rocks/LOD; actual static spatial layout, no random spawn
# on the marked flight corridors. No battle gameplay or weapon data.
rocks=[a for a in p.assets if a.startswith('uw.alien.shared-r2.rock')]
rng=np.random.default_rng(202704);rock_positions=[]
for k in range(80):
    e=float(rng.uniform(-720,720));n=float(rng.uniform(580,1550));h=float(rng.uniform(-160,160))
    if abs(e)<65 and abs(h)<65:continue
    s=float(rng.uniform(8,38));p.place(rocks[k%len(rocks)],'asteroid-'+str(k),[e,n,h],float(rng.uniform(0,6.28)),[s,s,s]);rock_positions.append([e,n,h,s])
p.finish({'ships':ships,'routes':routes,'openLeafPoses':openposes,'sourceHullDatum':'original exterior not used as central shell; source outboard geometry transformed around shared interior ENH','fleetFormationCount':12,'asteroidCount':len(rock_positions),'battleCandidateBoundsENH':[[-750,350,-200],[750,1600,200]],'escortRouteCandidateENH':[[0,290,0],[0,550,0],[0,900,0],[0,1450,0]],'safeReturnCandidateENH':[0,290,0],'stationExterior':'visual-only, no alternate canonical ship','runtime':'none; authority, flights, damage, AI, spawn/return permissions unbound','r4ExternalModules':'same ship datum, one actual engine bank per ship; formation reuses far LOD; equipment and FX anchors unbound','lodPolicy':'hull 3 authored levels; distant fleet uses lightweight nose and original glazing, never full interior; docked ships room group requires common loader'})
im=Image.new('RGB',(1000,560),(23,34,48));d=ImageDraw.Draw(im)
# Read back the actual hull triangle surfaces and use an orthographic
# depth-sorted top view; no invented silhouettes.
for k,key in enumerate(CFG):
    x=130+k*240;factor=5.1
    def pix(v):return (round(x+factor*v[0]),round(235-factor*v[1]))
    d.rectangle((x-76,133,x+76,337),outline=(131,155,173),width=2)
    m=trimesh.load(p.pub/(key+'-hull-lod0.glb'),force='scene',process=False).to_mesh()
    v=enh(m.vertices);f=m.faces
    c=m.visual.face_colors
    for j in np.argsort(v[f][:,:,2].mean(axis=1)):
        tri=v[f[j]];d.polygon([pix(q) for q in tri],fill=tuple(c[j][:3]))
    g=trimesh.load(PUBLIC/'models/world-v4/space/tls-v1/cockpit-glazing.glb',force='scene',process=False,skip_materials=True).to_mesh()
    for t in enh(g.vertices)[g.faces]:d.polygon([pix(q) for q in t],fill=(74,151,181))
    d.line((pix([0,-22]),pix([0,-9.88])),fill=(228,180,90),width=4)
    d.text((x-68,100),key,fill='white')
d.text((25,475),'Actual hull geometry, top projection; four shared-datum docking routes',fill='white')
im.save(p.src/'plan-preview.png')
