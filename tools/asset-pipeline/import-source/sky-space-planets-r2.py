"""DR2/DR3 six independent offline landing areas. Explicit provisional
local frame; not an existing domain or a second terrain runtime. Source
TLS, old greenhouse and legacy trees retained; project-authored heightfield
until isolated Apache generator comparison is executable.
"""
from sky_space_r2_common import *
from scipy.spatial import Delaunay
from PIL import Image,ImageDraw
import sys,time
TLS=BASE/'space/tls-v1'
SH=BASE/'alien/shared-r2'
SH.mkdir(parents=True,exist_ok=True)
source=load(TLS/'index.json')
assembly=load(TLS/'interiors-v1/assembly.json')
support=load(TLS/'interiors-v1/support-triangles.json')
shared={};sharedstats={}
def reg(key,records,collision,sup=False,license='MIT',rev=source['sourceRevision'],path='TLS source'):
    id='uw.alien.shared-r2.'+key
    cp=SH/(key+'.support.json');dump(cp,collision)
    shared[id]={'schemaVersion':1,'assetId':id,'owner':'D','revision':hashlib.sha256(''.join(r['sha256'] for r in records).encode()).hexdigest()[:16],
      'kind':'repeated-static' if key!='entry-leaf' else 'dynamic-interactive','source':{'path':path,'licenseId':license,'sourceRevision':rev},
      'visual':{'lods':[{'level':i,'uri':r['uri']} for i,r in enumerate(records)],'materialFamily':'alien-industrial','bounds':records[0]['bounds']},
      'collision':{'uri':cp.relative_to(ROOT).as_posix(),'supportRequired':sup},'anchors':[],'dependencies':[]}
    sharedstats[id]=records;return id
tls_ids={}
for r in assembly['assets']:
    key=r['id']
    # Same source exact low-structural support; full mesh collision
    # reference for obstacles. No volume AABB as floor.
    c={'kind':'actual-source-mesh-collision-reference','geometryUri':r['uri'],'sourceSha256':r['sha256'],'lowSupport':support.get(key),'runtime':'unbound; evaluate canonical slope and capsule'}
    tls_ids[key]=reg(key,[import_record(r)],c,key in support,license=r.get('license','Project-authored'),rev=r.get('sourceRevision','interiors-v1'),path='TLS interiors-v1 / '+key)
rock_ids=[]
for k in range(11):
    key='rock'+str(k)
    rr=[next(x for x in source['rockPrototypes'] if x['id']==key+suffix) for suffix in ['','_lod1','_lod2']]
    rock_ids.append(reg(key,[import_record(x) for x in rr],{'kind':'exact-source-obstacle-reference','geometryUri':rr[0]['uri'],'sourceSha256':rr[0]['sha256'],'support':False}))
skyassets={}
for f in (BASE/'sky/functional-islands-v1').glob('*.chunk.json'):
    for a in load(f)['assets']:skyassets[a['assetId']]=a
# Keep exact same IDs, not copied files, for existing greenhouse and trees.
for k,a in skyassets.items():
    if k.startswith(('uw.sky.ecology.','uw.sky.tree.')):shared[k]=a
dump(SH/'assets.json',list(shared.values()));dump(SH/'asset-stats.json',sharedstats)
CFG={
 'x01':{'name':'red-canyon-mining','seed':41001,'mode':'red-canyon','h':22,'pal':[[123,66,45],[183,104,70],[207,145,102]],'facility':'industrial','fac':[382,322],'pois':[('ore-loading',[382,212],'ore'),('mining-station',[382,322],'facility'),('canyon-crossing',[256,256],'bridge')],'paths':[[[64,64],[64,256],[210,256],[302,256],[382,256],[382,318.95]],[[382,256],[382,212]]],'bridge':{'start':[210,256],'end':[302,256]},'old':['alien-red-landing','alien-red-quarry']},
 'x02':{'name':'red-plateau-power','seed':41002,'mode':'red-plateau','h':31,'pal':[[133,72,48],[190,119,78],[222,164,110]],'facility':'industrial','fac':[382,342],'pois':[('power-yard',[190,180],'power'),('maintenance-station',[382,342],'facility'),('survey-pavilion',[310,180],'shelter')],'paths':[[[64,64],[64,180],[190,180],[310,180],[382,180],[382,338.95]]],'old':['alien-red-landing','alien-red-quarry']},
 'x03':{'name':'garden-lakeside-ecology','seed':43003,'mode':'lake','h':21,'pal':[[64,101,95],[108,151,114],[155,174,123]],'facility':'research','fac':[406,398],'greenhouse':[380,320],'pois':[('wetland-pier',[204,250],'bridge'),('conservatory',[380,320],'greenhouse'),('research-station',[406,398],'facility')],'paths':[[[64,64],[64,140],[140,140],[380,140],[380,302],[380,320],[380,338],[380,366],[406,366],[406,394.95]],[[140,140],[132,140],[132,250],[140,250],[204,250]]],'bridge':{'start':[140,250],'end':[204,250]},'old':['alien-garden-dome','alien-garden-isles']},
 'x04':{'name':'garden-pillar-sanctuary','seed':43004,'mode':'pillars','h':28,'pal':[[59,89,98],[94,142,123],[163,174,126]],'facility':'habitat','fac':[390,386],'greenhouse':[340,270],'pois':[('rock-garden',[166,170],'shelter'),('ancient-conservatory',[340,270],'greenhouse'),('habitat',[390,386],'facility')],'paths':[[[64,64],[64,170],[166,170],[340,170],[340,252],[340,270],[340,288],[340,345],[390,345],[390,382.95]]],'old':['alien-garden-dome','alien-garden-isles']},
 'x05':{'name':'silent-rift-antenna','seed':45005,'mode':'rift','h':26,'pal':[[69,79,96],[113,128,144],[163,170,184]],'facility':'research','fac':[408,400],'pois':[('rim-survey',[150,200],'shelter'),('antenna-array',[350,360],'antenna'),('relay-maintenance',[408,400],'facility')],'paths':[[[64,64],[64,200],[150,200],[150,360],[350,360],[408,360],[408,396.95]]],'old':['alien-signal-relay','alien-signal-observatory']},
 'x06':{'name':'silent-crater-archive','seed':45006,'mode':'crater','h':25,'pal':[[69,74,92],[115,123,142],[172,175,188]],'facility':'research','fac':[392,386],'pois':[('crater-observation',[140,340],'shelter'),('archive-station',[392,386],'facility'),('signal-array',[392,180],'antenna')],'paths':[[[64,64],[64,340],[140,340],[140,420],[370,420],[370,365],[392,365],[392,382.95]],[[392,382.95],[392,180]]],'old':['alien-signal-relay','alien-signal-observatory']}
}
# Deterministic exact shared grid, use independent sidecar for support.
def segdist(E,N,a,b):
    dx=b[0]-a[0];dy=b[1]-a[1];l=dx*dx+dy*dy
    t=np.clip(((E-a[0])*dx+(N-a[1])*dy)/l,0,1)
    return np.hypot(E-a[0]-t*dx,N-a[1]-t*dy)
def smooth(t):t=np.clip(t,0,1);return t*t*(3-2*t)
def rawheight(c,E,N):
    h=c['h'];mode=c['mode'];p=c['seed']*.001
    waves=3.4*np.sin(E*.027+p)*np.cos(N*.021-p)+2*np.sin(E*.063+N*.047+p)
    if mode=='red-canyon':
        q=np.abs(E-(256+23*np.sin(N*2*math.pi/512)))
        return h-15*np.exp(-(q/27)**2)+19*np.exp(-((q-68)/27)**2)+waves
    if mode=='red-plateau':
        d=np.hypot((E-275)/1.3,N-262)
        return h-14+25*smooth((155-d)/42)+waves
    if mode=='lake':
        r=np.hypot((E-260)/110,(N-250)/75)
        return h-17*(1-smooth((r-.78)/.43))+waves*.65
    if mode=='pillars':
        return h-3+waves+sum(28*np.exp(-((E-e)**2+(N-n)**2)/650) for e,n in [(220,245),(130,290),(420,170),(270,430),(80,400)])
    if mode=='rift':
        q=E-(260+28*np.sin(N*.018))
        return h-22*np.exp(-(q/21)**2)+11*np.exp(-((np.abs(q)-46)/22)**2)+waves
    r=np.hypot(E-256,N-255)
    return h-19*np.exp(-(r/100)**4)+12*np.exp(-((r-120)/20)**2)+waves
def make_height(c):
    x=np.arange(0,513,2);E,N=np.meshgrid(x,x,indexing='ij')
    z=rawheight(c,E,N)
    d=np.full(E.shape,np.inf)
    bridge=c.get('bridge')
    for path in c['paths']:
        for a,b in zip(path,path[1:]):
            if bridge and a==bridge['start'] and b==bridge['end']:continue
            d=np.minimum(d,segdist(E,N,a,b))
    pad=np.hypot(E-64,N-64)-15
    pad=np.minimum(pad,np.maximum(abs(E-c['fac'][0])-6,abs(N-c['fac'][1]-2)-12))
    for id,(e,n),kind in c['pois']:
        if kind=='bridge':continue
        size=(27,20) if kind=='greenhouse' else (14,12) if kind in ['ore','power','antenna'] else (7,7)
        pad=np.minimum(pad,np.maximum(abs(E-e)-size[0],abs(N-n)-size[1]))
    if c.get('greenhouse'):
        e,n=c['greenhouse'];pad=np.minimum(pad,np.maximum(abs(E-e)-26,abs(N-n)-19))
    w=np.maximum(1-smooth((d-4)/12),1-smooth((pad-1)/13))
    z=z*(1-w)+c['h']*w
    if bridge:
        e0,n0=bridge['start'];e1,n1=bridge['end'];assert n0==n1
        # Lower terrain beneath actual deck, graded end aprons meet the
        # land route at the same height. Never claim cloud/water support.
        inner=(E>e0+2)&(E<e1-2)&(abs(N-n0)<5)
        z[inner]=np.minimum(z[inner],c['h']-.4)
        for e in ([e0] if c['mode']=='lake' else [e0,e1]):
            mask=(abs(E-e)<=2)&(abs(N-n0)<=5);z[mask]=c['h']
    return np.round(z,4).astype(np.float32),d,pad
def indexed_glb(p,v,f,colors):
    m=trimesh.Trimesh(vertices=pc(v),faces=f,vertex_colors=colors,process=False)
    p.parent.mkdir(parents=True,exist_ok=True);p.write_bytes(trimesh.Scene(m).export(file_type='glb'))
    return {'uri':'/'+p.relative_to(PUBLIC).as_posix(),'sha256':sha(p),'bytes':p.stat().st_size,'triangles':len(f),'primitives':1,'bounds':{'min':v.min(0).tolist(),'max':v.max(0).tolist()}}
def material_colors(c,heights,road,pad):
    pal=np.asarray(c['pal'],float);z=heights.ravel();t=np.clip((z-(c['h']-20))/42,0,1)
    rgb=np.column_stack([np.interp(t,[0,.48,1],pal[:,k]) for k in range(3)])
    pathcol=np.array([172,137,109] if c['mode'].startswith('red') else [151,159,132] if c['mode'] in ['lake','pillars'] else [155,160,171])
    mask=(road.ravel()<3.4)|(pad.ravel()<0)
    rgb[mask]=.35*rgb[mask]+.65*pathcol
    return np.column_stack([np.clip(rgb,0,255).astype(np.uint8),np.full(len(rgb),255,np.uint8)])
def terrain(p,c,Z,D,Pad):
    for i in range(8):
      for j in range(8):
        a,b=i*32,j*32;h=Z[a:a+33,b:b+33]
        d=D[a:a+33,b:b+33];pads=Pad[a:a+33,b:b+33]
        xy=np.array([[e*2,n*2] for e in range(33) for n in range(33)],float)
        V=np.column_stack([xy,h.ravel()])
        f=[]
        for e in range(32):
          for n in range(32):
            k=e*33+n;f.extend([[k,k+33,k+34],[k,k+34,k+1]])
        f=np.array(f,int);colors=material_colors(c,h,d,pads)
        # Near exact edge samples + coarser interior for far mesh; no
        # near/far edge crack even at mixed tile LOD.
        ids=[k for k,(e,n) in enumerate(xy.astype(int)) if e in [0,64] or n in [0,64] or (e%8==0 and n%8==0)]
        ff=Delaunay(xy[ids]).simplices
        fv=V[ids];q=fv[ff];norm=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]);ff[norm[:,2]<0]=ff[norm[:,2]<0][:,[0,2,1]]
        key=f'terrain-{i}-{j}'
        near=indexed_glb(p.pub/(key+'-lod0.glb'),V,f,colors);far=indexed_glb(p.pub/(key+'-lod1.glb'),fv,ff,colors[ids])
        side={'kind':'exact-triangulated-heightfield','frame':'local ENH metres','spacingMetres':2,'resolution':33,'heightsEN':h.tolist(),'diagonal':'(e,n)->(e+1,n+1)','nearSha256':near['sha256'],'heightSource':'identical global 257x257 float32 grid','supports':True}
        id=p.register(key,[near,far],side,True)
        p.place(id,key,[i*64,j*64,0],cell=(i,j,0))
def new_bridge(p,length,terminal=False):
    def build(lod):
        b=Mesh();c=[122,132,143,255];rail=[96,112,124,255];beam=[85,94,104,255]
        b.box([length/2,0,-.22],[length+1,5,.44],c,obstacle=False)
        for s in [-1,1]:
            b.box([length/2,s*2.36,.56],[length+1,.16,1.12],rail)
            b.box([length/2,s*2.36,1.12],[length+1,.27,.13],c)
            for x in np.linspace(0,length,max(3,int(length/(4 if lod==0 else 12))+1)):
                b.box([x,s*2.36,.6],[.22,.26,1.2],beam)
            for x in np.linspace(0,length,max(3,int(length/8)+1)):
                b.beam([x,s*2.0,-.45],[min(length,x+4),s*2,-3.0],.23,.28,beam)
                b.beam([x,s*2,-3],[min(length,x+4),s*2,-.45],.23,.28,beam)
        if terminal:b.box([length+.45,0,.56],[.16,5,1.12],rail)
        return b
    a=build(0);id=p.make('bridge',a,build(1),{'kind':'actual-bridge-deck','polygon':[[-.5,-2.5,0],[length+.5,-2.5,0],[length+.5,2.5,0],[-.5,2.5,0]],'guards':a.boxes},True)
    return id
def poi_mesh(kind,lod):
    b=Mesh();metal=[97,115,132,255];trim=[162,178,184,255];orange=[188,107,48,255];dark=[56,69,82,255]
    if kind=='ore':
        # Clear middle aisle, two ore bins and genuine conveyor gantry.
        for s in [-1,1]:
            b.box([s*5,0,.7],[3.8,4.2,1.4],metal);b.box([s*5,0,1.55],[3.8,4.2,.32],orange)
            for n in [-4,4]:b.box([s*5,n,2.8],[.55,.55,5.6],dark)
        b.beam([-6,0,5.3],[6,0,5.3],.7,.65,trim);b.box([3,0,4.5],[.45,.45,1.6],orange)
        for e in [-6,6]:b.box([e,3,1.2],[2.4,2.0,2.4],dark)
    elif kind=='power':
        for e in [-7,7]:
            for n in [-6,-3,3,6]:
                b.box([e,n,1.25],[.4,.4,2.5],dark);b.box([e,n,2.45],[4,2.8,.15],[53,91,145,255])
                if lod==0:
                    for i in range(3):b.box([e-1.2+i*1.2,n,2.53],[.035,2.6,.02],trim,obstacle=False)
            b.box([e,8,1.15],[3.2,2.2,2.3],metal)
    elif kind=='antenna':
        for e in [-8,8]:
            b.box([e,0,.4],[3.4,3.4,.8],metal)
            b.box([e,0,3.8],[.7,.7,7.6],dark)
            # Concave segmented dish with actual feed arm; static candidate.
            count=24 if lod==0 else 12
            for k in range(count):
                a=2*math.pi*k/count;d=2*math.pi*(k+1)/count
                b.face([[e,0,7.0],[e+3.2*math.cos(a),3.2*math.sin(a),8.7],[e+3.2*math.cos(d),3.2*math.sin(d),8.7]],trim)
                if lod==0:b.beam([e,0,7.05],[e+3.2*math.cos(a),3.2*math.sin(a),8.7],.06,.06,metal)
            b.box([e,0,9.2],[.35,.35,4.2],dark)
            b.box([e,5,1.1],[2.4,1.8,2.2],metal)
    elif kind=='shelter':
        for e in [-4,4]:
            for n in [-3,3]:b.box([e,n,2],[.35,.35,4],trim)
        b.box([0,0,4.1],[8.8,6.8,.25],metal)
        for e in [-3.5,3.5]:
            for n in [-2.25,2.25]:b.box([e,n,.5],[.6,1.1,.35],trim)
        b.box([3.1,2.4,.55],[.5,.6,1.1],dark)
    return b
def landing(p):
    def build(lod):
        b=Mesh();c=[128,136,144,255];mark=[222,177,78,255]
        b.box([0,0,.035],[20,20,.07],c,obstacle=False)
        for e,n in [(-8,-8),(-8,8),(8,-8),(8,8)]:b.box([e,n,.5],[.35,.35,1.0],mark)
        if lod==0:
            for e in [-5,5]:b.box([e,0,.073],[.12,12,.006],mark,obstacle=False)
        return b
    a=build(0);return p.make('landing-pad',a,build(1),{'kind':'pad','polygon':[[-10,-10,.07],[10,-10,.07],[10,10,.07],[-10,10,.07]],'obstacles':a.boxes,'entry':'candidate only'},True)
def build(id,c):
    start=time.perf_counter();p=Pack('alien',id+'-'+c['name'],'candidate-'+id);p.reuse(shared.values())
    Z,D,Pad=make_height(c)
    # Explicit cache identity; output saved geometry is canonical within
    # this candidate. No independent runtime noise or physics algorithm.
    np.save(p.src/'height-grid.npy',Z,allow_pickle=False)
    terrain(p,c,Z,D,Pad)
    h=c['h'];return_anchor=[64,64,h+.07];p.place(landing(p),'landing-pad',[64,64,h])
    fac=next(x for x in assembly['packs'] if x['id']==c['facility']);fx,fy=c['fac'];origin=np.array([fx,fy,h])
    openposes={}
    for k,i in enumerate(fac['instances']):
        key=i['assetId'];name='facility-'+str(k)+'-'+key
        state='candidate.'+id+'.facility.entry' if i['role']=='dynamic-entry-leaf' else None
        p.place(tls_ids[key],name,origin+i['positionENH'],i['yawRadians'],state=state)
        if state:
            q=fac['openLeafPose'];openposes[name]={'position':(origin+q['positionENH']).tolist(),'rotation':yawq(q['yawRadians']),'scale':[1,1,1]}
    inside=[[fx+e,fy+n,h] for e,n in fac['report']['routeEN']]
    pois=[]
    for name,(e,n),kind in c['pois']:
        if kind=='facility':
            pois.append({'id':name,'kind':'complete-source-facility','positionENH':[e,n,h],'interiorRoute':inside,'donorProof':'space/tls-v1/interiors-v1/route-report.json','openLeafPoses':openposes});continue
        if kind=='greenhouse':
            for key in ['conservatory-body','conservatory-glass']:
                p.place('uw.sky.ecology.'+key,'greenhouse-'+key,[e,n,h])
            pois.append({'id':name,'kind':'actual legacy conservatory geometry','positionENH':[e,n,h],'interiorRoute':[[e,n-18,h],[e,n,h],[e,n+18,h]]});continue
        if kind=='bridge':continue
        m=poi_mesh(kind,0);a=p.make(kind,m,poi_mesh(kind,1),{'kind':'actual obstacle boxes and mesh-reference','obstacles':m.boxes,'floorOwner':'terrain'},kind='repeated-static')
        p.place(a,name,[e,n,h],math.pi/2 if id=='x05' and kind=='antenna' else 0);pois.append({'id':name,'kind':kind,'positionENH':[e,n,h],'activityApproach':[e,n,h]})
    if c.get('bridge'):
        e,n=c['bridge']['start'];ee,nn=c['bridge']['end'];length=ee-e
        p.place(new_bridge(p,length,c['mode']=='lake'),'physical-crossing',[e,n,h])
        pois.append({'id':'physical-crossing','kind':'bridge or guarded wetland boardwalk','positionENH':[(e+ee)/2,n,h],'endpointsENH':[[e,n,h],[ee,n,h]]})
    if c['mode']=='lake':
        # Water is visual, not support. Actual shoreline mesh; no plane
        # presented as a walkable lake surface.
        w=Mesh()
        for e in range(150,370,4):
            for n in range(174,326,4):
                if all(np.hypot((x-260)/110,(y-250)/75)<.89 for x,y in [(e,n),(e+4,n),(e+4,n+4),(e,n+4)]):
                    w.face([[e-260,n-250,0],[e+4-260,n-250,0],[e+4-260,n+4-250,0],[e-260,n+4-250,0]],[54,102,123,255])
        wid=p.make('lake-water',w,None,{'kind':'visual-only water','support':False})
        p.place(wid,'lake-water',[260,250,9.5])
    # Explicit art clusters outside protected paths/pads, not random POIs.
    rng=np.random.default_rng(c['seed']);rocks=[];trees=[]
    for e,n in [(120,95),(98,310),(220,100),(300,440),(440,140),(445,460),(215,400),(450,260),(95,440),(310,70)]:
        for k in range(4):
            ee=int(np.clip(round((e+rng.uniform(-11,11))/2)*2,4,508));nn=int(np.clip(round((n+rng.uniform(-11,11))/2)*2,4,508))
            if D[ee//2,nn//2]<11 or Pad[ee//2,nn//2]<12:continue
            if c.get('bridge') and segdist(np.array(ee),np.array(nn),c['bridge']['start'],c['bridge']['end'])<10:continue
            z=float(Z[ee//2,nn//2]);scale=float(rng.uniform(2.3,6.0))
            if c['mode'] in ['lake','pillars'] and z>h-2 and k%2==0:
                a='uw.sky.tree.'+str(4101 if k==0 else 4103);p.place(a,'grove-'+str(len(trees)),[ee,nn,z],float(rng.random()*6.28));trees.append([ee,nn,z])
            else:
                p.place(rock_ids[(k+ee//2)%len(rock_ids)],'rock-'+str(len(rocks)),[ee,nn,z],float(rng.random()*6.28),(scale,scale,scale));rocks.append([ee,nn,z])
    paths=[{'id':'outdoor-'+str(k),'pointsENH':[[e,n,h] for e,n in path],'return':'same physical path'} for k,path in enumerate(c['paths'])]
    paths.append({'id':'facility-interior','pointsENH':inside,'return':'reverse through same actual leaf'})
    # Source-derived terrain plan preview with the actual route/POI layout.
    pal=np.asarray(c['pal']);t=np.clip((Z-(h-20))/42,0,1);im=np.stack([np.interp(t,[0,.48,1],pal[:,k]) for k in range(3)],-1).astype(np.uint8)
    image=Image.fromarray(np.flip(im.transpose(1,0,2),0)).resize((768,768))
    draw=ImageDraw.Draw(image)
    def pix(q):return (round(q[0]*1.5),round((512-q[1])*1.5))
    for r in paths:draw.line([pix(q) for q in r['pointsENH']],fill=(248,222,138),width=3)
    for q in pois:
        x,y=pix(q['positionENH']);draw.ellipse((x-6,y-6,x+6,y+6),fill=(238,235,215));draw.text((x+7,y+3),q['id'],fill='white')
    x,y=pix(return_anchor);draw.rectangle((x-8,y-8,x+8,y+8),outline='white',width=3);draw.text((x+12,y),'LAND / RETURN',fill='white')
    image.save(p.src/'plan-preview.png')
    meta={'id':id,'candidateName':c['name'],'extentEN':[0,0,512,512],'heightRange':[float(Z.min()),float(Z.max())],'seed':c['seed'],'oldDomainsProtected':c['old'],'registry':'unregistered candidate; do not replace old six','heightGrid':{'file':'height-grid.npy','sha256':sha(p.src/'height-grid.npy'),'shape':[257,257],'spacingMetres':2,'cacheKey':hashlib.sha256((str(c['seed'])+sha(Path(__file__))).encode()).hexdigest(),'source':'D-authored deterministic provisional offline terrain; no upstream code reused'},'landingCandidateENH':return_anchor,'returnCandidateENH':return_anchor,'pois':pois,'routes':paths,'openLeafPoses':openposes,'artRockInstances':len(rocks),'artTreeInstances':len(trees),'nearFarPolicy':'near 2m indexed grid; far 8m interior plus exact full near borders; independent same-grid support','buildSeconds':round(time.perf_counter()-start,3),'permission':'no flight, battle, entry or reward registration'}
    p.finish(meta)
    print(id,'terrain',meta['heightRange'],'POIs',len(pois),'roads',len(paths),'seconds',meta['buildSeconds'],flush=True)
if __name__=='__main__':
    ids=[x for x in sys.argv[1:] if x in CFG] or ['x01','x03','x05']
    for id in ids:build(id,CFG[id])
