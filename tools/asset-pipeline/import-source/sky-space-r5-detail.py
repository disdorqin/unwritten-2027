"""R5 authored detailed physical meshes, shared motifs and exterior FX.
Retain all 22 R3 selected package names. No alternate worlds, no physics
for cloud sheets/under-island roots; actual obstacles for street furniture."""
from sky_space_r2_common import *
import struct
def restore(group,name):
    folder=BASE/group/name;d=load(folder/'index.json');p=Pack(group,name,d['domainId'])
    for f in d['chunks']:
        c=load(folder/f);p.reuse(c['assets'])
        kept=[i for i in c['instances'] if not i['instanceId'].startswith('r5-')]
        if kept:p.cells[c['chunkId']]=kept;p.placed.extend(kept)
    p.stats={k:v for k,v in load(folder/'asset-stats.json').items() if '.r5-' not in k}
    return p,d
stone=[159,151,133,255];wood=[107,82,57,255];metal=[77,95,106,255];gold=[195,155,76,255];dark=[50,65,74,255];glass=[225,199,132,255]
def cylinder(m,c,r,h,axis='H',n=12,col=metal):
    # actual faceted cylinder, not a sprite; source local ENH metres.
    m0=trimesh.creation.cylinder(radius=r,height=h,sections=n)
    direction={'H':[0,1,0],'E':[1,0,0],'N':[0,0,-1]}[axis]
    m0.apply_transform(trimesh.geometry.align_vectors([0,0,1],direction))
    m0.apply_translation(pc(c));m.mesh(m0,col)
def sky():
    p,d=restore('sky','civic-r3');H=750.
    def lantern(lod):
        m=Mesh()
        m.box([0,0,.13],[.74,.74,.26],stone)
        m.box([0,0,.32],[.49,.49,.12],stone)
        m.box([0,0,1.29],[.17,.17,1.92],wood)
        m.box([0,0,2.29],[.42,.42,.16],stone)
        m.box([0,0,2.58],[.28,.28,.44],glass)
        for e in [-.20,.20]:
            for n in [-.20,.20]:m.box([e,n,2.58],[.055,.055,.44],metal)
        for e in [-.26,.26]:
            for n in [-.26,.26]:
                m.face([[e,n,2.82],[-e,n,2.82],[0,0,3.08]],metal)
        m.box([0,0,2.83],[.54,.54,.09],wood)
        if lod==0:
            for e in [-.08,.08]:
                m.beam([e,0,.45],[e,0,2.15],.045,.06,gold)
        return m
    a=lantern(0);aid=p.make('r5-street-lantern',a,lantern(1),{'kind':'actual decorative street light and base obstacles','boxes':a.boxes,'floorOwner':'original terrain','lightAnchorLocalENH':[0,0,2.58],'lighting':'shared prototype, no added dynamic light runtime'},False,kind='repeated-static')
    for k,(e,n) in enumerate([(-450,-176),(-390,-176),(-330,-176),(-270,-176),(-210,-176),(-150,-176),(-417,-27),(-378,-27),(-336,-27),(-124,-25),(-116,-25),(-629,-45),(-629,-13),(96,107),(227.5,87)]):
        p.place(aid,'r5-lantern-'+str(k),[e,n,H])
    # Actual decorative roof rib layer, matching the existing hangar slopes.
    def roof(lod):
        m=Mesh()
        for e in np.arange(-12.8,13,1.6 if lod==0 else 4.0):
            for s in [-1,1]:m.beam([float(e),0,8.28],[float(e),s*12.4,6.08],.12,.09,[88,112,117,255])
        m.beam([-13.4,0,8.30],[13.4,0,8.30],.27,.22,gold)
        for e in [-13.45,13.45]:
            for s in [-1,1]:m.beam([e,0,8.24],[e,s*12.5,6.04],.20,.21,wood)
        return m
    m=roof(0);a=p.make('r5-hangar-roof-ribs',m,roof(1),{'kind':'exterior roof overlay; original roof owns obstacles and floor','support':False},False)
    p.place(a,'r5-hangar-roof-ribs',[-657,9,H])
    def clock(lod):
        m=Mesh();n=32 if lod==0 else 12
        cylinder(m,[0,-6.20,8.25],.94,.19,'N',n,wood)
        cylinder(m,[0,-6.32,8.25],.78,.07,'N',n,[220,211,171,255])
        for j in range(12 if lod==0 else 4):
            t=j*math.tau/(12 if lod==0 else 4)
            a=[.59*math.sin(t),-6.37,8.25+.59*math.cos(t)]
            b=[.70*math.sin(t),-6.37,8.25+.70*math.cos(t)]
            m.beam(a,b,.055,.04,dark)
        m.beam([0,-6.39,8.25],[.25,-6.39,8.65],.055,.045,dark)
        m.beam([0,-6.40,8.25],[-.43,-6.40,8.48],.045,.04,dark)
        return m
    m=clock(0);a=p.make('r5-clock-face',m,clock(1),{'kind':'mounted visual clock face outside tower walking volume','support':False},False)
    p.place(a,'r5-clock-face',[30,145,H])
    # Exposed sediment fins and roots hang below the new main rim; they
    # intentionally do not modify any floor/support or the old core.
    def roots(lod):
        m=Mesh();n=8 if lod==0 else 5
        for j in range(5 if lod==0 else 3):
            e=(j-2)*2.3;length=14+(j%3)*5.5
            rings=[(0,1.8),(-4,1.25),(-length*.73,.65),(-length,.08)]
            for k in range(3):
                z,r=rings[k];h,rr=rings[k+1]
                for t in range(n):
                    a=t*math.tau/n;b=(t+1)*math.tau/n
                    def pt(z,r,t):return [e+.08*z+r*math.cos(t),.12*z+r*.7*math.sin(t),z]
                    c=[[91,111,105,255],[108,123,113,255],[135,129,107,255]][(t+k)%3]
                    m.face([pt(z,r,a),pt(z,r,b),pt(h,rr,b),pt(h,rr,a)],c)
            m.beam([e,0,-1],[e-2,-1,-length*.65],.43,.42,[111,87,60,255])
        return m
    a=p.make('r5-rock-root-bundle',roots(0),roots(1),{'kind':'visual underside rock/roots only','support':False,'collision':False},False,kind='repeated-static')
    for k,(e,n,yaw) in enumerate([(-527,92,math.pi/2),(-527,-126,math.pi/2),(-330,247,0),(-220,247,0),(-400,-247,math.pi),(-115,-247,math.pi),(117,-132,-math.pi/2),(117,164,-math.pi/2)]):
        p.place(a,'r5-rim-roots-'+str(k),[e,n,H-3.5],yaw)
    # Transparent, layered static vapor sheet. Patch glTF alpha mode in
    # the material pass; no water support, no additional render camera.
    def vapor(lod):
        m=Mesh()
        for k in range(5 if lod==0 else 2):
            x=(k-2)*1.1
            q=[(0,2.4,.0),(-5,2.0,-.8),(-13,1.45,-2.2),(-24,.6,-4.1),(-35,.02,-6)]
            for j,((h,w,n),(hh,ww,nn)) in enumerate(zip(q,q[1:])):
                alpha=[74,105,75,18][j]
                m.face([[x-w/2,n,h],[x+w/2,n,h],[x+ww/2,nn,hh],[x-ww/2,nn,hh]],[175,218,230,alpha])
        return m
    a=p.make('r5-cloudfall',vapor(0),vapor(1),{'kind':'visual-only transparent cloud sheet; no collision or support','support':False,'collision':False,'render':'alpha blend, no per-window camera'},False,kind='repeated-static')
    for k,(e,n,yaw) in enumerate([(-527,92,-math.pi/2),(-330,247,math.pi),(-400,-247,0),(117,164,math.pi/2)]):p.place(a,'r5-cloudfall-'+str(k),[e,n,H-1],yaw)
    d['r5Detail']={'streetLights':15,'roofRibAssemblies':1,'actualClockFaces':1,'rockRootBundles':8,'cloudfallSheets':4,'originalCoreUnchanged':True}
    p.finish(d)
def motif(kind,lod):
    m=Mesh()
    if kind=='red':
        # Ore grading bins, angled support bracing, distinct slatted
        # mechanical housing, local repeated model off the route.
        m.box([0,0,.34],[1.8,1.5,.68],[115,124,124,255])
        for s in [-1,1]:
            m.box([s*.86,0,1.15],[.15,1.65,1.7],metal)
            m.beam([s*.84,-.68,.6],[s*.84,.68,1.75],.09,.12,gold)
        m.box([0,0,1.52],[1.45,1.35,.42],[191,107,46,255])
        for j in range(5 if lod==0 else 2):m.box([-.60+j*.30,0,1.76],[.12,1.2,.06],dark)
        cylinder(m,[0,-.9,1.0],.30,.32,'N',12 if lod==0 else 6,metal)
    elif kind=='garden':
        # Wetland/greenhouse specimen beds with root leaves and petal
        # clusters as real low-poly surfaces, not recolored industrial crates.
        m.box([0,0,.24],[1.9,1.8,.48],[112,97,72,255])
        m.box([0,0,.48],[1.75,1.65,.10],[84,100,65,255])
        for j in range(9 if lod==0 else 4):
            e=(j%3-1)*.52;n=(j//3-1)*.48;h=.72+(j%3)*.16
            m.beam([e,n,.5],[e,n,h],.05,.05,[60,105,63,255])
            for k in range(5 if lod==0 else 3):
                t=k*math.tau/(5 if lod==0 else 3);a=np.array([math.cos(t),math.sin(t)])
                m.face([[e,n,h],[e+a[0]*.32,n+a[1]*.32,h+.17],[e+a[0]*.52,n+a[1]*.52,h-.10],[e,n,h-.06]],[66+6*(j%3),137,91,255])
            m.box([e,n,h+.06],[.13,.13,.10],[179,193,111,255],obstacle=False)
    else:
        # Scientific ruins: broken sensor bench, exposed mechanical
        # mount and actual antenna feed. Not a red ore component.
        m.box([0,0,.26],[1.75,1.6,.52],[118,128,144,255])
        m.box([-.55,0,1.03],[.40,.50,1.54],metal)
        m.beam([-.55,0,1.55],[.52,.15,2.2],.20,.22,dark)
        m.box([.52,.15,2.18],[.7,.66,.36],[156,167,180,255])
        for j in range(4 if lod==0 else 2):m.box([-.38+j*.24,-.62,.82],[.10,.15,.68],gold)
        m.box([.30,.48,.68],[.9,.25,.32],dark)
    return m
def worlds():
    coords={
      'x01':('red',[(379,232,22),(385,240,22)]),
      'x02':('red',[(208,177,31),(208,183,31)]),
      'x03':('garden',[(198,137,21),(218,143,21),(238,137,21)]),
      'x04':('garden',[(294,167,28),(306,173,28),(318,167,28)]),
      'x05':('silent',[(147,304,26),(153,320,26)]),
      'x06':('silent',[(367,397,25),(373,405,25)])}
    shared={}
    for id,(kind,places) in coords.items():
        folder=next(f for f in (BASE/'alien').glob(id+'-*') if (f/'height-grid.npy').exists())
        p,d=restore('alien',folder.name)
        if kind not in shared:
            m=motif(kind,0);a=p.make('r5-'+kind+'-site-detail',m,motif(kind,1),{'kind':'actual site furnishing obstacle mesh','boxes':m.boxes,'floorOwner':'original terrain'},False,kind='repeated-static',family='alien-'+kind)
            shared[kind]=p.assets[a]
        else:
            a=shared[kind]['assetId'];p.reuse([shared[kind]])
        for k,q in enumerate(places):p.place(a,'r5-'+kind+'-site-'+str(k),q)
        d['r5Theme']={'motif':kind,'sharedAssetId':a,'instanceCount':len(places),'oldTerrainHash':d['heightGrid']['sha256'],'role':'actual place-specific near detail; no new landing or activity permission'}
        p.finish(d)
if __name__=='__main__':
    sky();worlds()
