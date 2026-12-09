"""Assemble pinned Town/IRCSS/VKI outputs into portable, offline sky prototypes.
No engine imports. ENH in manifests; glTF remains X=E,Y=H,Z=-N.
"""
from pathlib import Path
import json, shutil, struct, hashlib, math
import numpy as np
import trimesh

ROOT=Path(__file__).resolve().parents[3]
CACHE=ROOT/'.evidence/v4-sources'
GEN=CACHE/'generated-town-fps2'
TOWN=CACHE/'town-medieval'
PART=TOWN/'generator-1/assets/parts'
VKI=CACHE/'vki-props'
SRC=ROOT/'assets-source/world-v4/sky/three-source-v1'
PUB=ROOT/'public/models/world-v4/sky/three-source-v1'
SHA_T='ed90f57534e23cd3a675f2b6c01b8e543501c974'
SHA_I='b49b3c1dca15a57f3696e23c6f3ba8badf1fa6a3'
SHA_V='80e0952f6f2b52dcf292c7fbd32fc2be85f9eb01'
ASSETS={}
STATS={}
def load(p): return json.loads(Path(p).read_text(encoding='utf-8'))
def dump(p,v):
    p=Path(p); p.parent.mkdir(parents=True,exist_ok=True)
    p.write_text(json.dumps(v,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf-8')
def copy(a,b):
    b.parent.mkdir(parents=True,exist_ok=True); shutil.copy2(a,b)
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def enh(p):return [float(p[0]),float(-p[2]),float(p[1])]
def pc(p):return np.array([p[0],p[2],-p[1]],float)
def bounds(mesh):
    lo,hi=mesh.bounds;return {'min':[float(lo[0]),float(-hi[2]),float(lo[1])],'max':[float(hi[0]),float(-lo[2]),float(hi[1])]}
def glb_doc(p):
    buf=p.read_bytes(); magic,version,length=struct.unpack_from('<4sII',buf)
    assert magic==b'glTF' and version==2 and length==len(buf),p
    n,tag=struct.unpack_from('<I4s',buf,12);assert tag==b'JSON'
    return json.loads(buf[20:20+n]),buf[20+n:]
def localize(a,b,origin):
    doc,tail=glb_doc(a)
    # Town exports untransformed roots. Translate exactly once at scene roots.
    ids=set(n for s in doc['scenes'] for n in s.get('nodes',[]))
    for i in ids:
        node=doc['nodes'][i]
        assert 'matrix' not in node and 'rotation' not in node and 'scale' not in node
        node['translation']=(np.array(node.get('translation',[0,0,0]))-pc(origin)).tolist()
    body=json.dumps(doc,separators=(',',':')).encode();body+=b' '*((-len(body))%4)
    b.parent.mkdir(parents=True,exist_ok=True)
    b.write_bytes(struct.pack('<4sII',b'glTF',2,20+len(body)+len(tail))+struct.pack('<I4s',len(body),b'JSON')+body+tail)
def uri(p):return '/'+p.relative_to(ROOT/'public').as_posix()
def srcuri(p):return p.relative_to(ROOT).as_posix()
def asset(id,files,source,rev,license,kind,support,collision,anchors=(),deps=()):
    scene=trimesh.load(files[0],force='scene',process=False)
    b=bounds(scene)
    tris=sum(len(g.faces) for g in scene.geometry.values())
    h=hashlib.sha256(''.join(sha(f) for f in files).encode()).hexdigest()
    ASSETS[id]={'schemaVersion':1,'assetId':id,'owner':'D','revision':h[:16],'kind':kind,
      'source':{'path':source,'licenseId':license,'sourceRevision':rev},
      'visual':{'lods':[{'level':i,'uri':uri(f)} for i,f in enumerate(files)],'materialFamily':'sky-storybook','bounds':b},
      'collision':{'uri':srcuri(collision),'supportRequired':support},
      'anchors':list(anchors),'dependencies':list(deps)}
    STATS[id]={'triangles':tris,'lodBytes':[f.stat().st_size for f in files],'sha256':[sha(f) for f in files],'bounds':b}
    return id
def tr(pos,yaw=0,scale=(1,1,1)):
    return {'position':list(map(float,pos)),'rotation':[0,math.sin(yaw/2),0,math.cos(yaw/2)],'scale':list(map(float,scale))}
def item(asset_id,name,pos,yaw=0,scale=(1,1,1),binding=None):
    v={'assetId':asset_id,'instanceId':name,'transform':tr(pos,yaw,scale)}
    if binding:v['stateBinding']=binding
    return v

for a,name in [(TOWN/'LICENSE','town-MIT.txt'),(CACHE/'ircss/LICENSE','ircss-MIT.txt'),(CACHE/'medieval-village/LICENSE','vki-CC0.txt'),(PART/'LICENSE','ircss-parts-MIT.txt'),(TOWN/'generator-1/assets/houses/LICENSE','ircss-houses-MIT.txt')]:
    copy(a,SRC/'notices'/name)
parts=load(PART/'manifest.json')['parts']
win=next(p for p in parts if p['id']=='window/casement_01')
winpath=PUB/'parts/casement_01.glb';copy(PART/win['file'],winpath)
wincol=SRC/'parts/casement_01.json'
dump(wincol,{'kind':'window','travel':False,'glassCollision':'opening rectangle at mounted plane','source':win})
window=asset('uw.sky.ircss.casement01',[winpath],'IRCSS French Houses / Town preexport window/casement_01',SHA_I,'MIT','repeated-static',False,wincol)
fmap={'Table':'Table_Small','Bench':'Form_150','Chest':'Chest','Crate':'Crate','Barrel':'Barrel','Bed':'Bed_Box'}
props={}
for entry in load(VKI/'index.json'):
    suffix=entry['id'].removeprefix('SM_VKI_Prop_')
    path=PUB/'props'/entry['file'];copy(VKI/entry['file'],path)
    cp=SRC/'props'/f'{suffix}.json';dump(cp,{**entry,'kind':'furniture','collision':'occupied footprint from original dwelling plan'})
    props[suffix]=(asset('uw.sky.vki.'+suffix.lower(),[path],entry['source'],SHA_V,'CC0-1.0','repeated-static',False,cp),entry)
# P2 source catalogue retained; selected distant buildings are not walkable.
hdir=TOWN/'generator-1/assets/houses'
catalog=load(hdir/'manifest.json')
dump(SRC/'ircss-house-catalog.json',catalog)
for name in ['house_00','house_17']:
    path=PUB/'background'/f'{name}.glb';copy(hdir/f'{name}.glb',path)
    cp=SRC/'background'/f'{name}.json';dump(cp,{'kind':'P2','walkable':False,'role':'distant exterior silhouette only'})
    asset('uw.sky.ircss.'+name,[path],'Town generator-1/assets/houses/'+name,SHA_I,'MIT','repeated-static',False,cp)

protos=[]
for row in load(GEN/'index.json'):
    hid=row['id']; name=f'house-{hid}'; g=GEN/name; d=load(g/'dwelling.json'); o=load(g/'openings.json')
    ent=next(x for x in o['openings'] if x['kind']=='Entrance')
    origin=enh(ent['centerPc']);origin[2]=0
    def rel(p,h=0):return [float(p[0]-origin[0]),float(p[1]-origin[1]),float(h)]
    def relpc(p):
        v=enh(p);return [v[0]-origin[0],v[1]-origin[1],v[2]]
    source=SRC/name; target=PUB/name
    for f in ['dwelling.json','building.json','plan.svg','openings.json']:copy(g/f,source/f)
    for f in ['static.glb','lod1.glb']:localize(g/f,target/f,origin)
    floor_data=[]; portals=[]; components=[]; stairs=[]
    for f in d['floors']:
        level=f['level']; h=f['elevation']
        rooms=[{**r,'shape':[rel(p,h) for p in r['shape']]} for r in f['rooms']]
        openings=[{**x,'a':rel(x['a'],h),'b':rel(x['b'],h)} for x in f['openings']]
        walls=[{**x,'a':rel(x['a'],h),'b':rel(x['b'],h)} for x in f['walls']]
        incoming=[]
        for other in d['floors']:
            for s in other['stairs']:
                if s['to_level']==level:incoming.append([rel(p,h) for p in s['footprint']])
        for i,x in enumerate(openings):
            portals.append({'level':level,'opening':i,'kind':x['kind'],'rooms':x['rooms'],'a':x['a'],'b':x['b'],'height':x['height'],'sill':x['sill'],'travel':x['kind']!='Window','visibility':True,'dynamic':x['kind'] in ('Door','Entrance')})
        floor_data.append({'level':level,'elevation':h,'ceilingHeight':f['height'],'outline':[rel(p,h) for p in f['outline']],'floorVoids':incoming,'walls':walls,'openings':openings,'rooms':rooms,'furniture':[{'kind':p['kind'],'room':p['room'],'center':rel(p['pos'],h),'size':p['size'],'yaw':p['rotation']} for p in f['props']]})
        for s in f['stairs']:
            u=np.array(s['up']);u/=np.linalg.norm(u);v=np.array([-u[1],u[0]])
            polygon=np.array(s['footprint']);l0,l1=(polygon@u).min(),(polygon@u).max();s0,s1=(polygon@v).min(),(polygon@v).max()
            rise=next(t['elevation'] for t in d['floors'] if t['level']==s['to_level'])-h;n=round(rise/.17);run=(l1-l0)/n
            treads=[]
            for i in range(n):
                at=h+rise*(i+1)/n
                corners=[rel(u*l+v*w,at) for l,w in [(l0+i*run-.03,s0+.02),(l0+(i+1)*run,s0+.02),(l0+(i+1)*run,s1-.02),(l0+i*run-.03,s1-.02)]]
                treads.append({'height':at,'polygon':corners})
            stairs.append({'fromLevel':level,'toLevel':s['to_level'],'up':u.tolist(),'riser':rise/n,'run':float(run),'clearWidth':float(s1-s0-.04),'treads':treads,'railSide':'positive perpendicular','footprint':[rel(p,h) for p in polygon]})
        for j,p in enumerate(f['props']):
            if p['kind'] not in fmap:continue
            aid,meta=props[fmap[p['kind']]];lo,hi=np.array(meta['blenderBounds']);ext=hi-lo;w,depth=p['size'];yaw=p['rotation']
            if p['kind']=='Bed':sx,sz=depth/ext[0],w/ext[1];yaw+=math.pi/2
            else:sx,sz=w/ext[0],depth/ext[1]
            components.append(item(aid,f'{name}-f{level}-prop{j}',rel(p['pos'],h),yaw,(sx,1,sz)))
    for x in o['openings']:
        if x['kind']!='Window':continue
        pos=relpc(x['centerPc']);yaw=x['yaw'];off=x['wallThickness']/2
        pos[0]+=math.sin(yaw)*off;pos[1]-=math.cos(yaw)*off
        components.append(item(window,f'{name}-f{x["level"]}-window{x["opening"]}',pos,yaw,(x['width']/win['width'],x['height']/win['height'],1)))
    doors=[]
    for x in o['doorLeaves']:
        file=target/x['file'];copy(g/x['file'],file)
        cp=source/(x['file'].replace('.glb','.json'));pos=relpc(x['hingePc'])
        dump(cp,{**x,'hinge':pos,'closedYaw':x['yaw'],'openYaw':x['yaw']+x['openDir']*math.pi/2,'candidateOnly':True})
        aid=asset(f'uw.sky.dwelling.{hid}.{x["file"].removesuffix(".glb")}',[file],'Town mde_mesh::door_leaves',SHA_T,'MIT','dynamic-interactive',False,cp)
        binding=f'sky-v4/{name}/f{x["level"]}/opening{x["opening"]}'
        components.append(item(aid,f'{name}-{x["file"].removesuffix(".glb")}',pos,x['yaw'],binding=binding))
        doors.append({'assetId':aid,'instanceId':components[-1]['instanceId'],'opening':x['opening'],'level':x['level'],'openYaw':x['yaw']+x['openDir']*math.pi/2,'stateBinding':binding})
    sup=source/'support.json'
    dump(sup,{'kind':'dwelling-analytic-support-v1','frame':'ENH metres relative entrance','floors':floor_data,'stairs':stairs,'portals':portals,'dynamicDoors':doors,'wallRule':'wall segments minus source opening spans; windows remain collision; conservative arch lintel','runtimeStatus':'offline only; not mounted'})
    body=asset(f'uw.sky.dwelling.{hid}',[target/'static.glb',target/'lod1.glb'],'Town mde_dwelling + mde_mesh with fps-stair.patch',SHA_T,'MIT','fixed-static',True,sup,[{'id':'entrance','position':[0,0,0]}],sorted({c['assetId'] for c in components}))
    components.insert(0,item(body,name,[0,0,0]))
    proto={'id':name,'sourceLot':hid,'sourceOrigin':origin,'components':components,'support':srcuri(sup),'rooms':row['roomCount'],'storeys':2,'status':'exported-offline','lod1Policy':'body keeps roof/walls/floors/stairs and omits original props; shared props can be independently culled'}
    dump(source/'assembly.json',proto);protos.append(proto)

# Selected adjacent original lots: preserve orientation and spacing, no old-world edits.
pivot=[-10.,82.,0.]; world=[150.,0.,750.]
road=PUB/'street/street.glb';localize(GEN/'street.glb',road,pivot)
street=load(GEN/'street.json')
streetcol=SRC/'street/support.json'
# Separate physical plaza/ground polygon, never visual bounds used as world support.
poly=[[-34,-18,0],[34,-18,0],[34,24,0],[-34,24,0]]
dump(streetcol,{'kind':'draft-flat-podium','polygon':poly,'elevation':0,'streetCenterline':[[p[0]-pivot[0],p[1]-pivot[1],0] for p in street['path']],'width':street['width'],'status':'offline unconnected support; not canonical sky terrain'})
apron=trimesh.creation.box(extents=[68,.35,42]);apron.apply_translation([0,-.175,-3]);apron.visual.face_colors=[127,125,111,255]
apron_path=PUB/'street/podium.glb';apron_path.write_bytes(trimesh.exchange.gltf.export_glb(trimesh.Scene(apron)))
street_asset=asset('uw.sky.street.p01',[road],'Town street 11 seed42; width adjusted 3.5m',SHA_T,'MIT','fixed-static',False,streetcol)
podium_asset=asset('uw.sky.street.podium',[apron_path],'D offline draft podium',SHA_T,'MIT','fixed-static',True,streetcol)
inst=[item(street_asset,'sky-street-p01-road',world),item(podium_asset,'sky-street-p01-podium',world)]
for p in protos:
    if p['sourceLot'] not in [105,106]:continue
    delta=np.array(world)+np.array(p['sourceOrigin'])-np.array(pivot)
    for c in p['components']:
        c=json.loads(json.dumps(c));c['transform']['position']=(delta+np.array(c['transform']['position'])).tolist();inst.append(c)
chunk='sky-v4-street-p01'
used=sorted({c['assetId'] for c in inst})
for c in inst:c.update(domainId='sky',chunkId=chunk)
dump(SRC/'street-p01.chunk.json',{'schemaVersion':1,'chunkId':chunk,'domainId':'sky','bounds':{'min':[112,-25,748],'max':[188,30,768]},'assets':[ASSETS[x] for x in used],'instances':inst})
dump(SRC/'prototypes.json',{'schemaVersion':1,'sourceRevisions':{'town':SHA_T,'ircss':SHA_I,'vki':SHA_V},'assets':list(ASSETS.values()),'dwellings':protos,'streetChunk':'street-p01.chunk.json','status':'offline; not mounted'})
dump(SRC/'asset-stats.json',STATS)
print(json.dumps({'houses':len(protos),'rooms':sum(p['rooms'] for p in protos),'doorLeaves':sum(c.get('stateBinding') is not None for p in protos for c in p['components']),'sharedProps':len(props),'assets':len(ASSETS),'streetInstances':len(inst),'glbBytes':sum(sum(s['lodBytes']) for s in STATS.values())},indent=2))
