"""Two full-length offline depth-link candidates; no old geometry replacement.
Real shallow treads closely follow the original surveyed grade and landings.
The runtime's original analytic slope/permissions are preserved. Local only.
"""
from pathlib import Path
import importlib.util,copy,math
import numpy as np
import trimesh
spec=importlib.util.spec_from_file_location('link',Path(__file__).with_name('underground-mine-camp-link.py'))
L=importlib.util.module_from_spec(spec);spec.loader.exec_module(L)
F,B,C=L.F,L.B,L.C
LINKS=[dict(id='minus140-to-minus165',length=134.,rise=25.,oldStart=-140.,oldEnd=-165.),
       dict(id='minus165-to-minus190',length=120.,rise=22.6,oldStart=-165.,oldEnd=-187.6)]
def module(rec,kind):
    name='depth-'+rec['id']+'-'+kind
    m=B.Model(name,'underground/link/'+rec['id'],'vki_rooms_mine.py');m.native=[]
    run=(rec['length']-4)/200 if kind=='descent' else 2.
    rise=rec['rise']/200 if kind=='descent' else 0.
    count=10 if kind=='descent' else 1;steps=[]
    for i in range(count):
        n=(i+.5)*run;h=-(i+1)*rise
        m.slab('walk',-1.7,1.7,i*run,(i+1)*run,h,'stone',.24)
        for e in (-1.86,1.86):m.wall('walk',e,n,h-.28,.32,run,4.08,'rock')
        m.box('walk','rock',0,n,h+3.70,3.72,run,.40,'blocker')
        steps.append([0,n,h])
    length=count*run
    for n in (length/2,):
        h=-rise*(int(n/run)+1) if rise else 0.
        F.attach(m,'walk','Prop_Mine_Set_Lamp',0,n,h,0,(1.11,1,3.45/2.61),tag='support')
        m.lamps.append([1.1,n,h+2.55])
    m.room('walk',[[-1.7,0,-rise*count],[1.7,length,3.5]])
    m.anchor('in',steps[0]);m.anchor('out',steps[-1])
    p=steps
    m.route('module-walk',p+p[-2::-1] if len(p)>1 else [[0,.4,0],[0,1.6,0],[0,.4,0]])
    # Add actual horizontal sweeps at safe tread centres, not fictitious
    # ramps. Exact up/down support is checked at each original tread.
    if rise:
        m.route('cross-tread',[[0,steps[0][1],steps[0][2]],[.45,steps[0][1],steps[0][2]],[0,steps[0][1],steps[0][2]]])
        m.extra['stepSamples']=steps
    m.portal('in','walk',[0,0,0],3.4,3.5);m.portal('walk','out',[0,length,-rise*count],3.4,3.5)
    m.extra.update(oldSource='town-c-r30-deep-layer-contract.ts',authority='unplaced; no old ramp replacement',profile=dict(run=run,rise=rise,count=count,length=length))
    return m
def run(rec):
    models={kind:module(rec,kind) for kind in ('landing','descent')}
    for m in models.values():F.emit(m)
    n=2.;h=0.;config=[('landing',[0,0,0])]
    for i in range(20):
        config.append(('descent',[0,n,h]));n=2+(i+1)*(rec['length']-4)/20;h=-(i+1)*rec['rise']/20
    config.append(('landing',[0,n,h]))
    assert abs(n+2-rec['length'])<1e-8 and abs(h+rec['rise'])<1e-8
    comb=B.Model('depth-'+rec['id'],'underground/link/'+rec['id'],'vki_rooms_mine.py')
    chunks=[];meshes=[];placements=[];points=[[0,.35,0]]
    for i,(kind,offset) in enumerate(config):
        m=models[kind];base,manifest,recipe,collision=L.load_pack(m.name,True)
        c=L.positioned_chunk(base,manifest,m.name+'-'+str(i),offset)
        chunks.append(c)
        L.add_collision_model(comb,collision,offset,str(i))
        assets={a['assetId']:a for a in c['assets']}
        for inst in c['instances']:meshes.append(L.instance_mesh(assets[inst['assetId']],inst))
        placements.append(dict(pack=m.name,offsetENH=offset,chunkId=c['chunkId'],kind=kind))
        if kind=='descent':points+=L.offset_points(m.extra['stepSamples'],offset)
        elif i==0:points.append([0,1.65,0])
        else:points.extend([[0,n+.35,h],[0,n+1.65,h]])
    comb.route('full-bidirectional-depth-walk',points+points[-2::-1])
    samples=B.validate(comb)
    mesh=trimesh.util.concatenate(meshes)
    # Independent actual triangle rays at each step and both sides.
    o=[];directions=[];tags=[]
    for p in points:
        for dx in (-.27,0,.27):
            v=F.pc([p[0]+dx,p[1],p[2]]);o.extend([v+[0,.08,0],v+[0,.03,0]]);directions.extend([[0,-1,0],[0,1,0]]);tags.extend(['support','headroom'])
    o=np.array(o);directions=np.array(directions);d=np.full(len(o),np.inf)
    pts,ids,_=mesh.ray.intersects_location(o,directions,multiple_hits=True)
    for p,i in zip(pts,ids):
        t=np.dot(p-o[i],directions[i])
        if t>=0:d[i]=min(d[i],t)
    bad=[(i,t,float(v)) for i,(v,t) in enumerate(zip(d,tags)) if (abs(v-.08)>.025 if t=='support' else v<1.77)]
    assert not bad,bad
    # Group five modules per streaming chunk, preserve shared prototype IDs.
    grouped=[];portals=[]
    for i in range(0,len(chunks),5):
        group=chunks[i:i+5];cid='uw.c.depth.'+rec['id']+'.'+str(i//5);assets={a['assetId']:a for c in group for a in c['assets']}
        bounds=dict(min=[min(c['bounds']['min'][k] for c in group) for k in range(3)],max=[max(c['bounds']['max'][k] for c in group) for k in range(3)])
        instances=[]
        for c in group:
            for x in c['instances']:instances.append({**x,'chunkId':cid})
        grouped.append(dict(schemaVersion=1,chunkId=cid,domainId=comb.domain,bounds=bounds,assets=list(assets.values()),instances=instances))
        if i:
            off=config[i][1];portals.append(dict(a=grouped[-2]['chunkId'],b=cid,point=off,width=3.4,height=3.5,authority='unbound'))
    dest=B.SRC/'native-assembly'/('depth-'+rec['id']);dest.mkdir(parents=True,exist_ok=True)
    C.dump(dest/'assembly.json',dict(schemaVersion=1,candidateOnly=True,localProfile=rec,coordinateFrame='local ENH; old world anchor remains surveyed, not mounted',placements=placements,chunks=grouped,portals=portals,world=dict(schemaVersion=1,worldId='uw.c.depth.'+rec['id'],domains=[dict(domainId=comb.domain,legacyDomainId=comb.domain,chunks=[g['chunkId'] for g in grouped])]),authority='unbound, preserve old analytic slope and transfer permissions'))
    C.dump(dest/'placement-support.json',dict(schemaVersion=1,assetId='uw.c.depth.'+rec['id'],source='actual shallow treads and canonical local blockers',floors=[C.box(*B.bounds(p)) for p in comb.parts if p['role']=='floor'],colliders=[C.box(*B.bounds(p)) for p in comb.parts if p['role']=='blocker']))
    C.dump(dest/'route-audit.json',dict(pathSamples=samples,treadRays=len(d),failed=0,treads=200,length=rec['length'],heightDrop=rec['rise'],maxDeviationFromOriginalAnalyticGrade=rec['rise']/200,returnRoute=comb.routes[0],placedTriangles=len(mesh.faces),uniquePrototypes=2,groupedChunks=len(grouped)))
    print(rec['id'],rec['length'],rec['rise'],samples,len(d),len(mesh.faces),len(grouped),flush=True)
if __name__=='__main__':
    for rec in LINKS:run(rec)
