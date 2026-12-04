"""DR2-2: preserve the complete licensed Tremor source and build a three-deck auxiliary wing.
Only offline candidate manifests; no canonical registration or old geometry edits."""
from sky_space_r2_common import *
from PIL import Image,ImageDraw
S=BASE/'space/usstremor-v1';Q=S/'spatial-v1'
src=load(S/'index.json');sp=load(Q/'index.json');dyn=load(Q/'dynamic-geometry.json')
lift=load(Q/'cargo-lift-probes.json');upper=load(Q/'upper-route-r2.json')
p=Pack('space','weiyang-tremor-r2','candidate-weiyang-tremor')
ref=lambda q:q.relative_to(ROOT).as_posix()
for r in src['staticChunks']:
    s=next(c for c in sp['staticCells'] if c['id']==r['id'])
    a=p.register(r['id'],[import_record(r)],{'kind':'source-bsp-cell','brushAuthority':ref(S/'collision.json'),'supportIndex':ref(Q/'support-cells.json'),'supportCells':s['supportCells'],'leafIndex':ref(Q/'bsp-leaf-lookup.json'),'sourceBspSha256':src['bspSha256'],'machineDeckCorrection':ref(Q/'machine-deck-support.json')},True,source='USS Tremor BSP '+r['id'],license='CC-BY-4.0',revision=src['sourceRevision'],family='tremor-lightmapped')
    p.place(a,r['id'],r['originENH'],cell=tuple(r['cell']))
invisible=[]
for r in src['dynamicModels']:
    if r['asset'] is None:
        invisible.append(r);continue
    a=p.register('model-'+str(r['model']),[import_record(r['asset'])],{'kind':'source-moving-bsp-model','model':r['model'],'brushAuthority':ref(S/'collision.json'),'dynamicGeometry':ref(Q/'dynamic-geometry.json'),'sourceMove':r['sourceMove'],'runtime':'unbound'},True,kind='dynamic-interactive',source='USS Tremor BSP model '+str(r['model']),license='CC-BY-4.0',revision=src['sourceRevision'],family='tremor-lightmapped')
    p.place(a,'model-'+str(r['model']),r['placementENH'],state='candidate.tremor.model'+str(r['model']))
def actual(r):
    f=PUBLIC/r['uri'].lstrip('/');assert sha(f)==r['sha256']
    m=trimesh.load(f,force='scene',process=False).to_mesh();v=enh(m.vertices)
    return {'uri':r['uri'],'sha256':r['sha256'],'bytes':f.stat().st_size,'triangles':len(m.faces),'bounds':{'min':v.min(0).tolist(),'max':v.max(0).tolist()}}
selected=[]
for r in upper['adapters']:
    if r['id'] in ['hangar-ramp-lip','hangar-descent']:continue
    moving='sill' in r['id']
    a=p.register(r['id'],[actual(r)],{'kind':'exact-adapter','verticesENH':r['supportVerticesENH'],'triangles':r['supportTriangles'],'state':r['state']},True,kind='dynamic-interactive' if moving else 'fixed-static')
    p.place(a,r['id'],[0,0,0],state='candidate.tremor.'+r['id'] if moving else None);selected.append(r['id'])
for r in lift['plates']:
    a=p.register(r['id'],[actual(r)],{'kind':'hinged-cargo-dock','supportVerticesENH':r['supportVerticesENH'],'triangles':r['supportTriangles'],'hingeAxisEN':r['hingeAxisEN'],'liftEvidence':ref(Q/'cargo-lift-probes.json'),'runtime':'stow before motion; unbound'},True,kind='dynamic-interactive')
    p.place(a,r['id'],r['hingeENH'],state='candidate.tremor.'+r['id'])
p.finish({'sourceRevision':src['sourceRevision'],'sourceBspSha256':src['bspSha256'],'wholeSourceCells':len(src['staticChunks']),'sourceModelCount':len(src['dynamicModels']),'invisibleBrushModels':invisible,'sourcePvs':ref(Q/'index.json'),'sourcePvsBitset':sp['pvsBitset'],'sourceLightmapPolicy':src['lightmapPolicy'],'oldCanonicalCore':'preserved, not mounted by this pack','proposedRigidOffsetENH':[65,200,0],'placementStatus':'not accepted; lower levels outside old wire height, old ring connection not surveyed','selectedAdapters':selected,'rejectedAdapters':['hangar-ramp-lip','hangar-descent'],'routeEvidence':ref(Q/'upper-route-r2.json'),'cargoLiftEvidence':ref(Q/'cargo-lift-probes.json'),'machineDeckEvidence':ref(Q/'machine-deck-routes.json')})
# Separate three-deck wing with actual source facility assemblies. Reuse the exact same asset IDs as planets.
p=Pack('space','weiyang-service-r2','candidate-weiyang-service')
p.reuse(load(BASE/'alien/shared-r2/assets.json'))
assembly=load(BASE/'space/tls-v1/interiors-v1/assembly.json')
donors={x['id']:x for x in assembly['packs']}
metal=[69,85,100,255];floor=[116,135,146,255];edge=[162,180,185,255];trim=[190,140,61,255]
def corridor(west_port=False):
    m=Mesh();m.box([0,0,-.15],[48,8,.3],floor);m.box([0,0,3.45],[48,8,.3],metal)
    if west_port:
        for s in [-1,1]:m.box([-24.15,s*2.95,1.65],[.3,2.1,3.3],metal)
        m.box([-24.15,0,2.95],[.3,3.8,.7],metal)
    else:m.box([-24.15,0,1.65],[.3,8,3.3],metal)
    for n in [-4.15,4.15]:
        for a,b in [(-24,-11.6),(-8.4,8.4),(11.6,24)]:
            m.box([(a+b)/2,n,1.65],[b-a,.3,3.3],metal)
        for e in [-10,10]:
            m.box([e,n,2.95],[3.2,.3,.7],metal)
            for dx in [-1.65,1.65]:m.box([e+dx,n,1.2],[.1,.42,2.4],trim)
    for e in range(-22,24,4):
        m.box([e,0,3.22],[.12,6,.08],edge,obstacle=False)
    return m
m=corridor();co=p.make('deck-spine',m,m,{'kind':'explicit-structure','boxes':m.boxes,'floorPolygonENH':[[-24,-4,0],[24,-4,0],[24,4,0],[-24,4,0]]},True)
m=corridor(True);cw=p.make('deck-spine-west-port-r4',m,m,{'kind':'explicit-structure','boxes':m.boxes,'floorPolygonENH':[[-24,-4,0],[24,-4,0],[24,4,0],[-24,4,0]],'portal':{'localENH':[-24,0,0],'clearWidth':3.8,'clearHeight':2.6,'required':'independent two-leaf door, vestibule and sealed adapter'}},True)
# Original upper spine is unchanged. Lower and middle share the real open-frame revision.
m=Mesh();m.box([0,0,1.29],[.2,1.88,2.5],metal)
for s in [-1,1]:m.box([-.13,s*.68,1.25],[.065,.12,.62],trim)
wl=p.make('west-pressure-leaf-r4',m,None,{'kind':'solid sliding leaf','boxes':m.boxes,'closedByDefault':True,'supports':False},False,kind='dynamic-interactive')
# Two switchback stairs each 6m rise. 17 treads per flight, real landing; 0.17647m rises.
m=Mesh();steps=[];rise=3/17;tread=.33;x0=3.0
for k in range(17):
    x=x0+(k+.5)*tread;h=(k+1)*rise
    m.box([x,-2,h-.09],[tread,1.8,.18],floor,obstacle=False);steps.append([x,-2,h])
m.box([x0+17*tread+1.0,0,2.91],[2.0,6.2,.18],floor,obstacle=False)
for k in range(17):
    x=x0+(16.5-k)*tread;h=3+(k+1)*rise
    m.box([x,2,h-.09],[tread,1.8,.18],floor,obstacle=False);steps.append([x,2,h])
for n in [-2.95,-1.05,1.05,2.95]:
    h0=0 if n<0 else 6;h1=3
    m.beam([x0,n,h0+.95],[x0+17*tread,n,h1+.95],.08,.08,edge)
    for k in [0,4,8,12,16]:
        x=x0+(k+.5)*tread;h=(k+1)*rise if n<0 else 6-k*rise
        m.box([x,n,h+.45],[.07,.07,.9],edge)
m.box([x0+17*tread+2.05,0,3.5],[.1,6.2,1],edge)
st=p.make('switchback-6m',m,m,{'kind':'stair-mesh','treadCentersENH':steps,'riseMetres':rise,'treadMetres':tread,'widthMetres':1.8,'guardBoxes':m.boxes,'landingBoundsENH':[x0+17*tread, x0+17*tread+2,-3.1,3.1,3]},True)
m=Mesh();m.box([1.5,0,-.15],[3,7,.3],floor)
for n in [-3.55,3.55]:m.box([1.5,n,.5],[3,.1,1],edge)
la=p.make('stair-entry-landing',m,m,{'kind':'explicit-structure','boxes':m.boxes},True)
layouts=[
(-6,[('cargo-sorting','industrial'),('repair-tools','industrial'),('engine-reserve','industrial'),('expedition-outfit','habitat')]),
(0,[('bunk-reserve','habitat'),('galley-supply','habitat'),('medical-reserve','research'),('hydro-samples','research')]),
(6,[('nav-backup','research'),('charts-archive','research'),('comms-backup','industrial'),('observation-lab','research')])]
rooms=[];routes=[];openposes={};stairProbes=[]
for h,deck in layouts:
    p.place(cw if h in [-6,0] else co,'spine-'+str(h),[0,0,h],cell=(0,0,int(h)))
    if h in [-6,0]:
        for s in [-1,1]:
            name=f'west-leaf-{h}-{s}';pos=[-24.46,s*.945,h];op=[-24.46,s*2.95,h]
            p.place(wl,name,pos,state='candidate.service.'+name,cell=(0,0,int(h)))
            # The default manifest remains closed. Open pose for offline test only.
            openposes[name]={'position':op,'rotation':[0,0,0,1],'scale':[1,1,1]}
    p.place(la,'landing-'+str(h),[24,0,h],cell=(1,0,int(h)))
    for k,(name,kind) in enumerate(deck):
        x=-10 if k%2==0 else 10;n=7.35 if k<2 else -7.35;yaw=0 if k<2 else math.pi;origin=np.array([x,n,h])
        donor=donors[kind];ids=[]
        for j,r in enumerate(donor['instances']):
            pos=rot(r['positionENH'],yaw)+origin;id=name+'-'+str(j);ids.append(id)
            p.place('uw.alien.shared-r2.'+r['assetId'],id,pos,yaw+r['yawRadians'],state='candidate.service.'+name+'.door' if r['role']=='dynamic-entry-leaf' else None,cell=(0,1 if n>0 else -1,int(h)))
            if r['role']=='dynamic-entry-leaf':
                o=donor['openLeafPose'];openposes[id]={'position':(rot(o['positionENH'],yaw)+origin).tolist(),'rotation':yawq(yaw+o['yawRadians']),'scale':[1,1,1]}
        route=[[-22,0,h],[x,0,h]]+[(rot([e,n0,0],yaw)+origin).tolist() for e,n0 in donor['report']['routeEN']]
        routes.append({'id':name,'pointsENH':route,'status':'sample offline at fully open leaf pose'})
        rooms.append({'id':name,'deckH':h,'sourcePack':kind,'originENH':origin.tolist(),'yawRadians':yaw,'instances':ids,'entryENH':route[2],'insideENH':route[-1]})
for h in [-6,0]:
    p.place(st,'stairs-'+str(h),[24,0,h],cell=(1,0,int(h)))
    stairProbes.extend([(np.array(a)+[24,0,h]).tolist() for a in steps])
p.finish({'decks':[-6,0,6],'rooms':rooms,'routes':routes,'openLeafPoses':openposes,'stairTreadProbesENH':stairProbes,'proposedRigidOffsetENH':[100,360,0],'oldFiveCabins':['docking','bridge','broadcast','captain','reactor'],'oldLifeSpaces':'13 preserved in canonical map, not duplicated in manifests','candidateRoomTotal':17,'westInterfaceR4':{'decks':[-6,0],'default':'closed','requires':'weiyang-expedition-r3 R4 sealed interface extension; do not open without approved mounted geometry'},'placementStatus':'auxiliary wing complete at open pose; R4 west frames fitted; canonical and original source endpoints remain sealed','return':'same physical door and corridor; stair geometry only; runtime interaction unbound'})
im=Image.new('RGB',(1000,700),(20,29,40));d=ImageDraw.Draw(im)
for k,h in enumerate([-6,0,6]):
    yy=30+k*225
    d.text((20,yy),f'Deck {h:+}m',fill='white')
    d.rectangle((90,yy+82,760,yy+125),fill=(100,122,142))
    for r in [r for r in rooms if r['deckH']==h]:
        x=90+(r['originENH'][0]+24)*14;y=yy+(15 if r['originENH'][1]>0 else 150)
        d.rectangle((x-39,y,x+39,y+55),fill=(57,88,105),outline=(150,180,190));d.text((x-50,y+20),r['id'],fill='white')
    d.rectangle((760,yy+72,920,yy+135),outline=(216,164,87),width=3)
    d.text((778,yy+90),'Switchback',fill='white')
im.save(p.src/'plan-preview.png')
