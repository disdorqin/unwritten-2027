"""Offline C-owned asset authoring. No runtime, no network, no engine dependencies.
Run from the registered C worktree: python tools/asset-pipeline/import-source/underground-build.py p01
The upstream CC0 plans are parsed as literals, NEVER executed.
"""
import ast, collections, hashlib, json, math, pathlib, re, struct, sys, time, io
import numpy as np
from PIL import Image, ImageDraw
ROOT=pathlib.Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/underground'
OUT=ROOT/'public/models/world-v4/underground'
VENDOR=SRC/'vendor/medieval-village-kit'
REV='80e0952f6f2b52dcf292c7fbd32fc2be85f9eb01'
PALETTE={'rock':(0.35,0.36,0.34),'stone':(.48,.45,.39),'floor':(.36,.31,.25),'wood':(.42,.25,.13),'beam':(.24,.13,.075),'iron':(.30,.32,.34),'gold':(.78,.54,.19),'crystal':(.22,.70,.79),'cloth':(.44,.21,.19),'warm':(.98,.70,.26),'water':(.12,.32,.43),'plaster':(.63,.53,.39)}
def sha(b):return hashlib.sha256(b).hexdigest()
def dump(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n',encoding='utf-8')
def source(file,scene):
    tree=ast.parse((VENDOR/file).read_text(encoding='utf-8'))
    plan=None;config={}
    for n in tree.body:
        if not isinstance(n,ast.Expr) or not isinstance(n.value,ast.Call):continue
        f=n.value
        if not isinstance(f.func,ast.Attribute) or f.func.attr!='update' or not f.args or not isinstance(f.args[0],ast.Dict):continue
        for k,v in zip(f.args[0].keys,f.args[0].values):
            if not isinstance(k,ast.Constant) or k.value!=scene:continue
            if isinstance(f.func.value,ast.Name) and f.func.value.id=='VKI_PLANS':plan=ast.literal_eval(v)
            elif isinstance(v,ast.Call):
                for kw in v.keywords:
                    try:config[kw.arg]=ast.literal_eval(kw.value)
                    except (ValueError,TypeError):pass
    assert plan
    rows={}
    for line in plan.splitlines():
        m=re.match(r'^\s*(\d+) (\S.*)$',line)
        if not m:continue
        row=m.group(2)
        if row[0] not in '#t':continue
        rows[int(m.group(1))]=[row[i:i+2] for i in range(1,len(row)-1,3)]
    assert rows and len(set(map(len,rows.values())))==1,rows
    return rows,config
def bounds(box):return [[round(box['c'][i]-box['s'][i]/2,5) for i in range(3)],[round(box['c'][i]+box['s'][i]/2,5) for i in range(3)]]
class Model:
    def __init__(self,name,domain,source_file):
        self.name=name;self.domain=domain;self.source_file=source_file;self.parts=[];self.rooms=[];self.portals=[];self.anchors={};self.routes=[];self.lamps=[];self.textured=False;self.dependencies=[];self.extra={}
    def box(self,region,mat,e,n,h,w,d,t,role='decor',detail=False,tag=None):
        assert min(w,d,t)>0
        self.parts.append(dict(region=region,mat=mat,c=[round(x,5) for x in (e,n,h)],s=[round(x,5) for x in (w,d,t)],role=role,detail=detail,tag=tag))
    def prism(self,r,mat,e,n,h,rx,ry,length,sides=8,top_scale=1,role='decor',detail=False,angle=0):
        ring=[[e+rx*math.cos(angle+2*math.pi*i/sides),n+ry*math.sin(angle+2*math.pi*i/sides),h] for i in range(sides)]
        top=[[e+(p[0]-e)*top_scale,n+(p[1]-n)*top_scale,h+length] for p in ring]
        fs=[ring[::-1]]
        if top_scale:fs.append(top)
        for i in range(sides):
            j=(i+1)%sides
            fs.append([ring[i],ring[j],top[j],top[i]] if top_scale else [ring[i],ring[j],top[i]])
        allp=ring+top
        lo=[min(p[i] for p in allp) for i in range(3)];hi=[max(p[i] for p in allp) for i in range(3)]
        self.parts.append(dict(region=r,mat=mat,c=[(a+b)/2 for a,b in zip(lo,hi)],s=[b-a for a,b in zip(lo,hi)],role=role,detail=detail,tag=None,faces=fs))
    def slab(self,r,x0,x1,n0,n1,h,mat='floor',t=.22):
        self.box(r,mat,(x0+x1)/2,(n0+n1)/2,h-t/2,x1-x0,n1-n0,t,'floor')
    def wall(self,r,e,n,h,w,d,t,mat='rock'):
        self.box(r,mat,e,n,h+t/2,w,d,t,'blocker')
    def lamp(self,r,e,n,h):
        self.lamps.append([e,n,h])
        self.box(r,'iron',e,n,h,.28,.28,.42,'decor',True)
        self.box(r,'warm',e,n,h,.21,.21,.24,'decor')
    def anchor(self,id,p):self.anchors[id]=p
    def route(self,id,points):self.routes.append(dict(id=id,points=points))
    def room(self,id,b):self.rooms.append(dict(id=id,bounds=b))
    def portal(self,a,b,point,width,height,kind='walk'):
        self.portals.append(dict(a=a,b=b,point=point,width=width,height=height,kind=kind,authority='unbound'))
def mine_constants():
    tree=ast.parse((VENDOR/'vki_fam_mine.py').read_text(encoding='utf-8'))
    out={}
    for n in tree.body:
        if not isinstance(n,ast.Assign) or len(n.targets)!=1 or not isinstance(n.targets[0],ast.Name):continue
        key=n.targets[0].id
        if key in ('VKI_MINE_HG','VKI_MINE_RAIL','VKI_MINE_STRAP','VKI_MINE_SLEEPER'):out[key]=ast.literal_eval(n.value)
        if key=='VKI_MINE_CART':out[key]={k.arg:ast.literal_eval(k.value) for k in n.value.keywords}
    assert len(out)==5
    return out
MINE=mine_constants()
def timber(m,r,e,n,axis='e',h=3.7):
    # one complete support set; clear 2.5m wide / 3.35m high
    for q in [-1.43,1.43]:
        x,y=(e,n+q) if axis=='e' else (e+q,n)
        m.box(r,'beam',x,y,h/2,.23,.23,h,'blocker')
        m.box(r,'iron',x,y,.35,.29,.29,.14,'decor',True)
        m.box(r,'iron',x,y,h-.45,.29,.29,.14,'decor',True)
    m.box(r,'wood',e,n,h-.12,.28 if axis=='e' else 3.1,3.1 if axis=='e' else .28,.24,'blocker')
def rail(m,r,a,b):
    x,y=a;u,v=b;dx=u-x;dy=v-y;L=math.hypot(dx,dy);assert L>0 and (dx==0 or dy==0)
    gauge=MINE['VKI_MINE_HG']
    for q in (-gauge,gauge):
        for mat,key in [('wood','VKI_MINE_RAIL'),('iron','VKI_MINE_STRAP')]:
            w,lo,hi=MINE[key]
            m.box(r,mat,(x+u)/2+(q if dx==0 else 0),(y+v)/2+(q if dy==0 else 0),(hi+lo)/2,L if dx else 2*w,2*w if dx else L,hi-lo,'decor')
    w,d,lo,hi=MINE['VKI_MINE_SLEEPER']
    for i in range(int(L/.375)):
        t=(i+.5)*.375/L;m.box(r,'wood',x+dx*t,y+dy*t,(lo+hi)/2,2*d if dx else 2*w,2*w if dx else 2*d,hi-lo,'decor',True)
def crystal(m,r,e,n,h=0):
    for i,(x,y,z,s) in enumerate([(0,0,.95,.28),(.34,.18,.65,.22),(-.29,.17,.48,.20)]):
        m.box(r,'crystal',e+x,n+y,h+z/2,s,s,z,'decor',i>0)
def bed(m,r,e,n,h):
    m.box(r,'wood',e,n,h+.27,1.05,2.15,.54,'blocker')
    m.box(r,'cloth',e,n,h+.57,.98,1.9,.16,'decor')
    m.box(r,'plaster',e,n+.68,h+.69,.8,.4,.13,'decor',True)
    m.box(r,'beam',e,n+1.02,h+.7,1.1,.13,1.15,'blocker')
def table(m,r,e,n,h,w=1.8,d=.8):
    for x in (-w*.4,w*.4):
        for y in (-d*.35,d*.35):m.box(r,'wood',e+x,n+y,h+.38,.13,.13,.76,'blocker')
    m.box(r,'wood',e,n,h+.8,w,d,.12,'blocker')
def cart(m,r,e,n):
    C=MINE['VKI_MINE_CART'];L=C['L'];w=C['wt'];b=C['zb'];t=C['zt'];th=C['wall']
    m.box(r,'wood',e,n,b+.03,2*C['wb'],L,.06,'blocker')
    for x in (-w,w):
        m.box(r,'wood',e+x,n,(b+t)/2,th,L,t-b,'blocker')
        m.box(r,'iron',e+x,n,t-.02,.065,L,.05,'decor')
    for y in (-L/2,L/2):
        m.box(r,'wood',e,n+y,(b+t)/2,2*w,th,t-b,'blocker')
        m.box(r,'iron',e,n+y,t-.02,2*w,.065,.05,'decor')
    for y in (-C['wy'],C['wy']):
        m.box(r,'iron',e,n+y,.117+C['wr'],.74,.065,.065,'decor')
        for x in (-MINE['VKI_MINE_HG'],MINE['VKI_MINE_HG']):
            m.box(r,'iron',e+x,n+y,.117+C['wr'],.05,2*C['wr'],2*C['wr'],'decor')
def mine():
    rows,cfg=source('vki_rooms_mine.py','VKI_Mine_M1')
    m=Model('mine-m1','underground/mine','vki_rooms_mine.py')
    open_cells={(x,y):v for y,row in rows.items() for x,v in enumerate(row) if v!='##'}
    def region(x,y):
        if 6<=y<=7:return 'haul-west' if x<11 else 'haul-east'
        if y>=8:return 'gold' if x<12 else 'crystal'
        return 'store' if x<7 else 'shaft' if x<15 else 'iron'
    roof=4.2;holes={k for k,v in open_cells.items() if v=='ms'}
    # source layout retained: 1.5m lattice, original width 33m. No @deep portal.
    for (x,y),v in sorted(open_cells.items()):
        r=region(x,y);e=(x+.5)*1.5;n=(y+.5)*1.5
        if (x,y) not in holes:m.slab(r,x*1.5,(x+1)*1.5,y*1.5,(y+1)*1.5,0,'stone' if r=='crystal' else 'floor')
        m.box(r,'rock',e,n,roof+.20,1.5,1.5,.4,'blocker')
        for dx,dy in [(1,0),(-1,0),(0,1),(0,-1)]:
            if (x+dx,y+dy) in open_cells:continue
            if (x==0 and dx==-1 or x==21 and dx==1) and y in (6,7):continue
            X=e+dx*.75;N=n+dy*.75
            m.wall(r,X,N,0,.27 if dx else 1.5,1.5 if dx else .27,roof,'rock')
            for j in range(3):
                m.box(r,'stone',X-dx*.16,N-dy*.16,.45+j*1.26,.09 if dx else 1.42,1.42 if dx else .09,.78,'decor',True)
        if v in ('CR','CY','MG','SM','AU','FE') and y not in (6,7):
            # reserve centre routes; decorative clusters set against a cell side
            crystal(m,r,e+.32,n+.34) if v in ('CR','CY','MG','SM') else m.box(r,'gold' if v=='AU' else 'iron',e,n+.57,.85,.75,.25,1.15,'decor')
    for x,y in holes:
        r=region(x,y);e=(x+.5)*1.5;n=(y+.5)*1.5
        for dx,dy in [(1,0),(-1,0),(0,1),(0,-1)]:
            if (x+dx,y+dy) in holes:continue
            m.box(r,'iron',e+dx*.75,n+dy*.75,.62,.10 if dx else 1.5,1.5 if dx else .10,1.24,'blocker')
    for line in cfg['tracks']:
        for a,b in zip(line,line[1:]):rail(m,region(int((a[0]+b[0])/3),int((a[1]+b[1])/3)),a[:2],b[:2])
    for e in (3,6,12,15,21,24,27,32.25):
        r=region(int(e/1.5),7);timber(m,r,e,10.5)
        if e in (3,12,21,27):m.lamp(r,e,11.65,2.65)
    table(m,'store',5.6,4.2,0);m.box('store','wood',2.3,4,.48,.74,.74,.96,'blocker')
    cart(m,'gold',11.7,15.8);cart(m,'iron',28.0,4.7)
    m.anchor('entry',[.6,10.5,0]);m.anchor('return',[32.4,10.5,0])
    m.anchor('gold-workface',[9,15,0]);m.anchor('crystal-approach',[25.5,14.5,0])
    m.anchor('shaft-safety',[15,7.5,0])
    m.route('haulage-and-return',[[.6,10.5,0],[32.4,10.5,0],[.6,10.5,0]])
    m.route('gold-stope-and-return',[[.6,10.5,0],[9,10.5,0],[9,15,0],[9,10.5,0],[.6,10.5,0]])
    m.route('crystal-and-return',[[.6,10.5,0],[25.5,10.5,0],[25.5,14.5,0],[25.5,10.5,0],[.6,10.5,0]])
    for r in sorted(set(region(*p) for p in open_cells)):
        cs=[p for p in open_cells if region(*p)==r];m.room(r,[[min(x for x,y in cs)*1.5,min(y for x,y in cs)*1.5,0],[(max(x for x,y in cs)+1)*1.5,(max(y for x,y in cs)+1)*1.5,roof]])
    for a,b,p in [('haul-west','haul-east',[16.5,10.5,0]),('haul-west','gold',[9,12,0]),('haul-east','crystal',[25.5,12,0]),('haul-west','store',[4.5,9,0]),('haul-west','shaft',[13.5,9,0]),('haul-east','iron',[30,9,0])]:m.portal(a,b,p,2.7,3.35)
    return m
def lodge(name='camp-dormitory',use='dormitory'):
    m=Model(name,'underground/mine','vki_rooms_mine.py')
    # full interior 8x10m, two floors, east-side switchless straight stair.
    for x0,x1,n0,n1 in [(0,8,0,10)]:m.slab('lower',x0,x1,n0,n1,0,'stone')
    for h,r in [(0,'lower'),(3,'upper')]:
        # north and west walls, east wall, front with actual 1.4m wide doorway; upstairs front window.
        for e,n,w,d in [(0,5,.28,10),(8,5,.28,10),(4,10,8,.28)]:
            m.wall(r,e,n,h,w,d,3,'stone')
        if h==0:
            for x0,x1 in [(0,3.3),(4.7,8)]:m.wall(r,(x0+x1)/2,0,h,x1-x0,.28,3,'stone')
            m.wall(r,4,0,h+2.25,1.4,.28,.75,'wood')
        else:
            for x0,x1 in [(0,3.1),(4.9,8)]:m.wall(r,(x0+x1)/2,0,h,x1-x0,.28,3,'stone')
            m.wall(r,4,0,h,1.8,.28,1.0,'stone');m.wall(r,4,0,h+2.2,1.8,.28,.8,'wood')
            for x in [3.2,4,4.8]:m.box(r,'wood',x,0,h+1.6,.12,.31,1.2,'blocker')
        for x in (.2,2.7,5.3,7.8):
            m.box(r,'beam',x,-.17,h+1.5,.15,.16,3,'decor',True)
        m.box(r,'beam',4,-.17,h+2.86,8,.16,.18,'decor')
        for n in (1,5,9):
            w=5.65 if h==0 and n==5 else 7.8
            m.box(r,'beam',w/2+.1,n,h+2.82,w,.22,.26,'blocker')
        m.lamp(r,.5,2.5,h+2.3);m.lamp(r,4.8,8.8,h+2.3)
        for z in (2.1,6.9):bed(m,r,1.15,z,h)
        table(m,r,3.3,7.8,h)
        m.box(r,'wood',.65,9.05,h+.75,.7,1.0,1.5,'blocker')
    # Floor opening 1.55m x 5.5m. 18 real treads 16.67cm x 30cm.
    m.slab('upper',0,5.85,0,10,3,'wood');m.slab('upper',5.85,8,0,2,3,'wood');m.slab('upper',5.85,8,7.4,10,3,'wood')
    for i in range(18):
        h=(i+1)/6;n=2+(i+.5)*.3
        m.slab('stair',6.0,7.55,n-.15,n+.15,h,'wood',.16)
        m.box('stair','beam',5.91,n,h+.50,.13,.30,1.0,'blocker')
    m.slab('roof',-.25,8.25,-.25,10.25,6.15,'stone',.32)
    for x in (0,8):m.box('roof','beam',x,5,6.03,.24,10.4,.32,'decor')
    # Forecourt is a real floor. Leaf is a separate asset, parked open for
    # offline geometry preview; it has no production state binding.
    m.slab('porch',2.8,5.2,-2,0,0,'stone')
    m.box('door-leaf','wood',3.34,.67,1.1,.11,1.32,2.2,'dynamic',False,'leaf')
    m.anchor('entry',[4,-1.4,0]);m.anchor('return',[4,-1.4,0]);m.anchor('hinge',[3.34,.06,0]);m.anchor('upper-landing',[6.75,8.1,3])
    m.room('lower',[[0,0,0],[8,10,3]]);m.room('upper',[[0,0,3],[8,10,6]]);m.room('stair',[[5.85,2,0],[8,7.4,3]])
    m.portal('porch','lower',[4,0,0],1.4,2.25,'dynamicDoor')
    m.portal('lower','stair',[6.75,2,0],1.55,2.6);m.portal('stair','upper',[6.75,7.4,3],1.55,2.6)
    # stair route includes every horizontal tread and riser
    p=[[4,-1.4,0],[4,1,0],[6.75,1,0],[6.75,1.9,0]]+[[6.75,2+(i+.5)*.3,(i+1)/6] for i in range(18)]+[[6.75,8.1,3],[4.8,8.1,3]]
    m.route('two-level-return',p+p[-2::-1])
    return m
# Native glTF output: one mesh per material per room, baked deterministic vertex
# ambient/near-lantern color, UV0; full collision remains a separate file.
FACE=[((1,0,0),(0,1,0),(0,0,1)),((-1,0,0),(0,-1,0),(0,0,1)),((0,1,0),(-1,0,0),(0,0,1)),((0,-1,0),(1,0,0),(0,0,1)),((0,0,1),(1,0,0),(0,1,0)),((0,0,-1),(1,0,0),(0,-1,0))]
def mesh_data(parts,lamps):
    pos=[];nor=[];uv=[];col=[];idx=[]
    for b in parts:
        c=b['c'];s=b['s'];mat=b['mat']
        if 'faces' in b:
            for face in b['faces']:
                a=np.array(face[0]);u=np.array(face[1])-a;u/=np.linalg.norm(u)
                normal=np.cross(np.array(face[1])-a,np.array(face[2])-a);normal/=np.linalg.norm(normal);v=np.cross(normal,u)
                base=len(pos)//3
                for p in face:
                    pos.extend([p[0],p[2],-p[1]]);nor.extend([normal[0],normal[2],-normal[1]])
                    uv.extend([float(np.dot(np.array(p)-a,u)),float(np.dot(np.array(p)-a,v))])
                    gain=.68+.18*max(0,normal[2])+.1*max(0,normal[0])+sum(.38/(1+sum((p[i]-l[i])**2 for i in range(3))) for l in lamps)
                    col.extend([min(1,gain)]*3)
                for j in range(1,len(face)-1):idx.extend([base,base+j,base+j+1])
            continue
        for normal,u,v in FACE:
            base=len(pos)//3
            for a,d in [(-1,-1),(1,-1),(1,1),(-1,1)]:
                p=[c[i]+s[i]/2*(normal[i]+a*u[i]+d*v[i]) for i in range(3)]
                pos.extend([p[0],p[2],-p[1]]);nor.extend([normal[0],normal[2],-normal[1]])
                uv.extend([(a+1)/2*sum(abs(u[i])*s[i] for i in range(3)),(d+1)/2*sum(abs(v[i])*s[i] for i in range(3))])
                gain=.68+.18*max(0,normal[2])+.10*max(0,normal[0])
                gain+=sum(.38/(1+sum((p[i]-l[i])**2 for i in range(3))) for l in lamps)
                col.extend([min(1,gain)]*3)
            idx.extend([base,base+1,base+2,base,base+2,base+3])
    return pos,nor,uv,col,idx
def make_textures():
    dst=OUT/'shared';dst.mkdir(parents=True,exist_ok=True)
    x,y=np.meshgrid(np.arange(128)*2*np.pi/128,np.arange(128)*2*np.pi/128)
    output={}
    for mat in ['rock','stone','floor','wood','beam','iron','cloth','plaster','water','crystal']:
        grain=np.sin(x*9+y*3)+.55*np.sin(x*19-y*11)+.4*np.cos(y*17+x*7)
        if mat in ('wood','beam'):grain=1.6*np.sin(y*15+.3*np.sin(x*4))+.5*np.cos(y*31+x)
        if mat in ('rock','stone','floor'):grain-=2*(np.cos(y*4)>.96)+1.4*(np.cos(x*3+np.floor((y+.1)*4/(2*np.pi))*np.pi)>.985)
        if mat=='iron':grain*=.55
        img=np.uint8(np.clip(226+grain*14,120,255));im=Image.fromarray(np.repeat(img[:,:,None],3,axis=2))
        buf=io.BytesIO();im.save(buf,format='PNG',optimize=True);data=buf.getvalue();name='grain-'+sha(data)[:12]+'.png'
        if not (dst/name).exists():(dst/name).write_bytes(data)
        output[mat]={'uri':'../shared/'+name,'sha256':sha(data),'bytes':len(data)}
    return output
def glb(parts,lamps,texture_files=None):
    blob=bytearray();views=[];access=[];prims=[];mats=[];images=[];textures=[];triangles=0
    def add(data,typ,components,target):
        offset=len(blob);raw=struct.pack('<'+('f' if typ==5126 else 'I')*len(data),*data);blob.extend(raw)
        views.append(dict(buffer=0,byteOffset=offset,byteLength=len(raw),target=target))
        ac=dict(bufferView=len(views)-1,componentType=typ,count=len(data)//components,type={1:'SCALAR',2:'VEC2',3:'VEC3'}[components])
        if target==34962 and components==3:
            ac['min']=[min(data[i::3]) for i in range(3)];ac['max']=[max(data[i::3]) for i in range(3)]
        access.append(ac);return len(access)-1
    for mat in sorted(set(b['mat'] for b in parts)):
        p,n,u,c,i=mesh_data([b for b in parts if b['mat']==mat],lamps)
        color=PALETTE[mat]
        material=dict(name='uw-underground-'+mat,pbrMetallicRoughness=dict(baseColorFactor=[*color,1],metallicFactor=.25 if mat in ('iron','gold') else 0,roughnessFactor=.9))
        if mat in ('warm','crystal'):material['emissiveFactor']=[x*.35 for x in color]
        if texture_files and mat in texture_files:
            images.append(dict(uri=texture_files[mat]['uri']));textures.append(dict(source=len(images)-1,sampler=0))
            material['pbrMetallicRoughness']['baseColorTexture']=dict(index=len(textures)-1)
        triangles+=len(i)//3
        mats.append(material)
        prims.append(dict(attributes=dict(POSITION=add(p,5126,3,34962),NORMAL=add(n,5126,3,34962),TEXCOORD_0=add(u,5126,2,34962),COLOR_0=add(c,5126,3,34962)),indices=add(i,5125,1,34963),material=len(mats)-1))
    d=dict(asset=dict(version='2.0',generator='UNWRITTEN C offline'),scene=0,scenes=[dict(nodes=[0])],nodes=[dict(mesh=0)],meshes=[dict(primitives=prims)],materials=mats,buffers=[dict(byteLength=len(blob))],bufferViews=views,accessors=access)
    if images:d.update(images=images,textures=textures,samplers=[dict(wrapS=10497,wrapT=10497,magFilter=9729,minFilter=9987)])
    js=json.dumps(d,separators=(',',':')).encode();js+=b' '*((-len(js))%4);blob+=b'\0'*((-len(blob))%4)
    return struct.pack('<4sII',b'glTF',2,12+8+len(js)+8+len(blob))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(blob),b'BIN\0')+blob,len(prims),triangles
def stand(m,p,r=.27,height=1.8):
    # Exact floor slab coverage sampled around capsule circumference; blockers
    # are authored structural primitives independent of either visual LOD.
    e,n,h=p
    # Immutable geometry during the offline path check; reuse authored bounds.
    if not hasattr(m,'_floor_cache') or m._floor_cache[0]!=len(m.parts):
        m._floor_cache=(len(m.parts),[bounds(b) for b in m.parts if b['role']=='floor'],[bounds(b) for b in m.parts if b['role'] in ('blocker','dynamic')])
    floors=m._floor_cache[1]
    if not any(lo[0]-1e-6<=e<=hi[0]+1e-6 and lo[1]-1e-6<=n<=hi[1]+1e-6 and abs(hi[2]-h)<=.18 for lo,hi in floors):return False
    for i in range(12):
        x=e+r*math.cos(i*math.pi/6);y=n+r*math.sin(i*math.pi/6)
        if not any(lo[0]-1e-6<=x<=hi[0]+1e-6 and lo[1]-1e-6<=y<=hi[1]+1e-6 and abs(hi[2]-h)<=.43 for lo,hi in floors):return False
    for lo,hi in m._floor_cache[2]:
        if hi[2]<=h+.025 or lo[2]>=h+height:continue
        if math.hypot(max(lo[0]-e,e-hi[0],0),max(lo[1]-n,n-hi[1],0))<r-1e-6:return False
    return True
def validate(m):
    count=0
    for route in m.routes:
        for a,b in zip(route['points'],route['points'][1:]):
            L=math.dist(a,b);steps=max(1,math.ceil(L/.10))
            for k in range(steps+1):
                t=k/steps;p=[a[i]+(b[i]-a[i])*t for i in range(3)]
                assert stand(m,p),f'{m.name}/{route["id"]} unsupported {p}'
                count+=1
    return count
def preview(m,path):
    # CPU top plan + near-camera perspective painter; only asset inspection.
    im=Image.new('RGB',(900,630),(24,27,31));d=ImageDraw.Draw(im)
    parts=m.parts
    ext=[bounds(b) for b in parts];maxe=max(b[1][0] for b in ext);maxn=max(b[1][1] for b in ext)
    scale=min(820/(maxe+3),550/(maxn+3));org=(40,580)
    for b in parts:
        lo,hi=bounds(b)
        if b['role'] not in ('floor','blocker') or lo[2]>0.03:continue
        rgb=tuple(int(x*255) for x in PALETTE[b['mat']]);d.rectangle((org[0]+lo[0]*scale,org[1]-hi[1]*scale,org[0]+hi[0]*scale,org[1]-lo[1]*scale),fill=rgb)
    for route in m.routes:
        xy=[(org[0]+p[0]*scale,org[1]-p[1]*scale) for p in route['points']];d.line(xy,fill=(240,182,75),width=3)
    d.text((25,18),m.name+' / offline plan and candidate walk routes',fill=(245,240,220));im.save(path)
def near_preview(m,path,eye,target):
    # Actual authored geometry, software z-buffer, no renderer/physics installation.
    W,H=800,480
    origin=np.array(eye,float);forward=np.array(target,float)-origin;forward/=np.linalg.norm(forward)
    right=np.cross(forward,[0,0,1]);right/=np.linalg.norm(right);up=np.cross(right,forward)
    frame=np.array([right,up,forward]);zbuf=np.full((H,W),np.inf);rgb=np.empty((H,W,3),np.uint8);rgb[:]=[19,22,26]
    f=W/(2*math.tan(math.radians(76)/2))
    def clip(poly):
        out=[]
        for a,b in zip(poly,poly[1:]+poly[:1]):
            A=a[2]>=.08;B=b[2]>=.08
            if A:out.append(a)
            if A!=B:out.append(a+(b-a)*((.08-a[2])/(b[2]-a[2])))
        return out
    def triangle(q,color):
        z=q[:,2];x=W/2+f*q[:,0]/z;y=H/2-f*q[:,1]/z
        x0=max(0,int(np.floor(x.min())));x1=min(W-1,int(np.ceil(x.max())));y0=max(0,int(np.floor(y.min())));y1=min(H-1,int(np.ceil(y.max())))
        if x1<x0 or y1<y0:return
        den=(y[1]-y[2])*(x[0]-x[2])+(x[2]-x[1])*(y[0]-y[2])
        if abs(den)<1e-9:return
        X,Y=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5)
        a=((y[1]-y[2])*(X-x[2])+(x[2]-x[1])*(Y-y[2]))/den
        b=((y[2]-y[0])*(X-x[2])+(x[0]-x[2])*(Y-y[2]))/den;c=1-a-b
        depth=1/np.maximum(a/z[0]+b/z[1]+c/z[2],1e-8)
        Z=zbuf[y0:y1+1,x0:x1+1];keep=(a>=0)&(b>=0)&(c>=0)&(depth<Z)
        Z[keep]=depth[keep];rgb[y0:y1+1,x0:x1+1][keep]=color
    for b in m.parts:
        c=np.array(b['c']);s=np.array(b['s']);mat=b['mat']
        if 'faces' in b:
            for face in b['faces']:
                pts=np.array(face);normal=np.cross(pts[1]-pts[0],pts[2]-pts[0]);normal/=np.linalg.norm(normal);center=pts.mean(axis=0)
                if np.dot(normal,origin-center)<=0:continue
                poly=clip([frame@(p-origin) for p in pts])
                gain=.68+.18*max(0,normal[2])+.1*max(0,normal[0])+sum(.38/(1+np.sum((center-l)**2)) for l in m.lamps)
                color=np.uint8(np.clip((np.array(PALETTE[mat])*min(1,gain))**.62*255,0,255))
                for j in range(1,len(poly)-1):triangle(np.array([poly[0],poly[j],poly[j+1]]),color)
            continue
        for normal,u,v in FACE:
            normal=np.array(normal);u=np.array(u);v=np.array(v)
            center=c+s*normal/2
            if np.dot(normal,origin-center)<=0:continue
            points=[frame@(c+s*(normal+a*u+d*v)/2-origin) for a,d in [(-1,-1),(1,-1),(1,1),(-1,1)]]
            poly=clip(points)
            if len(poly)<3:continue
            gain=.68+.18*max(0,normal[2])+.1*max(0,normal[0])+sum(.38/(1+np.sum((center-l)**2)) for l in m.lamps)
            color=np.array(PALETTE[mat])*min(1,gain)
            color=np.uint8(np.clip(color**.62*255,0,255))
            for j in range(1,len(poly)-1):triangle(np.array([poly[0],poly[j],poly[j+1]]),color)
    im=Image.fromarray(rgb);ImageDraw.Draw(im).text((14,14),m.name+' | offline geometry preview',fill=(255,243,218));im.save(path)
def emit(m):
    samples=validate(m)
    dst=OUT/m.name;dst.mkdir(parents=True,exist_ok=True)
    src=SRC/m.name;src.mkdir(parents=True,exist_ok=True)
    texture_files=make_textures() if m.textured else {}
    recipe=dict(source=m.source_file,upstreamRevision=REV,coordinateFrame='local E/N/H metres; not placed',parts=m.parts,rooms=m.rooms,portals=m.portals,anchors=m.anchors,routes=m.routes,lamps=m.lamps,dependencies=m.dependencies,extra=m.extra,textures=texture_files)
    recipe_hash=sha(json.dumps(recipe,sort_keys=True).encode()+pathlib.Path(__file__).read_bytes()+(VENDOR/m.source_file).read_bytes()+(VENDOR/'vki_fam_mine.py').read_bytes()+b''.join((VENDOR/p).read_bytes() for p in m.dependencies))
    cache=dst/'partition.sidecar.json'
    if cache.exists():
        old=json.loads(cache.read_text(encoding='utf-8'))
        if old.get('compileKey')==recipe_hash:
            manifest=json.loads((dst/(m.name+'.chunk.json')).read_text(encoding='utf-8'))
            if all((dst/l['uri']).exists() and sha((dst/l['uri']).read_bytes())==next(x for x in old['stats'] if x['region']==a['assetId'].split('.')[-1])['lod'+str(l['level'])]['sha256'] for a in manifest['assets'] for l in a['visual']['lods']) and all((dst/a['collision']['uri']).exists() for a in manifest['assets']):
                print(m.name,'cache hit',samples,'route samples');return
    dump(src/'recipe.json',recipe)
    assets=[];instances=[];stats=[];chunk='uw.c.underground.'+m.name
    overall=[bounds(b) for b in m.parts];worldbounds=dict(min=[min(b[0][i] for b in overall) for i in range(3)],max=[max(b[1][i] for b in overall) for i in range(3)])
    for r in sorted(set(b['region'] for b in m.parts)):
        parts=[b for b in m.parts if b['region']==r];prefix=r
        ident=chunk+'.'+r;lods=[];s={}
        for level,ps in [(0,parts),(1,[b for b in parts if not b['detail'] or b['role']!='decor'] or parts)]:
            if not ps:continue
            data,materials,triangles=glb(ps,m.lamps,texture_files);key=sha(data)
            name=f'{prefix}-lod{level}-{key[:12]}.glb'
            if level and key==s['lod0']['sha256']:name=lods[0]['uri']
            file=dst/name
            if not file.exists():file.write_bytes(data)
            lods.append(dict(level=level,uri=name));s['lod'+str(level)]=dict(bytes=len(data),triangles=triangles,materials=materials,sha256=key)
        # Relative to chunk manifest directory. Collision is canonical authored volumes.
        # A d4eea5d4 collision parser expects raw render XYZ AABBs,
        # whereas schema bounds and layout are ENH. Convert once here.
        def render_bounds(b):
            lo,hi=bounds(b)
            return dict(min=[lo[0],lo[2],-hi[1]],max=[hi[0],hi[2],-lo[1]])
        coll=dict(schemaVersion=1,assetId=ident,source='C offline independent support primitives; local render XYZ',floors=[render_bounds(b) for b in parts if b['role']=='floor'],colliders=[render_bounds(b) for b in parts if b['role'] in ('blocker','dynamic')])
        dump(dst/(prefix+'.collider.json'),coll)
        bb=[bounds(b) for b in parts];kind=m.extra.get('kinds',{}).get(r,'dynamic-interactive' if r=='door-leaf' else 'fixed-static')
        assets.append(dict(schemaVersion=1,assetId=ident,owner='C',revision=s['lod0']['sha256'][:16],kind=kind,source=dict(path=str((src/'recipe.json').relative_to(ROOT)).replace('\\','/'),licenseId='CC0-1.0+local-original',sourceRevision=REV),visual=dict(lods=lods,materialFamily='uw-underground-stone-wood',bounds=dict(min=[min(b[0][i] for b in bb) for i in range(3)],max=[max(b[1][i] for b in bb) for i in range(3)])),collision=dict(uri=prefix+'.collider.json',supportRequired=bool(coll['floors'])),anchors=[dict(id='hinge',position=m.anchors['hinge'])] if r=='door-leaf' and 'hinge' in m.anchors else [],dependencies=[]))
        instances.append(dict(instanceId=ident+'.i00',assetId=ident,domainId=m.domain,chunkId=chunk,transform=dict(position=[0,0,0],rotation=[0,0,0,1],scale=[1,1,1])))
        stats.append(dict(region=r,**s))
    dump(dst/(m.name+'.chunk.json'),dict(schemaVersion=1,chunkId=chunk,domainId=m.domain,bounds=worldbounds,assets=assets,instances=instances))
    dump(dst/'partition.sidecar.json',dict(placement='unplaced; local coordinates only; legacy anchor reconciliation required',candidateOnly=True,compileKey=recipe_hash,rooms=m.rooms,portals=m.portals,anchors=m.anchors,visualSupportSeparated=True,authority='not mounted',sourceRevision=REV,stats=stats,routeSamples=samples,textureFiles=texture_files,extra=m.extra,lighting='offline vertex ambient + distance-weighted lantern tint; no UV2 lightmap yet'))
    preview(m,src/'plan-preview.png')
    p=m.routes[0]['points'];a=p[0];b=p[1]
    near_preview(m,src/'near-preview.png',[a[0],a[1],a[2]+1.65],[b[0],b[1],b[2]+1.4])
    print(m.name,len(m.parts),'pieces',len(assets),'regions',samples,'route samples',sum(s['lod0']['triangles'] for s in stats),'LOD0 tris',sum(s['lod0']['bytes'] for s in stats),'bytes')
if __name__=='__main__':
    if len(sys.argv)!=2 or sys.argv[1]!='p01':raise SystemExit('usage: underground-build.py p01')
    for m in (mine(),lodge()):emit(m)
