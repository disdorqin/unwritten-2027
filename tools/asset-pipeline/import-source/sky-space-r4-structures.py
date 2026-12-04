"""R4 additive physical structures inside selected R3 packs.
No new world IDs, runtime or terrain rebuild. Every original chunk is retained.
Deterministic, rerunnable: remove only this script's previous r4-* instances/assets.
"""
from sky_space_r2_common import *
from PIL import Image,ImageDraw
import sys
METAL=[87,104,114,255];TRIM=[186,153,80,255];DARK=[47,62,73,255]
def restore(group,name):
    folder=BASE/group/name;d=load(folder/'index.json');p=Pack(group,name,d['domainId'])
    for f in d['chunks']:
        c=load(folder/f);p.reuse(c['assets'])
        kept=[i for i in c['instances'] if not i['instanceId'].startswith('r4-')]
        if kept:p.cells[c['chunkId']]=kept;p.placed.extend(kept)
    p.stats={k:v for k,v in load(folder/'asset-stats.json').items() if '.r4-' not in k}
    return p,d
def finish(p,d):
    d['routes']=[r for r in d.get('routes',[]) if not r['id'].startswith('r4-')]+d.pop('_newRoutes',[])
    if 'pois' in d:d['pois']=[r for r in d['pois'] if not r['id'].startswith('r4-')]+d.pop('_newPois',[])
    p.finish(d)
def asset(p,key,near,far,side,support=False):
    return p.make('r4-'+key,near,far,side,support)
def stripe(m,a,b,w,c,h=.012):
    a,b=np.array(a,float),np.array(b,float);d=b-a
    u=np.array([-d[1],d[0]])/np.linalg.norm(d[:2])*w/2
    m.face([[*(a[:2]+u),a[2]+h],[*(a[:2]-u),a[2]+h],[*(b[:2]-u),b[2]+h],[*(b[:2]+u),b[2]+h]],c)
def sky():
    p,d=restore('sky','civic-r3');H=750.
    def markings(lod):
        m=Mesh();white=[232,226,190,255];gold=[226,175,67,255]
        for e in [-5.7,5.7]:stripe(m,[e,-41,0],[e,41,0],.22,white)
        for n in range(-36,37,8):stripe(m,[0,n-2,0],[0,n+2,0],.32,white)
        for n in [-39,39]:
            for e in [-4.4,-3.2,-2,-.8,.8,2,3.2,4.4]:
                stripe(m,[e,n-1.3,0],[e,n+1.3,0],.55,white)
        # Low, inset edge luminaires outside the 12m declared runway.
        for e in [-7.1,7.1]:
            for n in range(-38,39,8 if lod==0 else 16):
                m.box([e,n,.13],[.5,.5,.26],DARK)
                m.box([e,n,.275],[.31,.31,.10],[122,207,206,255])
        return m
    a=markings(0);i=asset(p,'runway-furniture',a,markings(1),{'kind':'marking overlay and actual edge light obstacle boxes','terrainOwnsSupport':True,'boxes':a.boxes,'clearRectLocalEN':[-6,-41,6,41],'lightColorRGB':[.48,.81,.8]})
    p.place(i,'r4-runway-furniture',[-690,-50,H])
    # Centre line follows the existing paved / flat port surface, outside the hangar wall.
    path=[[-690,-9,H],[-690,-7,H],[-639,-7,H],[-639,9,H],[-657,9,H]]
    m=Mesh()
    for a,b in zip(path,path[1:]):
        aa=np.array(a)-[-690,-9,H];bb=np.array(b)-[-690,-9,H]
        stripe(m,aa,bb,.22,[220,170,78,255])
    i=asset(p,'taxi-guide',m,m,{'kind':'visual overlay only; no added support','terrainOwnsSupport':True})
    p.place(i,'r4-taxi-guide',[-690,-9,H])
    # Non-traversable functional benches on the protected west apron, not in the taxi lane.
    def service(lod):
        m=Mesh()
        for e in [-2.5,2.5]:
            for n in [-2.4,2.4]:m.box([e,n,1.85],[.32,.32,3.7],METAL)
        m.box([0,0,3.75],[6.2,5.8,.22],[84,119,123,255])
        m.box([0,1.55,.95],[4.5,.7,1.9],DARK)
        for e in [-1.6,0,1.6]:
            m.box([e,1.13,1.05],[1.1,.18,.65],TRIM)
        if lod==0:
            for e in [-2.4,2.4]:
                m.beam([e,-2.4,2.9],[e,2.4,3.6],.12,.12,METAL)
                m.box([e,0,.65],[.50,.6,1.3],METAL)
        return m
    m=service(0);i=asset(p,'apron-service',m,service(1),{'kind':'solid covered service equipment','terrainOwnsSupport':True,'boxes':m.boxes})
    p.place(i,'r4-apron-service',[-705,15,H])
    d['_newRoutes']=[{'id':'r4-starport-taxi','pointsENH':path,'return':'reverse same actual path; foot geometry only, not aircraft certification'}]
    d['r4Runway']={'clearRectEN':[-696,-91,-684,-9],'lengthMetres':82,'widthMetres':12,'taxiRoute':'r4-starport-taxi','markingGeometry':True,'flightAuthorization':False}
    finish(p,d)
def planet(id):
    folder=next(f for f in (BASE/'alien').glob(id+'-*') if (f/'height-grid.npy').is_file())
    p,d=restore('alien',folder.name);grid=np.load(folder/'height-grid.npy',allow_pickle=False)
    assert sha(folder/'height-grid.npy')==d['heightGrid']['sha256']
    def terrain(e,n):
        e,n=float(e)/2,float(n)/2;i,j=int(e),int(n);i=min(i,255);j=min(j,255)
        u,v=e-i,n-j;z=grid[i:i+2,j:j+2]
        # exact source diagonal (00,10,11), (00,11,01)
        return float(z[0,0]+u*(z[1,0]-z[0,0])+v*(z[1,1]-z[1,0]) if u>=v else z[0,0]+v*(z[0,1]-z[0,0])+u*(z[1,1]-z[0,1]))
    # Build continuous, guarded strips. Segment meshes share exact mitered
    # boundary vertices, and authored support is the actual deck triangulation.
    def walkway(key,points,width=3.6,guard=True):
        q=np.array(points,float);s=[]
        for k in range(len(q)):
            dirs=[]
            for a,b in [(k-1,k),(k,k+1)]:
                if a>=0 and b<len(q):
                    v=q[b,:2]-q[a,:2];v/=np.linalg.norm(v);dirs.append(np.array([-v[1],v[0]]))
            u=sum(dirs);u/=np.linalg.norm(u);u*=width/2/max(.5,np.dot(u,dirs[0]));s.append(u)
        s=np.array(s);left=q.copy();right=q.copy();left[:,:2]+=s;right[:,:2]-=s
        # split into local chunk-sized sections, no repeated deck surface.
        for st in range(0,len(q)-1,8):
            en=min(st+8,len(q)-1);origin=q[st].copy();m=Mesh();polys=[]
            for k in range(st,en):
                a,b,c,f=left[k]-origin,right[k]-origin,right[k+1]-origin,left[k+1]-origin
                m.face([a,b,c,f],METAL);polys.extend([[a.tolist(),b.tolist(),c.tolist()],[a.tolist(),c.tolist(),f.tolist()]])
                for u,v in [(a,f),(b,c)]:
                    m.face([u,v,v-[0,0,.22],u-[0,0,.22]],DARK)
                    if guard and k>0 and (id=='x04' or k<len(q)-2):
                        m.beam(u+[0,0,1.05],v+[0,0,1.05],.09,.12,TRIM)
                        m.box(u+[0,0,.53],[.11,.11,1.06],DARK)
                # Underside trusses remain outside walk volume.
                if (k-st)%4==0:
                    m.beam(a-[0,0,.22],b-[0,0,.22],.16,.26,DARK)
            # Near and far keep identical walk/support and guard geometry.
            i=asset(p,f'{key}-{st//8:02d}',m,m,{'kind':'real guard deck with exact triangle supports','trianglesENH':polys,'guardMesh':'actual GLB near','widthMetres':width},True)
            p.place(i,f'r4-{key}-{st//8:02d}',origin)
        return q
    if id=='x02':
        # Machinery occupies narrow side strips along the existing plateau road.
        # No cut into the original height grid or path.
        def ore(lod):
            m=Mesh();orange=[185,109,51,255];steel=[102,117,124,255]
            for e in [-10,-5,0,5,10]:
                for n in [-2.8,2.8]:
                    m.box([e,n,.6],[.7,.8,1.2],steel)
                    m.box([e,n,1.2],[1.3,1.0,.22],orange)
            for n in [-2.8,2.8]:
                m.box([0,n,1.5],[23,1.1,.38],steel)
                m.box([0,n,1.72],[23,.65,.10],DARK)
                if lod==0:
                    for e in range(-10,11,2):
                        m.box([e,n,1.79],[.25,.70,.07],orange)
            for e in [-9,9]:
                for n in [-3.0,3.0]:m.box([e,n,2.35],[.35,.35,4.7],steel)
                m.beam([e,-3,4.5],[e,3,4.5],.30,.45,steel)
            for n in [-2.8,2.8]:
                m.box([10,n,2.4],[3,1.4,1.4],DARK)
                m.box([10,n,3.15],[2.6,1.2,.2],orange)
            return m
        m=ore(0);i=asset(p,'ore-conveyor',m,ore(1),{'kind':'actual solid mining equipment','boxes':m.boxes,'floorOwner':'original terrain','centralClearAisleMetres':3.6})
        p.place(i,'r4-ore-conveyor',[232,180,31])
        d['_newRoutes']=[{'id':'r4-power-mine','pointsENH':[[212,180,31],[232,180,31],[252,180,31]],'return':'same existing physical road'}]
        d['_newPois']=[{'id':'r4-ore-conveyor','kind':'physical powered ore processing and conveyor','positionENH':[232,180,31]}]
    elif id=='x04':
        # One same-area suspended rock platform. Long walkable ramp allows a
        # real return even without flight permission. Grid and parent unchanged.
        q=[[270,n,28+20*(n-170)/110] for n in range(170,281,2)]
        for e,n,h in q:
            assert max(terrain(e-1.8,n),terrain(e+1.8,n),terrain(e,n))<=h+.025,(e,n,h)
        walkway('island-ramp',q,3.6)
        def island(lod):
            m=Mesh();colors=[[72,94,92,255],[91,118,101,255],[107,128,105,255]]
            rings=[(0,8,6),(-3.5,7.3,5.5),(-9,3.2,2.4),(-13,.35,.3)]
            count=12 if lod==0 else 8
            for k in range(len(rings)-1):
                z,r,t=rings[k];zz,rr,tt=rings[k+1]
                for j in range(count):
                    a=2*math.pi*j/count;b=2*math.pi*(j+1)/count
                    m.face([[r*math.cos(a),t*math.sin(a),z],[r*math.cos(b),t*math.sin(b),z],[rr*math.cos(b),tt*math.sin(b),zz],[rr*math.cos(a),tt*math.sin(a),zz]],colors[(j+k)%3])
            m.box([0,0,-.18],[16,12,.36],[115,139,113,255],obstacle=False)
            for s in [-1,1]:
                m.box([s*7.85,0,.55],[.15,12,1.10],METAL)
                # ramp aperture at south centre; no open fall through either side.
                m.box([s*5.0,-5.85,.55],[6,.15,1.10],METAL)
                m.box([s*5.7,2.2,.35],[2.6,2.8,.70],[76,113,91,255])
            m.box([0,5.85,.55],[16,.15,1.10],METAL)
            for x in [-5.5,5.5]:
                for n in [1.0,3.0]:
                    m.box([x,n,.85],[.28,.28,1.15],[112,86,55,255])
                    m.box([x,n,1.65],[1.65,1.65,.7],[67,132,86,255])
            return m
        m=island(0);i=asset(p,'raised-island',m,island(1),{'kind':'real supported platform and rock shell','polygonENH':[[-8,-6,0],[8,-6,0],[8,6,0],[-8,6,0]],'guardBoxes':m.boxes,'launch':'closed guard; no airborne permission'},True)
        p.place(i,'r4-raised-island',[270,286,48])
        d['_newRoutes']=[{'id':'r4-island-foot-return','pointsENH':q+[[270,286,48]],'return':'reverse same full physical 110m ramp'}]
        d['_newPois']=[{'id':'r4-raised-island','kind':'elevated floating garden terrace','positionENH':[270,286,48]}]
        d['r4GlideCandidate']={'stagingENH':[275,281,48],'landingSurveyENH':[276,170,28],'verticalDifferenceMetres':20,'guardClosed':True,'status':'staging and ground return only; gliding swept-volume and authority not certified'}
    else:
        # Close a southern outer rim circuit. Endpoints on old physical road.
        xy=[(e,108) for e in range(64,393,2)]+[(392,n) for n in range(110,181,2)]
        heights=[]
        rocks=[]
        for inst in p.placed:
            if not inst['instanceId'].startswith(('rock-','grove-')):continue
            t=inst['transform'];q=t['rotation'];b=aabb(p.assets[inst['assetId']]['visual']['bounds'],t['position'],2*math.atan2(q[1],q[3]),t['scale']);rocks.append(b)
        for k,(e,n) in enumerate(xy):
            z=max(terrain(e+de,n+dn) for de in [-2,0,2] for dn in [-2,0,2])
            for b in rocks:
                if b['min'][0]-2<=e<=b['max'][0]+2 and b['min'][1]-2<=n<=b['max'][1]+2:z=max(z,b['max'][2]+.26)
            heights.append(z+.06)
        heights=np.array(heights)
        # Grade-limited upper envelope (0.17m/m) and exact old road junctions.
        # This does not mutate any source terrain.
        for k in range(1,len(heights)):heights[k]=max(heights[k],heights[k-1]-.34)
        for k in range(len(heights)-2,-1,-1):heights[k]=max(heights[k],heights[k+1]-.34)
        assert abs(heights[0]-25)<.22 and abs(heights[-1]-25)<.22,(heights[0],heights[-1])
        q=[[e,n,float(h)] for (e,n),h in zip(xy,heights)]
        walkway('southern-rim',q,3.6)
        # Distinct physical observation instruments to the side of the existing
        # old crater lookout. A small calibration array at the original flat pad.
        def scope(lod):
            m=Mesh()
            for e in [-2.4,2.4]:
                m.box([e,0,.4],[1.4,1.4,.8],METAL)
                m.box([e,0,1.6],[.5,.5,2.4],DARK)
                m.beam([e,0,2.1],[e,1.2,3.05],.36,.36,TRIM)
                m.box([e,1.2,3.1],[1.1,.72,.5],[155,170,185,255])
            if lod==0:
                for e in [-2.4,2.4]:m.box([e,1.6,3.1],[.4,.12,.32],[93,161,183,255])
            return m
        m=scope(0);i=asset(p,'rim-instruments',m,scope(1),{'kind':'actual research instrument obstacles','boxes':m.boxes,'floorOwner':'original terrain'})
        p.place(i,'r4-rim-instruments',[140,333,25])
        d['_newRoutes']=[{'id':'r4-southern-rim-loop','pointsENH':q,'return':'reverse same road or existing east/north physical loop'}]
        d['_newPois']=[{'id':'r4-rim-instruments','kind':'actual paired crater observation instruments','positionENH':[140,333,25]}]
    finish(p,d)
if __name__=='__main__':
    for name in sys.argv[1:] or ['sky','x02','x04','x06']:
        sky() if name=='sky' else planet(name)
