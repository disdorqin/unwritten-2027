"""Build actual repeated 8-house underground districts for offline capacity
tests. Production city unchanged; no new world registry/loader."""
from pathlib import Path
import importlib.util,copy,math,hashlib,collections
import numpy as np
import trimesh
def load(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
L=load('link','underground-mine-camp-link.py');F,B,C=L.F,L.B,L.C
Z=load('finish','underground-finish.py')
CITY=load('city','underground-city-assembly.py')
WIDTH=60.;DEPTH=32.
def tile():
    m=B.Model('warrior-capacity-street','underground/warrior-city','vki_rooms_dwarf.py');m.native=[]
    m.extra['materialProfile']={'floor':['T_VKI_Flagstone',3.]}
    homes=[]
    for row in (0,1):
        n=16*row;r='street-'+str(row)
        m.slab(r,0,WIDTH,n,n+2,0,'stone')
        m.slab(r,0,WIDTH,n+14,n+16,0,'stone')
        edge=0.;porch=0.
        for col,e in enumerate((6.,20.,34.,48.)):
            m.slab(r,edge,e,n+4,n+14,0,'stone')
            center=e+4
            m.slab(r,porch,center-1.2,n+2,n+4,0,'stone')
            porch=center+1.2;edge=e+8
            homes.append(dict(id='house-'+str(row)+'-'+str(col),offset=[e,n+4,0],entry=[center,n+2.6,0]))
            m.portal(r,homes[-1]['id'],homes[-1]['entry'],1.4,2.25,'dynamicDoor')
        m.slab(r,edge,WIDTH,n+4,n+14,0,'stone')
        m.slab(r,porch,WIDTH,n+2,n+4,0,'stone')
        m.room(r,[[0,n,0],[WIDTH,n+16,9]])
    # Open ends permit adjoining district cells; cave roof and outer walls
    # are real, not support inferred from visible AABB.
    for y in (0,DEPTH):m.wall('outer',WIDTH/2,y,0,WIDTH,.35,9,'rock')
    for e in range(2,60,4):m.box('ceiling','rock',e,16,9.2,4,32,.4,'blocker')
    for n in (8,24):
        for e in (3,17,31,45,58):
            F.attach(m,'street-'+str(int(n/16)),'Prop_Mine_LanternPole',e,n,0,tag='lamp')
            m.lamps.append([e,n,2.3])
    m.anchor('entry',[.65,1,0]);m.anchor('east',[59.35,1,0]);m.anchor('return',[.65,1,0])
    p=[[.65,1,0],[59.35,1,0],[59.35,17,0],[.65,17,0],[.65,1,0]]
    m.route('cell-street-return',p);m.portal('street-0','street-1',[.65,16,0],2,9)
    m.extra.update(homes=homes,candidateOnly=True,scope='capacity benchmark only')
    return m
def tile_proof(m):
    # All eight actual dwellings and the real street are imported once.
    comb=B.Model('capacity-cell','underground/warrior-city','vki_rooms_dwarf.py')
    configs=[(m.name,[0,0,0],'street')]+[('warrior-residence',p['offset'],p['id']) for p in m.extra['homes']]
    meshes=[];chunks=[];steps=[]
    for name,off,tag in configs:
        base,manifest,recipe,collision=L.load_pack(name,True)
        c=L.positioned_chunk(base,manifest,tag,off);chunks.append(c)
        L.add_collision_model(comb,collision,off,tag)
        assets={a['assetId']:a for a in c['assets']}
        for inst in c['instances']:meshes.append(L.instance_mesh(assets[inst['assetId']],inst))
        if tag=='street':comb.routes+=recipe['routes']
        else:
            interior=L.offset_points(recipe['routes'][0]['points'],off)
            e=interior[0][0];n=off[1]-3
            approach=[[.65,1,0],[.65,n,0],[e,n,0]]
            p=approach+interior+approach[::-1]
            comb.route('visit-'+tag,p)
            steps+=L.offset_points(recipe['extra']['stepSamples'],off)
    count=B.validate(comb);mesh=trimesh.util.concatenate(meshes)
    uniq={}
    for r in comb.routes:
        for a,b in zip(r['points'],r['points'][1:]):
            if abs(a[2]-b[2])>1e-6 or math.dist(a,b)<1e-6:continue
            k=tuple(sorted((tuple(a),tuple(b))))
            if k not in uniq:uniq[k]=dict(id=r['id']+'/'+str(len(uniq)),points=[a,b])
    ray=F.ray_audit(mesh,list(uniq.values()));stairs=CITY.audit_steps(mesh,steps)
    # Actual seam check with second independently placed tile geometry.
    other=mesh.copy();other.apply_translation([WIDTH,0,0])
    full=trimesh.util.concatenate([mesh,other])
    seam=[dict(id='cross-cell-return',points=[[58.8,1,0],[61.2,1,0],[58.8,1,0]])]
    seam_audit=F.ray_audit(full,seam)
    seam_model=B.Model('capacity-seam','underground/warrior-city','vki_rooms_dwarf.py')
    seam_model.parts=list(comb.parts)+Z.X.translated(comb,[WIDTH,0,0]);seam_model.routes=seam
    seam_count=B.validate(seam_model)
    return configs,chunks,dict(routeSamples=count,triangleRayAudit=ray,stairs=stairs,seamAudit=seam_audit,seamSamples=seam_count,triangles=len(mesh.faces),houses=8,allRoutes=comb.routes)
def source_uri(uri):return B.ROOT/'public'/uri.lstrip('/')
def asset_cost(chunks):
    resources=set();triangles=0;draws=0;instances=0
    glbs={}
    for chunk in chunks:
        assets={a['assetId']:a for a in chunk['assets']}
        for inst in chunk['instances']:
            a=assets[inst['assetId']];p=source_uri(a['visual']['lods'][0]['uri'])
            instances+=1;resources.add(p)
            if p not in glbs:
                j,_=C.parse_glb(p.read_bytes())
                ps=[v for m in j['meshes'] for v in m['primitives']]
                t=sum(j['accessors'][v['indices']]['count']//3 for v in ps)
                images=[(p.parent/v['uri']).resolve() for v in j.get('images',[])]
                glbs[p]=(t,len(ps),images)
            t,d,images=glbs[p];triangles+=t;draws+=d;resources.update(images)
            resources.add(source_uri(a['collision']['uri']))
    return dict(uniqueResources=len(resources),uniqueBytes=sum(p.stat().st_size for p in resources),instances=instances,triangleInstances=triangles,primitiveInstances=draws,resourceUris=sorted('/'+str(p.relative_to(B.ROOT/'public')).replace('\\','/') for p in resources))
def main():
    m=tile();F.emit(m);configs,prototype,proof=tile_proof(m)
    dest=B.SRC/'native-capacity';C.dump(dest/'cell-proof.json',proof)
    rows=[]
    for homes in (32,64,128):
        cells=homes//8;chunks=[];placements=[];portals=[];cell_records=[]
        for i in range(cells):
            cell_ids=[]
            for name,off,tag in configs:
                base,manifest,recipe,collision=L.load_pack(name,True)
                shift=[off[0]+i*WIDTH,off[1],off[2]]
                cid='cap-'+str(i)+'-'+tag
                c=L.positioned_chunk(base,manifest,cid,shift);chunks.append(c);cell_ids.append(c['chunkId'])
                placements.append(dict(cell=i,pack=name,localOffset=shift,chunkId=c['chunkId']))
            cell_records.append(dict(id=i,bounds=[[i*WIDTH,0,0],[(i+1)*WIDTH,32,9.4]],chunks=cell_ids))
            if i:portals.append(dict(a=i-1,b=i,point=[i*WIDTH,1,0],width=2.,height=9.,authority='unbound'))
        # The same first two cells are the fixed entry request candidate.
        # Real per-instance cost is counted, not inferred from file reuse.
        entry=asset_cost(chunks[:18]);total=asset_cost(chunks)
        last=asset_cost(chunks[-9:])
        # All repeated cells reference exact same verified geometry with
        # translation only. The farthest complete home route is explicit,
        # and every intervening seam is the actual audited cell pair.
        farthest=proof['allRoutes'][-1]['points']
        outpath=dest/str(homes)
        C.dump(outpath/'assembly.json',dict(schemaVersion=1,candidateOnly=True,coordinateFrame='local ENH; isolated capacity fixture not world placement',world=dict(schemaVersion=1,worldId='uw.c.capacity.'+str(homes),domains=[dict(domainId=m.domain,legacyDomainId=m.domain,chunks=[c['chunkId'] for c in chunks])]),chunks=chunks,cells=cell_records,portals=portals,placements=placements,authority='unbound; no production expansion'))
        farpath=[[.65,1,0]]+[[i*WIDTH+.65,1,0] for i in range(1,cells)]+L.offset_points(farthest,[(cells-1)*WIDTH,0,0])
        row=dict(houses=homes,cells=cells,chunks=len(chunks),entry=entry,total=total,lastCell=last,farRoute=farpath+farpath[-2::-1],verifiedSeams=cells-1,proof='same exact cell geometry; each translation and adjoining boundary checked, no runtime or measured FPS')
        C.dump(outpath/'capacity.json',row);rows.append(row)
    assert rows[0]['entry']==rows[1]['entry']==rows[2]['entry']
    C.dump(dest/'summary.json',dict(candidateOnly=True,rows=[{k:v for k,v in r.items() if k not in ('farRoute',)} for r in rows],scope='offline resource/instance accounting; actual requests, residency, FPS await G2'))
    print('CAPACITY',[(r['houses'],r['chunks'],r['entry']['uniqueBytes'],r['entry']['instances'],r['total']['instances'],r['total']['triangleInstances']) for r in rows],flush=True)
if __name__=='__main__':main()
