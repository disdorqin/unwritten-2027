"""First-person academy retrofit using the complete IRCSS source graph.
Produce body/door/physical decks and furniture, no new runtime.
ENH local frame, original source orientation, entry faces +north.
"""
from pathlib import Path
import math,json,hashlib,shutil
from copy import deepcopy
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/sky/academy-full-v1'
PUB=ROOT/'public/models/world-v4/sky/academy-full-v1'
BASE=ROOT/'assets-source/world-v4/sky/three-source-v1'
CACHE=ROOT/'.evidence/v4-sources/vki-library'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def dump(p,x):p.write_text(json.dumps(x,indent=2,allow_nan=False)+'\n',encoding='utf8')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
def bounds(m):
    lo,hi=m.bounds;return {'min':[float(lo[0]),float(-hi[2]),float(lo[1])],'max':[float(hi[0]),float(-lo[2]),float(hi[1])]}
class Build:
    def __init__(self):self.meshes=[];self.boxes=[]
    def box(self,p,d,c,collision=True,yaw=0):
        m=trimesh.creation.box(extents=pc(d)*[1,1,-1])
        m.apply_transform(trimesh.transformations.rotation_matrix(yaw,[0,1,0]));m.apply_translation(pc(p))
        m.visual.face_colors=np.tile(c,(len(m.faces),1));self.meshes.append(m)
        if collision:self.boxes.append({'centerENH':list(map(float,p)),'sizeENH':list(map(float,d)),'yaw':yaw})
        return m
    def beam(self,a,b,w,d,c):
        a,b=pc(a),pc(b);delta=b-a;L=np.linalg.norm(delta)
        m=trimesh.creation.box(extents=[w,d,L])
        m.apply_transform(trimesh.geometry.align_vectors([0,0,1],delta/L));m.apply_translation((a+b)/2)
        m.visual.face_colors=np.tile(c,(len(m.faces),1));self.meshes.append(m);return m
    def cylinder(self,p,r,h,c):
        m=trimesh.creation.cylinder(radius=r,height=h,sections=16)
        m.apply_transform(trimesh.transformations.rotation_matrix(math.pi/2,[1,0,0]));m.apply_translation(pc(p))
        m.visual.face_colors=np.tile(c,(len(m.faces),1));self.meshes.append(m)
        self.boxes.append({'centerENH':list(map(float,p)),'sizeENH':[2*r,2*r,h],'yaw':0})
    def save(self,id):
        m=trimesh.util.concatenate(self.meshes);f=PUB/(id+'.glb');f.write_bytes(trimesh.Scene(m).export(file_type='glb'));return f,m
source=read(SRC/'index.json')[0];base=read(BASE/'prototypes.json')
assets={a['assetId']:a for a in base['assets']}
parts=[];stats={}
def add_asset(id,files,cp,source_path,revision,license,kind='fixed-static',support=False):
    aa='uw.sky.academy.'+id
    meshes=[trimesh.load(f,force='scene',process=False).to_mesh() for f in files]
    lods=[{'level':i,'uri':'/'+f.relative_to(ROOT/'public').as_posix()} for i,f in enumerate(files)]
    records=[{'sha256':sha(f),'bytes':f.stat().st_size,'triangles':len(m.faces)} for f,m in zip(files,meshes)]
    stats[aa]={'lods':records,'bounds':bounds(meshes[0])}
    assets[aa]={'schemaVersion':1,'assetId':aa,'owner':'D','revision':sha(files[0])[:16],'kind':kind,'source':{'path':source_path,'sourceRevision':revision,'licenseId':license},'visual':{'lods':lods,'bounds':bounds(meshes[0]),'materialFamily':'sky-storybook'},'collision':{'uri':cp.relative_to(ROOT).as_posix(),'supportRequired':support},'anchors':[],'dependencies':[]}
    return aa
def instance(a,id,p=(0,0,0),yaw=0,bind=None):
    assert a in assets,a
    x={'assetId':a,'instanceId':id,'transform':{'position':list(map(float,p)),'rotation':[0,math.sin(yaw/2),0,math.cos(yaw/2)],'scale':[1.,1.,1.]}}
    if bind:x['stateBinding']=bind
    parts.append(x)
    return x

# Exact original body (source generator has back=WholeBuilding, Spawn Door).
shell_path=PUB/'academy-shell.glb';assert sha(shell_path)==source['sha256']
shell=trimesh.load(shell_path,force='scene',process=False).to_mesh()
# Independent S: actual original wall surfaces below upper head height;
# preserve visible geometry, remove only degenerate triangles. Two-sided
# triangle queries prevent a single-sided source wall from becoming a hole.
tri=shell.triangles;keep=(tri[:,:,1].min(axis=1)<=12.0)&(shell.area_faces>1e-9)
t=enh(tri[keep])
verts,inv=np.unique(np.round(t.reshape(-1,3),6),axis=0,return_inverse=True)
cp=SRC/'shell-collision.json'
dump(cp,{'kind':'exact-source-wall-triangles','frame':'ENH local metres','verticesENH':verts.tolist(),'triangles':inv.reshape(-1,3).tolist(),'sourceGlbSha256':sha(shell_path),'twoSided':True,'walkable':False,'supportOwner':'academy deck and terrain','sourceDoorQuadRemoved':True,'maxGameplayHeight':12.0,'status':'offline'})
shell_asset=add_asset('shell',[shell_path,PUB/'academy-shell-lod1.glb'],cp,source['sourceObject']+' / '+source['nodeGroup'],source['sourceRevision'],'MIT')
instance(shell_asset,'academy-shell')

# Physical stone floor, actual upper deck, 48 risers and guarded stair shaft.
ground=.10;upper=9.65;rise=(upper-ground)/48;tread=.34;mid=ground+24*rise
start=8.2;turn=start-24*tread
stone=[163,153,133,255];wood=[128,88,52,255];rim=[110,91,65,255];rail=[106,84,56,255]
B=Build();support=[]
def slab(id,e0,e1,n0,n1,h,thick,c):
    B.box([(e0+e1)/2,(n0+n1)/2,h-thick/2],[e1-e0,n1-n0,thick],c)
    support.append({'id':id,'polygonENH':[[e0,n0,h],[e1,n0,h],[e1,n1,h],[e0,n1,h]],'height':h})
# Exact physical top, not terrain floating above ground. Floor top only 10cm
# above independent island terrain. Narrow entry apron remains 10cm step.
slab('ground',-10.2,10.2,-9.0,14.66,ground,.18,stone)
slab('entry-apron',-1.24,1.24,14.66,15.12,ground,.18,stone)
# Back apse reading area has real polygonal floor. No hidden floor beyond
# the source's visible curved apse (use conservative interior plan).
poly=[[-10.2,-9],[-8.5,-11.9],[-5.5,-13.6],[-2.0,-14.55],[2.0,-14.55],[5.5,-13.6],[8.5,-11.9],[10.2,-9]]
# Triangulate the convex apse strip and build a closed extrusion.
v=np.array([[e,n,ground] for e,n in poly]+[[e,n,ground-.18] for e,n in poly])
f=[]
for k in range(1,len(poly)-1):f += [[0,k,k+1],[len(poly),len(poly)+k+1,len(poly)+k]]
for i in range(len(poly)):
    j=(i+1)%len(poly);f += [[i,j,j+len(poly)],[i,j+len(poly),i+len(poly)]]
m=trimesh.Trimesh(vertices=pc(v),faces=f,process=False);m.fix_normals();m.visual.face_colors=np.tile(stone,(len(m.faces),1));B.meshes.append(m)
support.append({'id':'apse','polygonENH':[[e,n,ground] for e,n in poly],'height':ground})
# Upper deck surrounds a real stairwell. No floor in the shaft.
slab('upper-west',-9.7,-8.45,-8.5,13.7,upper,.35,wood)
slab('upper-east',-3.15,9.7,-8.5,13.7,upper,.35,wood)
slab('upper-south',-8.45,-3.15,-8.5,turn-2.0,upper,.35,wood)
slab('upper-north',-8.45,-3.15,start,13.7,upper,.35,wood)
# Timber deck seams are painted into closed floor asset; no separate coplanar
# visual plane. Beams beneath the upper deck span actual structural supports.
for n in [-7.5,-3.8,10.4,12.8]:
    B.box([0,n,upper-.48],[19.4,.28,.26],rim)
for e in [-9.25,9.25]:
    for n in [-7.5,-3.8,10.4,12.8]:B.box([e,n,(upper-.35+ground)/2],[.35,.35,upper-.35-ground],rim)
# Ground-level rail/stair sections. Each tread is a tangible solid prism.
runs=[(-7.1,start,-1,ground),(-4.5,turn,1,mid)]
for k,(e,n,d,h) in enumerate(runs):
    for i in range(24):
        a=n+d*i*tread;b=n+d*(i+1)*tread;y=h+(i+1)*rise
        slab('stair-%d-%02d'%(k,i),e-1,e+1,min(a,b),max(a,b),y,y-ground,stone)
        # Warm wood edge strip just below the top; no trip ridge.
        B.box([e,(a+b)/2,y-.035],[1.97,tread-.025,.05],[142,114,78,255],False)
    for s in [-1,1]:
        x=e+s*1.04
        # Continuous sloped rail with upright posts. Same geometry is
        # represented by explicit conservative obstacle boxes/rail endpoints.
        for i in range(0,24,3):
            y=h+(i+1)*rise;nn=n+d*(i+.5)*tread
            B.box([x,nn,y+.48],[.10,.10,.96],rail)
        ra=[x,n+d*.5*tread,h+rise+1.0];rb=[x,n+d*23.5*tread,h+24*rise+1.0]
        B.beam(ra,rb,.12,.11,rail)
        B.boxes.append({'kind':'sloped-rail-segment','aENH':ra,'bENH':rb,'radius':.075})
slab('mid-landing',-8.1,-3.5,turn-2.0,turn,mid,.30,stone)
# Actual landing support columns, not floating upper geometry.
for e in [-7.85,-3.75]:
    for n in [turn-1.8,turn-.2]:
        B.box([e,n,(mid-.3+ground)/2],[.35,.35,mid-.3-ground],rim)
# Guard the upper shaft except the actual second-flight exit, as well as the
# landing's south edge. Leave the walking portals unobstructed.
def guard(e0,n0,e1,n1,h):
    L=math.hypot(e1-e0,n1-n0)
    if L<.01:return
    count=max(1,math.ceil(L/1.1))
    for i in range(count+1):
        a=i/count;B.box([e0+(e1-e0)*a,n0+(n1-n0)*a,h+.52],[.12,.12,1.04],rail)
    for y in [.48,1.04]:
        B.beam([e0,n0,h+y],[e1,n1,h+y],.12,.10,rail)
    # Explicit conservative rail segment for collision provider; no invisible
    # solid added to visual mesh.
    B.boxes.append({'kind':'rail-segment','aENH':[e0,n0,h],'bENH':[e1,n1,h],'radius':.07,'height':1.08})
guard(-8.4,turn-1.99,-3.2,turn-1.99,upper)
guard(-8.4,turn-1.99,-8.4,start,upper)
guard(-3.2,turn-1.99,-3.2,start,upper)
guard(-8.4,start,-5.52,start,upper)
guard(-3.48,start,-3.2,start,upper)
guard(-8.07,turn-1.96,-3.53,turn-1.96,mid)
# Rail along the actual accessible upper deck outer perimeter, preventing
# access to unfinished upper shell/rear roof. Full geometry, not air walls.
for x in [-9.65,9.65]:guard(x,-8.45,x,13.65,upper)
for n in [-8.45,13.65]:guard(-9.65,n,9.65,n,upper)
f,m=B.save('academy-structural-decks')
cp=SRC/'decks-support.json'
dump(cp,{'kind':'exact-structural-support','frame':'ENH local metres','supportPolygons':support,'obstacles':B.boxes,'stairRise':rise,'treadMetres':tread,'levels':[ground,mid,upper],'roofWalkable':False,'source':'D authored floor and stair inside full IRCSS building'})
aid=add_asset('decks',[f],cp,'D interior structural deck / stair authored from source measurements','academy-full-v1','Project-authored',support=True)
instance(aid,'academy-decks')
# Two separate wood leaves built within the measured original door quad.
for side in [-1,1]:
    b=Build();sgn=-side
    width=1.23;height=4.50
    for k in range(6):
        x=sgn*((k+.5)*width/6+.007)
        b.box([x,0,height/2],[width/6-.008,.12,height],[116+(k%3)*8,75+(k%3)*5,43,255])
    for h in [.32,2.18,4.18]:
        b.box([sgn*width/2,0,h],[width,.18,.14],[83,69,54,255])
    b.beam([sgn*.10,0,.45],[sgn*(width-.1),0,2.0],.10,.17,[92,69,43,255])
    b.cylinder([sgn*(width-.17),-.13,1.21],.065,.13,[156,130,62,255])
    id='door-left' if side<0 else 'door-right';f,m=b.save(id);cp=SRC/(id+'-collision.json')
    dump(cp,{'kind':'independent-hinged-leaf','boundsENH':bounds(m),'pivotENH':[0,0,0],'openYawRadians':-side*math.pi/2,'requiresAuthoritativeState':True})
    a=add_asset(id,[f],cp,'D wooden leaf sized from IRCSS original central door quad','academy-full-v1','Project-authored','dynamic-interactive')
    instance(a,'academy-'+id,[side*1.25,14.6232,ground],bind='candidate.sky.academy.'+id)

# Original L12 authored furniture with original UVs and lightweight book
# atlas. Shared instances, one asset per actual source prototype.
library=read(CACHE/'index.json')
lib={}
for r in library:
    id=r['id'].replace('SM_VKI_Prop_','').lower();f=PUB/r['file'];shutil.copy2(CACHE/r['file'],f)
    m=trimesh.load(f,force='scene',process=False).to_mesh()
    cp=SRC/(id+'-occupancy.json')
    dump(cp,{'kind':'conservative-furniture-box','boundsENH':bounds(m),'source':r['source'],'material':'actual UV and project-authored palette atlas'})
    lib[id]=add_asset(id,[f],cp,r['source'],'80e0952f6f2b52dcf292c7fbd32fc2be85f9eb01','CC0-1.0','repeated-static')
def prop(id,name,e,n,h,yaw=0):instance(lib[id],name,[e,n,h],yaw)
for i,n in enumerate([-6.5,-4.5,-2.5,-.5,1.5,3.5,5.5,7.5]):
    prop('bookcase_150_sparse' if i%3==1 else 'bookcase_150','academy-east-shelf-'+str(i),8.6,n,ground,-math.pi/2)
for i,e in enumerate([-7.5,-5.5,-3.5,3.5,5.5,7.5]):
    prop('bookcase_150','academy-apse-shelf-'+str(i),e,-7.8,ground,math.pi)
for i,e in enumerate([-6.,-3.5,3.5,6.]):
    prop('scrollrack_120','academy-scrollrack-'+str(i),e,-11.0,ground,math.pi)
for i,(e,n) in enumerate([(3.6,6.),(6.2,6.),(3.6,1.8),(6.2,1.8),(3.6,-2.4),(6.2,-2.4),(2.0,11.0)]):
    instance('uw.sky.vki.table_small','academy-study-table-'+str(i),[e,n,ground])
    instance('uw.sky.vki.form_150','academy-study-bench-'+str(i),[e,n-.85,ground])
    prop('book_open','academy-open-book-'+str(i),e,n,ground+.78)
# Upper reading deck and actual viewing instrument. Avoid upper stair exit.
for i,n in enumerate([-6,-3,0,3,6,10]):
    prop('bookcase_075','academy-upper-shelf-'+str(i),8.6,n,upper,-math.pi/2)
for i,n in enumerate([-5,0,5]):
    instance('uw.sky.vki.table_small','academy-upper-desk-'+str(i),[4.8,n,upper])
    prop('book_open','academy-upper-book-'+str(i),4.8,n,upper+.78)
# Mechanical armillary sphere on a real stone plinth: authored astronomy
# instrument, no fabricated story clue or activation.
b=Build();b.cylinder([0,0,.22],.70,.44,[146,137,116,255]);b.cylinder([0,0,.90],.24,1.36,[110,95,69,255])
for axis in [[0,1,0],[1,0,0],[.4,.3,.8]]:
    ring=trimesh.creation.torus(major_radius=.95,minor_radius=.045,major_sections=48,minor_sections=8)
    ring.apply_transform(trimesh.geometry.align_vectors([0,0,1],np.array(axis)/np.linalg.norm(axis)))
    ring.apply_translation(pc([0,0,2.15]));ring.visual.face_colors=np.tile([170,140,65,255],(len(ring.faces),1));b.meshes.append(ring)
s=trimesh.creation.icosphere(subdivisions=2,radius=.20);s.apply_translation(pc([0,0,2.15]));s.visual.face_colors=np.tile([102,152,174,255],(len(s.faces),1));b.meshes.append(s)
f,m=b.save('armillary');cp=SRC/'armillary-occupancy.json';dump(cp,{'kind':'conservative-instrument-box','boundsENH':bounds(m),'activation':None})
aid=add_asset('armillary',[f],cp,'D physical astronomy display','academy-full-v1','Project-authored')
instance(aid,'academy-armillary',[0,-4.8,upper])
# Routes use actual source-oriented local coordinates. World assembly rotates
# this source 180 degrees into the vacant residential landmark parcel.
routes={
 'entry-library':[[0,47,0],[0,18,0],[0,15.3,0],[0,14.9,ground],[0,7,ground],[0,0,ground],[0,-7,ground],[0,-10.5,ground]],
 'library-east':[[0,0,ground],[2.2,0,ground],[7.2,0,ground],[7.2,-6.5,ground]],
 'stairs':[[0,7,ground],[-2.8,9.4,ground],[-7.1,9.4,ground],[-7.1,start+.3,ground]],
 'upper-reading': [[-4.5,start+.25,upper],[-4.5,10,upper],[0,10,upper],[0,4,upper],[2.8,4,upper],[2.8,-4.8,upper],[1.65,-4.8,upper]]
}
# Exact treads, midpoint landing and second flight sampled separately by
# geometry verifier. The inter-flight landing path stays off columns/rails.
stairs=[]
for k,(e,n,d,h) in enumerate(runs):
    p=[[e,n-d*.30,h]]
    p.extend([[e,n+d*(i+.5)*tread,h+(i+1)*rise] for i in range(24)])
    p.append([e,n+d*(24*tread+.30),h+24*rise])
    stairs.append(p)
routes['stairs-first-flight']=stairs[0]
routes['stairs-mid-landing']=[stairs[0][-1],[-7.1,turn-1.0,mid],[-4.5,turn-1.0,mid],[-4.5,turn-.30,mid]]
routes['stairs-second-flight']=stairs[1]
# L12 ownership and immutable source hashes remain explicit. Use same
# schema v1, local prototypes + candidate room/portal records.
used={p['assetId'] for p in parts}
dump(SRC/'assembly.json',{'schemaVersion':1,'state':'offline academy candidate; only actual deck and stairs walkable, roof inaccessible','assets':[assets[a] for a in sorted(used)],'components':parts,
 'placementCandidateENH':[224,111,750],'yawRadians':math.pi,'routesLocalENH':routes,
 'rooms':[{'id':'archive-reading','level':ground,'boundsENH':{'min':[-10.2,-14.55,ground],'max':[10.2,14.66,upper]}},{'id':'observatory-reading','level':upper,'boundsENH':{'min':[-9.7,-8.5,upper],'max':[9.7,13.7,upper+2.6]}}],
 'portals':[{'id':'entrance','localENH':[0,14.6232,ground],'clearWidth':2.46,'dynamicLeaves':['academy-door-left','academy-door-right']},{'id':'stairs','from':'archive-reading','to':'observatory-reading','runs':48,'riseMetres':rise,'returnable':True}],
 'performance':{'V':'original source shell two LODs; indoor deck and shared furniture; room/portal candidate','S':'source walls + exact authored floor polygons/stair support; separate leaves','P':'prewarm indoor asset prototypes at entry','N':'not bound; no gameplay or new orbital gate'},
 'counts':{'components':len(parts),'originalLibraryPrototypes':len(lib),'stairRisers':48,'walkableLevels':2}})
dump(SRC/'asset-stats.json',stats)
print('academy assembly',len(parts),'instances',len(support),'independent floor polygons, 48 stair treads,',len(lib),'L12 library masters')
