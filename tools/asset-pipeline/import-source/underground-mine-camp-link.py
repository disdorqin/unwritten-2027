"""Construct and validate a real connected mine -> camp offline assembly.
Reference existing C pack files, preserve legacy world and permissions.
"""
from pathlib import Path
import importlib.util,copy,json,math,collections,sys
import numpy as np
import trimesh
spec=importlib.util.spec_from_file_location('fusion',Path(__file__).with_name('underground-native-fusion.py'))
F=importlib.util.module_from_spec(spec);spec.loader.exec_module(F)
B,C=F.B,F.C
def connector():
    m=B.Model('mine-camp-link','underground/mine','vki_rooms_mine.py')
    m.slab('passage',0,6,-1.5,1.5,0,'stone')
    for n in (-1.5,1.5):m.wall('passage',3,n,0,6,.27,4.2,'rock')
    for e in (.75,2.25,3.75,5.25):
        m.box('passage','rock',e,0,4.4,1.5,3,.4,'blocker')
        for s in (-1,1):
            F.attach(m,'passage','Rock_Cave_FFOO_'+('A' if s==-1 else 'B'),e,s*1.47,0,0 if s==-1 else 180,(1,.65,1.4),tag='rock-facing')
    for e in (1.5,4.5):
        F.attach(m,'passage','Prop_Mine_Set_Lamp',e,0,0,90,(1.06,1,3.7/2.61),tag='timber')
        m.lamps.append([e,1.1,2.6])
    m.room('passage',[[0,-1.5,0],[6,1.5,4.2]])
    m.anchor('mine-side',[.4,0,0]);m.anchor('camp-side',[5.6,0,0])
    m.portal('mine-seam','passage',[0,0,0],2.7,3.25)
    m.portal('passage','camp-seam',[6,0,0],2.7,3.25)
    m.route('connector-return',[[.4,0,0],[5.6,0,0],[.4,0,0]])
    m.extra={'connection':'mine east local [33,10.5,0] to camp west local [0,5.5,0]','legacyAuthority':'unplaced, no world transfer or new entry authority'}
    return m
def read(p):return C.read(p)
def offset_points(points,off):return [[p[i]+off[i] for i in range(3)] for p in points]
def load_pack(name,native):
    if native:
        base=F.OUT/name;src=F.SRC/name
    else:
        base=B.OUT/name;src=B.SRC/name
    manifest=read(base/(name+'.chunk.json'));recipe=read(src/'recipe.json')
    if native:
        collision=read(base/'placement-support.json')
    else:
        # Union C's original canonical raw XYZ support sidecars.
        collision={'floors':[],'colliders':[]}
        for a in manifest['assets']:
            c=read(base/a['collision']['uri'])
            collision['floors']+=c['floors'];collision['colliders']+=c['colliders']
    return base,manifest,recipe,collision
def normal_uri(base,u):return u if u.startswith('/') else F.public_uri(base/u)
def positioned_chunk(base,m,name,off):
    out=copy.deepcopy(m);out['chunkId']='uw.c.connected.'+name
    for a in out['assets']:
        for l in a['visual']['lods']:l['uri']=normal_uri(base,l['uri'])
        a['collision']['uri']=normal_uri(base,a['collision']['uri'])
    for i in out['instances']:
        i['chunkId']=out['chunkId'];i['instanceId']=out['chunkId']+'.'+i['instanceId']
        i['transform']['position']=offset_points([i['transform']['position']],off)[0]
    out['bounds']={k:offset_points([v],off)[0] for k,v in m['bounds'].items()}
    return out
def add_collision_model(m,collision,off,tag):
    shift=F.pc(off)
    for key,role in [('floors','floor'),('colliders','blocker')]:
        for b in collision[key]:
            lo,hi=np.array(b['min'])+shift,np.array(b['max'])+shift
            # render XYZ -> ENH
            l=[lo[0],-hi[2],lo[1]];h=[hi[0],-lo[2],hi[1]]
            c=[(a+b)/2 for a,b in zip(l,h)];s=[b-a for a,b in zip(l,h)]
            if min(s)>1e-7:m.box(tag,'rock',*c,*s,role)
mesh_cache={}
def instance_mesh(asset,inst):
    p=B.ROOT/'public'/asset['visual']['lods'][0]['uri'].lstrip('/')
    if p not in mesh_cache:mesh_cache[p]=trimesh.load(p,force='scene',process=False).to_mesh()
    mesh=mesh_cache[p].copy();tr=inst['transform'];q=tr['rotation']
    # Candidate ENH quaternion -> render quaternion, qx(-90)*q*qx(+90).
    axis=[math.sqrt(.5),-math.sqrt(.5),0,0]
    y=trimesh.transformations.quaternion_multiply(axis,[q[3],q[0],q[1],q[2]])
    y=trimesh.transformations.quaternion_multiply(y,[axis[0],-axis[1],0,0])
    mat=trimesh.transformations.quaternion_matrix(y);mat[:3,:3]@=np.diag(tr['scale']);mat[:3,3]=F.pc(tr['position'])
    mesh.apply_transform(mat);return mesh
def main(finished=False):
    if not finished:F.emit(connector())
    configs=[('mine-m1',True,[0,0,0]),('mine-camp-link',True,[33,10.5,0]),('camp-campus',finished,[39,5,0])]
    _,_,camp,_=load_pack('camp-campus',finished)
    for p in camp['extra']['layoutPlacements']:
        configs.append((p['assetPack'],finished,offset_points([p['localOffset']],[39,5,0])[0]))
    combined=B.Model('mine-camp-connected','underground/mine','vki_rooms_mine.py')
    chunks=[];meshes=[];placed=[];room_records=[];portals=[]
    for name,native,off in configs:
        base,m,recipe,collision=load_pack(name,native)
        c=positioned_chunk(base,m,name,off);chunks.append(c)
        add_collision_model(combined,collision,off,name)
        # Real triangle scene uses the exact emitted GLBs and transforms;
        # the candidate campus does not duplicate independent house floors.
        assets={a['assetId']:a for a in c['assets']}
        for inst in c['instances']:meshes.append(instance_mesh(assets[inst['assetId']],inst))
        placed.append(dict(pack=name,offsetENH=off,chunkId=c['chunkId'],source='native-fusion' if native else 'P01-P02'))
        for r in recipe['rooms']:
            room_records.append(dict(id=name+'/'+r['id'],bounds=offset_points(r['bounds'],off)))
        for p in recipe['portals']:
            q=copy.deepcopy(p);q['a']=name+'/'+p['a'];q['b']=name+'/'+p['b'];q['point']=offset_points([p['point']],off)[0];portals.append(q)
    # Explicit candidate-only seam portals; no new network/transfer authority.
    portals.extend([dict(a='mine-m1/haul-east',b='mine-camp-link/passage',point=[33,10.5,0],width=2.7,height=3.25,authority='unbound'),
                    dict(a='mine-camp-link/passage',b='camp-campus/street',point=[39,10.5,0],width=2.7,height=3.25,authority='unbound')])
    # Full walk from mine entry through both actual physical seams.
    start=[.6,10.5,0];street=[39.7,10.5,0];p=[start,[32.4,10.5,0],[33.4,10.5,0],[38.6,10.5,0],street]
    combined.route('mine-camp-return',p+p[-2::-1])
    flat_routes=list(combined.routes)
    for name,native,off in configs[3:]:
        _,_,recipe,_=load_pack(name,native)
        interior=offset_points(recipe['routes'][0]['points'],off)
        entry=interior[0]
        # Campus main street is clear up to all independent forecourts.
        approach=p+[[entry[0],10.5,0],entry]
        full=approach+interior[1:]+approach[-2::-1]
        combined.route('mine-to-'+name+'-and-return',full)
        if name=='camp-dormitory':
            # Ground-level real mesh sweep and separate upper stair treads.
            flat=approach+interior[1:4]+interior[2::-1]+approach[-2::-1]
        else:flat=full
        flat_routes.append(dict(id='triangle-mine-to-'+name,points=flat))
    sampled=B.validate(combined)
    fullmesh=trimesh.util.concatenate(meshes)
    ray=F.ray_audit(fullmesh,flat_routes)
    # Independently test actual dormitory stair treads, downward support and
    # upward headroom at both sides and the centre (18 treads, 108 rays).
    dorm=next(x for x in configs if x[0]=='camp-dormitory');off=dorm[2]
    origins=[];dirs=[];tags=[]
    for k in range(18):
        foot=(k+1)/6;n=2+(k+.5)*.3
        for side in (-.27,0,.27):
            p=F.pc([6.75+side+off[0],n+off[1],foot+off[2]])
            origins+=[p+[0,.08,0],p+[0,.03,0]];dirs += [[0,-1,0],[0,1,0]];tags += ['floor','headroom']
    origins=np.array(origins);dirs=np.array(dirs)
    dist=np.full(len(origins),np.inf)
    xyz,ids,_=fullmesh.ray.intersects_location(origins,dirs,multiple_hits=True)
    for p,i in zip(xyz,ids):
        q=np.dot(p-origins[i],dirs[i])
        if q>=0:dist[i]=min(dist[i],q)
    assert all(abs(d-.08)<.025 if t=='floor' else d>=1.77 for t,d in zip(tags,dist)),list(zip(tags,dist))
    dest=B.SRC/'native-assembly'/('mine-camp-finished' if finished else 'mine-camp');dest.mkdir(parents=True,exist_ok=True)
    C.dump(dest/'assembly.json',dict(schemaVersion=1,candidateOnly=True,coordinateFrame='local ENH; NOT old world placement',placements=placed,rooms=room_records,portals=portals,chunks=chunks,world=dict(schemaVersion=1,worldId='uw.c.mine-camp.offline',domains=[dict(domainId='underground/mine',legacyDomainId='underground/mine',chunks=[c['chunkId'] for c in chunks])]),authority='unmounted; existing old first shaft and star stone unmodified'))
    C.dump(dest/'route-audit.json',dict(pathSamples=sampled,triangleRayAudit=ray,dormitoryStairRays=len(dist),dormitoryStairFailures=0,paths=combined.routes,meshTriangles=len(fullmesh.faces),uniqueGlbs=len(mesh_cache),scope='assembled native mine, connector, four independent house prototypes and camp streets; offline only'))
    C.dump(dest/'placement-support.json',dict(schemaVersion=1,assetId='uw.c.mine-camp.offline',source='complete transformed local ENH support in XYZ',floors=[C.box(*B.bounds(p)) for p in combined.parts if p['role']=='floor'],colliders=[C.box(*B.bounds(p)) for p in combined.parts if p['role']=='blocker']))
    print('connected mine-camp',len(chunks),'chunks',sampled,'samples',ray['rays'],'triangle rays',len(dist),'stair rays',len(fullmesh.faces),'placed triangles',flush=True)
if __name__=='__main__':main('--finished' in sys.argv)
