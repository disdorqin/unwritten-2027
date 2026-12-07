"""Add physical rooms on retained foundations. No old asset replacement or authority."""
from pathlib import Path
import importlib.util, json, math
import numpy as np
import trimesh
s=importlib.util.spec_from_file_location('r3',Path(__file__).with_name('underground-scale-r3.py'))
Q=importlib.util.module_from_spec(s);s.loader.exec_module(Q)
R,F,B,C,L=Q.R,Q.F,Q.B,Q.C,Q.L
BASE=B.SRC/'c6-pre';reg=C.read(BASE/'registry-candidate.json')
def ship():
    m=B.Model('f1-ship-compartments','underground/palace','vki_rooms_dwarf.py');m.native=[]
    # Split the existing sealed cabin without replacing its deck, shell or gate.
    for n in (33,39):
        for x0,x1 in ((29.24,34.1),(36.9,43.76)):
            m.wall('bulkheads',(x0+x1)/2,n,0,x1-x0,.24,4.15,'iron')
        m.wall('bulkheads',35.5,n,2.7,2.8,.24,1.45,'iron')
        for e in (34,37):
            m.wall('bulkheads',e,n,0,.20,.42,2.7,'beam')
    for n in (29.2,42.8):
        m.box('consoles','iron',35.5,n,.45,2.2,.8,.9,'blocker')
        m.box('consoles','crystal',35.5,n,1.02,1.8,.5,.12,'decor')
        for e in (34.6,36.4):m.box('consoles','gold',e,n,.96,.12,.2,.1,'decor',True)
    m.room('control-room',[[29.24,28.24,0],[43.76,32.88,4.15]])
    m.room('central-hall',[[29.24,33.12,0],[43.76,38.88,4.15]])
    m.room('engineering',[[29.24,39.12,0],[43.76,43.76,4.15]])
    for n,b in [(33,'control-room'),(39,'engineering')]:m.portal('central-hall',b,[35.5,n,0],2.6,2.7)
    for id,p in [('control-inspection',[35.5,31,0]),('engineering-inspection',[35.5,41,0])]:m.anchor(id,p)
    p=[[30.2,36,0],[35.5,36,0],[35.5,31,0],[35.5,36,0],[35.5,41,0],[35.5,36,0],[39.5,36,0],[30.2,36,0]]
    return m,'r5-palace-sealed-ship',[-106,-48,0],[dict(id='sealed-cabin-internal-inspection',points=p)],[[29,36,0]]
def warehouse():
    m=B.Model('f1-west-warehouse-rooms','underground/mine','vki_rooms_mine.py');m.native=[]
    for e in (8,40):
        # Original workroom north/south walls retained. Add front partitions
        # with 4m clear door gap and shelves grounded on original slab.
        for x in (e-4.5,e+4.5):
            for n in (20,28):m.wall('store-partitions',x,n,0,.22,4,3.2,'rock')
            m.wall('store-partitions',x,24,2.7,.22,4,.5,'beam')
        for n in (19.8,28.2):
            for x in (e-2.5,e+2.5):
                for dx in (-.7,.7):
                    for dy in (-.34,.34):m.box('racks','beam',x+dx,n+dy,1.15,.14,.14,2.3,'blocker')
                for h in (.2,1.0,1.8):
                    m.box('racks','wood',x,n,h,1.6,.8,.12,'blocker')
                    m.box('ore-bins','iron',x,n,h+.24,1.15,.58,.36,'blocker')
        m.room('storage-'+str(e),[[e-4.39,18.12,0],[e+4.39,29.88,3.2]])
        for x in (e-4.5,e+4.5):m.portal('base-room','storage-'+str(e),[x,24,0],4,2.7)
        m.anchor('inspection-'+str(e),[e,24,0])
    p=[[24,24,0],[8,24,0],[8,21.5,0],[8,24,0],[24,24,0],[40,24,0],[40,26.5,0],[40,24,0],[24,24,0]]
    return m,'r3-mine-west-warehouse',[-192,-13.5,0],[dict(id='storage-inspection-return',points=p)],[]
def build(config):
    m,old,off,routes,blocked=config
    m.extra.update(candidateOnly=True,authority='unbound',retainedFoundation=old,requiresBase=old)
    R.emit(m) # additive layer, intentionally has no independent walkable floor
    oldch,oldrecipe,oldcoll=R.placed_pack(old,[0,0,0])
    newch,_,newcoll=R.placed_pack(m.name,[0,0,0])
    comb=B.Model('f1-combined',m.domain,m.source_file)
    L.add_collision_model(comb,oldcoll,[0,0,0],'retained')
    L.add_collision_model(comb,newcoll,[0,0,0],'new')
    comb.routes=oldrecipe['routes']+routes
    samples=B.validate(comb)
    meshes=[]
    for ch in (oldch,newch):
        assets={a['assetId']:a for a in ch['assets']}
        for i in ch['instances']:
            a=assets[i['assetId']]
            if a['kind']!='continuous-visual':meshes.append(L.instance_mesh(a,i))
    mesh=trimesh.util.concatenate(meshes)
    ray=F.ray_audit(mesh,comb.routes)
    assert all(not B.stand(comb,p) for p in blocked)
    source=F.OUT/m.name/(m.name+'.chunk.json');man=C.read(source);deps={}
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
    dest=source.with_name(m.name+'.f1.chunk.json');C.dump(dest,man)
    region=next(r for r in reg['regions'] if r['domainId']==m.domain);frame=region['assemblyToWorld'];rot=np.array(frame['rotation']);shift=np.array(frame['translation']);ang=math.atan2(rot[1,0],rot[0,0])
    def world(p):return (rot@(np.array(p)+off)+shift).tolist()
    base=next(p for p in C.read(B.SRC/'scale-r2'/('palace-r5' if m.domain.endswith('palace') else 'mine-r5')/'assembly.json')['placements'] if p['pack']==old)
    return dict(pack=m.name,domainId=m.domain,basePack=old,baseChunk=base['chunkId'],scope='additive; retain base floor and gate; no standalone admission',assemblyOffset=off,worldOrigin=world([0,0,0]),rotation=[0,0,math.sin(ang/2),math.cos(ang/2)],manifest=dest.relative_to(B.ROOT).as_posix(),manifestSha256=C.sha(dest.read_bytes()),dependencies=deps,rooms=m.rooms,portals=m.portals,anchors={k:world(p) for k,p in m.anchors.items()},routes=[dict(id=r['id'],points=[world(p) for p in r['points']]) for r in routes],collisionSamples=samples,triangleRays=ray['rays'],blockedWorld=[world(p) for p in blocked],lighting='retain base bake; new fixtures use existing material and ambient lighting; no new baked UV')
if __name__=='__main__':
    rows=[build(ship()),build(warehouse())]
    C.dump(BASE/'f1-interiors.json',dict(candidateOnly=True,mountAllowed=False,baseSha256=C.sha((BASE/'registry-candidate.json').read_bytes()),overlays=rows))
    print(json.dumps([dict(pack=r['pack'],samples=r['collisionSamples'],rays=r['triangleRays']) for r in rows]))
