"""Connect the warrior terraces, six dwellings, three shops, wall loop,
and D's two real donor dwellings in one offline candidate. No runtime mount.
"""
from pathlib import Path
import importlib.util,copy,math,json,collections
import numpy as np
import trimesh
def load(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
Z=load('finish','underground-finish.py');F,B,C=Z.F,Z.B,Z.F.C
L=load('link','underground-mine-camp-link.py')
D=load('donor','underground-d-interop.py')
def city():
    m=Z.city();m.name='warrior-terraces-linked'
    # The original standalone preview lamps could stand inside placed
    # dwellings. Relocate to actual courtyards before the combined check.
    m.native=[x for x in m.native if x['tag']!='lamp']
    m.lamps=[p for p in m.lamps if not (p[1]==4 and p[2]==2.3)]
    for e,n in ((16,5),(40,5),(63.5,4.4)):
        F.attach(m,'terrace-1','Prop_Mine_LanternPole',e,n,0,tag='lamp');m.lamps.append([e,n,2.3])
    # Cut two explicit real apertures in the C candidate walls only.
    old=list(m.parts);m.parts=[];cuts=0
    for p in old:
        if p['region']=='city-shell' and p['role']=='blocker' and p['mat']=='rock' and p['c'][1]==48:
            for lo,hi in ((0,18.7),(22.3,66)):m.wall('city-shell',(lo+hi)/2,48,6,hi-lo,.5,8,'rock')
            m.wall('city-shell',20.5,48,10.2,3.6,.5,3.8,'rock');cuts+=1
        elif p['region']=='city-shell' and p['role']=='blocker' and p['c'][0]==66 and p['c'][1]==8:
            for lo,hi in ((0,4.5),(7.5,16)):m.wall('city-shell',66,(lo+hi)/2,0,.48,hi-lo,14,'rock')
            m.wall('city-shell',66,6,3.5,.48,3,10.5,'rock');cuts+=1
        else:m.parts.append(p)
    # Only the new candidate's two original wall pieces were replaced.
    assert cuts==2,cuts
    p=m.routes[0]['points'];mid=p[len(p)//2]
    assert mid==[20.5,45,6],mid
    m.route('upper-to-wall-seam',p[:len(p)//2+1]+[[20.5,47.6,6]]+p[len(p)//2::-1])
    east=[[20.5,.65,0],[20.5,2,0],[24.5,2,0],[24.5,.65,0],[62,.65,0],[62,6,0],[65.6,6,0]]
    m.route('east-to-annex-seam',east+east[-2::-1])
    m.portal('terrace-3','wall-loop',[20.5,48,6],3.6,4.2);m.portal('terrace-1','three-source-annex',[66,6,0],3,3.5)
    m.extra.update(connectedCandidate=True,wallOffsetENH=[5.5,48,6],annexOffsetENH=[66,3,0])
    return m
def points_to_level(city,level):
    p=city.routes[0]['points'];upper=p[:len(p)//2+1]
    if level==0:return [upper[0]]
    end=[20.5,16*level+.6,3*level]
    idx=next(i for i,x in enumerate(upper) if np.allclose(x,end,atol=1e-6))
    return upper[:idx+1]
def audit_steps(full,steps):
    o=[];dirs=[];tags=[]
    for e,n,h in steps:
        for dx in (-.27,0,.27):
            v=F.pc([e+dx,n,h]);o.extend([v+[0,.08,0],v+[0,.03,0]]);dirs.extend([[0,-1,0],[0,1,0]]);tags.extend(['support','headroom'])
    o=np.array(o);dirs=np.array(dirs);d=np.full(len(o),np.inf)
    pts,ids,_=full.ray.intersects_location(o,dirs,multiple_hits=True)
    for p,i in zip(pts,ids):
        t=np.dot(p-o[i],dirs[i])
        if t>=0:d[i]=min(d[i],t)
    bad=[(i,t,float(v)) for i,(v,t) in enumerate(zip(d,tags)) if (abs(v-.08)>.025 if t=='support' else v<1.77)]
    assert not bad,bad
    return len(d)
def main():
    m=city();F.emit(m)
    comb=B.Model('warrior-city-connected','underground/warrior-city','vki_rooms_dwarf.py')
    config=[(m.name,[0,0,0],True,'city')]
    for p in m.extra['layoutPlacements']:config.append((p['assetPack'],p['localOffset'],True,p['instanceId']))
    config.extend([('warrior-wall-loop',[5.5,48,6],True,'wall'),('warrior-three-source-annex',[66,3,0],False,'annex')])
    chunks=[];meshes=[];placements=[];steps=[];routes=[];portals=[]
    for name,off,native,tag in config:
        base,man,recipe,coll=L.load_pack(name,native);chunk=L.positioned_chunk(base,man,tag,off)
        chunks.append(chunk);L.add_collision_model(comb,coll,off,tag)
        assets={a['assetId']:a for a in chunk['assets']}
        for i in chunk['instances']:meshes.append(L.instance_mesh(assets[i['assetId']],i))
        placements.append(dict(pack=name,localOffset=off,instance=tag,chunkId=chunk['chunkId']))
        steps+=L.offset_points(recipe.get('extra',{}).get('stepSamples',[]),off)
        for p in recipe['portals']:
            q=copy.deepcopy(p);q['a']=tag+'/'+p['a'];q['b']=tag+'/'+p['b'];q['point']=L.offset_points([p['point']],off)[0];portals.append(q)
        if tag.startswith('city-'):
            level=round(off[2]/3);start=points_to_level(m,level)
            entry=L.offset_points([recipe['routes'][0]['points'][0]],off)[0]
            approach=start+[[20.5,16*level+2,off[2]],[entry[0],16*level+2,off[2]]]
            interior=L.offset_points(recipe['routes'][0]['points'],off)
            route=approach+interior+approach[::-1]
            comb.route('visit-'+tag,route)
        elif tag=='wall':
            special=C.read(F.SRC/'warrior-wall-loop/special-audit.json')
            p=points_to_level(m,2)+[[20.5,45,6],[20.5,47.6,6]]
            route=p+L.offset_points(special['route']['points'],off)+p[::-1]
            comb.route('wall-two-stair-return',route)
            steps+=L.offset_points([[e,10.6+(i+.5)*.3,(i+1)/6] for e in (4.1,25.9) for i in range(18)],off)
    for p in ([[20.5,.65,0],[20.5,2,0],[24.5,2,0],[24.5,.65,0],[62,.65,0],[62,6,0],[65.6,6,0],[66.7,6,0]],):
        for h in C.read(B.SRC/'warrior-three-source-annex/cross-branch-assembly.json')['homes']:
            goal=[66+h['entry'][0],7.8,0]
            route=p+[[goal[0],6,0],goal]
            comb.route('annex-approach-'+h['id'],route+route[-2::-1])
    # D assets are read from their pinned Git objects; never duplicate them.
    # D donor transforms are render-quaternion records; normalize into A ENH
    # before offering any future manifest. Native support schema remains a
    # separate dependency, not misrepresented as A v1 canonical sidecar.
    donor=C.read(B.SRC/'warrior-three-source-annex/cross-branch-assembly.json')
    donor_rows=[];donor_meshes=[]
    for h in donor['homes']:
        components=[]
        for c in h['components']:
            if 'donorStateBinding' in c:continue
            mesh=D.place(c);mesh.apply_translation([66,0,-3]);meshes.append(mesh);donor_meshes.append(mesh)
            x=copy.deepcopy(c);tr=x['transform'];tr['position']=L.offset_points([tr['position']],[66,3,0])[0]
            q=tr['rotation'];axis=[math.sqrt(.5),math.sqrt(.5),0,0]
            v=trimesh.transformations.quaternion_multiply(axis,[q[3],q[0],q[1],q[2]])
            v=trimesh.transformations.quaternion_multiply(v,[axis[0],-axis[1],0,0])
            tr['rotation']=[float(v[1]),float(v[2]),float(v[3]),float(v[0])]
            # Verify converted A transform against original actual donor mesh.
            test=D.mesh(c['assetId']);back=trimesh.transformations.quaternion_multiply([axis[0],-axis[1],0,0],v)
            back=trimesh.transformations.quaternion_multiply(back,axis)
            mat=trimesh.transformations.quaternion_matrix(back)
            mat[:3,:3]@=np.diag(tr['scale']);mat[:3,3]=F.pc(tr['position'])
            test.apply_transform(mat)
            assert np.allclose(test.bounds,mesh.bounds,atol=1e-5)
            components.append(x)
        donor_rows.append(dict(id=h['id'],components=components,sourceSupport=h['sourceSupport'],sourceOrigin=h['sourceOrigin'],entry=L.offset_points([h['entry']],[66,3,0])[0],doorState='open geometry inspection only; authority unbound'))
    count=B.validate(comb)
    full=trimesh.util.concatenate(meshes)
    # De-duplicate identical flat segments; all actual stair points are
    # separately swept. This avoids repeatedly testing the same main street.
    uniq={}
    for r in comb.routes:
        for a,b in zip(r['points'],r['points'][1:]):
            if abs(a[2]-b[2])>1e-6 or math.dist(a,b)<1e-6:continue
            key=tuple(sorted((tuple(a),tuple(b))))
            if key not in uniq:uniq[key]=dict(id=r['id']+'/'+str(len(uniq)),points=[a,b])
    ray=F.ray_audit(full,list(uniq.values()));stair=audit_steps(full,steps)
    # Real street-to-donor thresholds, original cut + actual stone slab.
    o=[];dirs=[];tags=[]
    for h in donor_rows:
        e,n,_=h['entry']
        for y in np.arange(n-1,n+.65,.1):
            for dx in (-.27,0,.27):
                o.extend([[e+dx,.12,-y],[e+dx,.03,-y]]);dirs.extend([[0,-1,0],[0,1,0]]);tags.extend(['floor','headroom'])
    d=D.hitdist(full,o,dirs)
    assert all(abs(v-.12)<=.06 if t=='floor' else v>=1.77 for t,v in zip(tags,d)),list(zip(tags,d))
    dest=B.SRC/'native-assembly/warrior-city-connected';dest.mkdir(parents=True,exist_ok=True)
    C.dump(dest/'assembly.json',dict(schemaVersion=1,candidateOnly=True,coordinateFrame='local ENH; not placed',placements=placements,chunks=chunks,portals=portals,world=dict(schemaVersion=1,worldId='uw.c.city.connected',domains=[dict(domainId=m.domain,legacyDomainId=m.domain,chunks=[c['chunkId'] for c in chunks])]),externalDonor=dict(commit=donor['donorCommit'],assets=donor['sharedAssets'],homes=donor_rows,required='A/D canonical support adapter; no automatic authority or mount')))
    C.dump(dest/'route-audit.json',dict(pathSamples=count,triangleRayAudit=ray,stairRays=stair,donorThresholdRays=len(d),failed=0,paths=comb.routes,meshTriangles=len(full.faces),CPlacements=len(config),donorHomes=2,donorBinaryCopied=False,scope='native C + pinned D actual mesh geometry, local candidate'))
    C.dump(dest/'placement-support.json',dict(schemaVersion=1,assetId='uw.c.city.connected',source='transformed C independent support only; D source support separate',floors=[C.box(*B.bounds(p)) for p in comb.parts if p['role']=='floor'],colliders=[C.box(*B.bounds(p)) for p in comb.parts if p['role']=='blocker']))
    print('CITY CONNECTED',count,ray['rays'],stair,len(d),len(full.faces),len(config),flush=True)
if __name__=='__main__':main()
