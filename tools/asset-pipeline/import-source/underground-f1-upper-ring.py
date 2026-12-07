"""Replace only the wall-walk asset; retain all other selected city instances."""
from pathlib import Path
import importlib.util,copy,json,math
import numpy as np
import trimesh
s=importlib.util.spec_from_file_location('interiors',Path(__file__).with_name('underground-f1-interiors.py'))
Q=importlib.util.module_from_spec(s);s.loader.exec_module(Q)
R,F,B,C,L,BASE,reg=Q.R,Q.F,Q.B,Q.C,Q.L,Q.BASE,Q.reg
old='warrior-wall-loop';base='uw.c.connected.wall';omit='uw.c.native-fusion.warrior-wall-loop.shell.walkway'
_,_,recipe,_=L.load_pack(old,True)
m=B.Model('f1-upper-wall-loop','underground/warrior-city','vki_rooms_dwarf.py');m.native=[]
# Preserve north walkway and existing two stair entrances; only cut two
# openings in the middle south rail, then join new H=3 gallery strips.
for p in recipe['parts']:
    if p['region']!='walkway':continue
    if p['role']=='blocker' and p['c']==[15.0,16.05,3.55]:
        assert p['s']==[19.6,.2,1.1]
        for a,b in ((5.2,6.5),(9.1,20.9),(23.5,24.8)):m.wall('walkway',(a+b)/2,16.05,3,b-a,.2,1.1,'stone')
    else:m.parts.append(copy.deepcopy(p))
m.slab('new-gallery',6.5,23.5,7.5,10.1,3,'stone',.3)
for a,b in ((6.5,9.1),(20.9,23.5)):m.slab('new-gallery',a,b,10.1,16,3,'stone',.3)
# Rail guards around outside and inside edges, all physically solid.
for e in (6.6,23.4):m.wall('gallery-rails',e,11.75,3,.2,8.5,1.1,'stone')
for e in (9.0,21.0):m.wall('gallery-rails',e,13.05,3,.2,5.9,1.1,'stone')
m.wall('gallery-rails',15,7.6,3,16.6,.2,1.1,'stone')
m.wall('gallery-rails',15,10,3,11.8,.2,1.1,'stone')
for e in (6.95,23.05):
    for n in (8.2,14.4):
        m.wall('gallery-piers',e,n,0,.48,.48,2.7,'stone')
        m.box('gallery-piers','iron',e,n,2.57,.62,.62,.26,'blocker')
m.room('upper-gallery',[[6.5,7.5,3],[23.5,16,6.99]])
for e in (7.8,22.2):m.portal('upper-gallery','retained-walkway',[e,16,3],2.4,3.8)
m.anchor('upper-ring-lookout',[15,8.8,3])
route=dict(id='upper-wall-full-ring',points=[[4.1,17.6,3],[7.8,17.6,3],[7.8,8.8,3],[22.2,8.8,3],[22.2,17.6,3],[25.9,17.6,3],[4.1,17.6,3]])
m.extra.update(authority='unbound',exclusiveReplacementAsset=omit)
R.emit(m)
# Test the actual old support model with only the old walkway removed.
original=Q.Q.model_from(old);original.parts=[p for p in original.parts if p['region']!='walkway']
comb=F.clone_collision(original);comb.parts.extend(m.parts);comb.routes=recipe['routes']+[route]
samples=B.validate(comb)
oldch,_,_=R.placed_pack(old,[0,0,0]);newch,_,_=R.placed_pack(m.name,[0,0,0])
meshes=[]
for ch in (oldch,newch):
    assets={a['assetId']:a for a in ch['assets']}
    for i in ch['instances']:
        if i['assetId']==omit:continue
        meshes.append(L.instance_mesh(assets[i['assetId']],i))
audit=F.ray_audit(trimesh.util.concatenate(meshes),comb.routes)
manifest=F.OUT/m.name/(m.name+'.chunk.json');man=C.read(manifest);deps={}
for a in man['assets']:
    p=B.ROOT/'public'/a['collision']['uri'].lstrip('/');v=p.with_name(p.stem+'.v2.json')
    raw=C.read(p);raw.update(schemaVersion=2,frame=dict(space='instance-local',axes='THREE'));C.dump(v,raw);a['collision']['uri']=F.public_uri(v)
    deps[F.public_uri(v)]=dict(sha256=C.sha(v.read_bytes()),bytes=v.stat().st_size,kind='S')
    for l in a['visual']['lods']:
        p=B.ROOT/'public'/l['uri'].lstrip('/');deps[l['uri']]=dict(sha256=C.sha(p.read_bytes()),bytes=p.stat().st_size,kind='V')
        gltf,_=C.parse_glb(p.read_bytes())
        for im in gltf.get('images',[]):
            if 'uri' in im:
                t=(p.parent/im['uri']).resolve();assert t.is_file()
                deps[F.public_uri(t)]=dict(sha256=C.sha(t.read_bytes()),bytes=t.stat().st_size,kind='V')
dest=manifest.with_name(m.name+'.f1.chunk.json');C.dump(dest,man)
frame=next(r for r in reg['regions'] if r['domainId']==m.domain)['assemblyToWorld'];rot=np.array(frame['rotation']);shift=np.array(frame['translation']);off=[5.5,48,6];ang=math.atan2(rot[1,0],rot[0,0])
def world(p):return (rot@(np.array(p)+off)+shift).tolist()
C.dump(BASE/'f1-upper-ring.json',dict(candidateOnly=True,mountAllowed=False,baseSha256=C.sha((BASE/'registry-candidate.json').read_bytes()),baseChunk=base,omitAsset=omit,pack=m.name,manifest=dest.relative_to(B.ROOT).as_posix(),manifestSha256=C.sha(dest.read_bytes()),dependencies=deps,domainId=m.domain,assemblyOffset=off,worldOrigin=world([0,0,0]),rotation=[0,0,math.sin(ang/2),math.cos(ang/2)],rooms=m.rooms,portals=m.portals,anchors={k:world(p) for k,p in m.anchors.items()},routes=[dict(id=r['id'],points=[world(p) for p in r['points']]) for r in comb.routes],samples=samples,triangleRays=audit['rays'],lighting='no new bake, unchanged parts retain source lightmaps; new gallery requires local light validation'))
print('UPPER_RING',samples,audit)
