"""C-owned 21 houses: repair semantic open-as-closed mismatch with exact
source leaf geometry, explicit transforms and sampled swept clearance.
Do not write production state, do not replace D donor assets."""
from pathlib import Path
import importlib.util,json,math
import numpy as np,trimesh
s=importlib.util.spec_from_file_location('r3',Path(__file__).with_name('underground-scale-r3.py'))
Q=importlib.util.module_from_spec(s);s.loader.exec_module(Q)
R,F,B,C,L=Q.R,Q.F,Q.B,Q.C,Q.L
s=importlib.util.spec_from_file_location('sweep',Path(__file__).with_name('underground-c6-donor-sweep.py'))
S=importlib.util.module_from_spec(s);s.loader.exec_module(S)
base=B.SRC/'c6-pre';reg=C.read(base/'registry-candidate.json')
city=next(g for g in reg['regions'] if g['group']=='city')
rooms=[c for c in city['rooms'] if (c['pack'].startswith(('r5-warrior-','r5-city-house-')))]
assert len(rooms)==21,len(rooms)
def transform(v,hinge,shift,angle):
    return (v-hinge)@S.yaw_matrix(angle).T+hinge+shift
def rays_hit(mesh,o,d,length):
    result=np.full(len(o),np.inf)
    p,ids,_=mesh.ray.intersects_location(o,d,multiple_hits=True)
    for x,i in zip(p,ids):
        t=np.dot(x-o[i],d[i])
        if t>=-1e-7:result[i]=min(result[i],t)
    return result<=length+1e-7
def model(pack):
    ch,recipe,_=R.placed_pack(pack,[0,0,0]);asset=next(a for a in ch['assets'] if a['assetId'].endswith('.door-leaf'))
    leaf=next(i for i in ch['instances'] if i['assetId']==asset['assetId'])
    leafmesh=L.instance_mesh(asset,leaf);v=S.enh(leafmesh.vertices);faces=leafmesh.faces
    assert np.allclose(leaf['transform']['position'],[0,0,0])
    port=next(p for p in recipe['portals'] if p['kind']=='dynamicDoor')
    hinge=np.array(recipe['anchors']['hinge']);center=np.array(port['point'])
    m=Q.model_from(pack);comb=F.clone_collision(m)
    boxes=[]
    for p in comb.parts:
        if p['region']=='door-leaf' or p['role'] not in ('floor','blocker','dynamic'):continue
        lo,hi=np.array(B.bounds(p));lo+=.002;hi-=.002
        if (hi>lo).all():boxes.append((p['region'],lo,hi))
    defs={a['assetId']:a for a in ch['assets']}
    static=trimesh.util.concatenate([L.instance_mesh(defs[i['assetId']],i) for i in ch['instances'] if i['assetId']!=asset['assetId']])
    # Whole leaf remains original size. Search minimal hinge adjustment only;
    # use inset static boxes and 1-degree mesh SAT; endpoints are physical rays.
    candidates=[]
    for dx in [0,.015,.03,.045,.06,.075,.09]:
        for dy in [0,.02,.04,-.02,-.04,.06,-.06]:
            shift=np.array([dx,dy,0]);collisions=[]
            for deg in [0,-90,-15,-30,-45,-60,-75]:
                tris=transform(v,hinge,shift,math.radians(deg))[faces]
                hits=[g for g,lo,hi in boxes if S.overlaps(tris,lo,hi)]
                if hits:collisions.extend(hits);break
            if not collisions:candidates.append((float(np.linalg.norm(shift)),dx,dy))
    origins=np.array([center+[x,-.65,z] for z in [.12,.5,.9,1.35,1.7] for x in [-.27,-.135,0,.135,.27]])
    dirs=np.repeat([[0,1,0]],len(origins),axis=0)
    static_clear=~rays_hit(trimesh.Trimesh(S.enh(static.vertices),static.faces,process=False),origins,dirs,1.3)
    attempts=[];best=None
    for _,dx,dy in sorted(candidates):
        shift=np.array([dx,dy,0]);hits=[]
        for deg in range(91):
            tris=transform(v,hinge,shift,-math.radians(deg))[faces]
            hh=[g for g,lo,hi in boxes if S.overlaps(tris,lo,hi)]
            if hh:hits.append((deg,hh))
        opened=trimesh.Trimesh(transform(v,hinge,shift,0),faces,process=False)
        closed=trimesh.Trimesh(transform(v,hinge,shift,-math.pi/2),faces,process=False)
        op=~rays_hit(opened,origins,dirs,1.3)&static_clear;cl=rays_hit(closed,origins,dirs,1.3)
        attempts.append(dict(shift=shift.tolist(),colliding=len(hits),open=int(op.sum()),closed=int(cl.sum())))
        if not hits and op.all() and cl.all():
            best=dict(shift=shift.tolist(),closedYaw=-math.pi/2,openYaw=0,checkedAngles=91,closedBlocked=int(cl.sum()),openClear=int(op.sum()),staticClear=int(static_clear.sum()),rayCount=len(origins));break
    return dict(pack=pack,assetId=asset['assetId'],sourceUri=asset['visual']['lods'][0]['uri'],sourceSha256=C.sha((B.ROOT/'public'/asset['visual']['lods'][0]['uri'].lstrip('/')).read_bytes()),hinge=hinge.tolist(),portal=port,originalLeafBoundsENH=[v.min(0).tolist(),v.max(0).tolist()],originalPose='open',best=best,attempts=attempts,staticClear=int(static_clear.sum()),scope='actual original leaf + retained static box SAT + static mesh aperture rays; sampled not continuous')
def main():
    prototypes={p:model(p) for p in sorted({r['pack'] for r in rooms})}
    instances=[]
    for c in rooms:
        rec=prototypes[c['pack']];chunk=next(x for x in reg['registryPayload']['chunks'] if x['chunkId']==c['chunkId'])
        i=next(i for i in chunk['instances'] if i['assetId']==rec['assetId']);t=i['transform'];q=t['rotation']
        rot=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])[:3,:3];theta=2*math.atan2(q[2],q[3])
        h=np.array(rec['hinge']);world_h=(rot@h+np.array(t['position'])).tolist()
        out=dict(chunkId=c['chunkId'],pack=c['pack'],instanceId=i['instanceId'],originalTransform=t,worldOriginalHinge=world_h,rooms=[x['id'] for x in c['rooms']],route=c['routes'][0],enabled=False)
        if rec['best']:
            shift=np.array(rec['best']['shift'])
            for key,angle in [('closed',-math.pi/2),('open',0)]:
                pos=np.array(t['position'])+rot@(h+shift-S.yaw_matrix(angle)@h)
                out[key]=dict(position=pos.tolist(),rotation=[0,0,math.sin((theta+angle)/2),math.cos((theta+angle)/2)],scale=t['scale'])
            out['classification']='functional geometry; candidate closed/open transforms; authority unbound'
        else:out['classification']='requires physical doorway repair'
        instances.append(out)
    donor=C.read(base/'f1-donor-retest.json')
    report=dict(candidateOnly=True,mountAllowed=False,registrySha256=C.sha((base/'registry-candidate.json').read_bytes()),prototypes=list(prototypes.values()),instances=instances,donorHomes=donor['houses'],classification={'C':len(instances),'D':len(donor['houses']),'decorativeOnly':0},scope='23 selected buildings; no source GLB or registry change, original open pose not silently treated as closed')
    print(json.dumps(report,ensure_ascii=False))
if __name__=='__main__':main()
