"""Append-only legacy side connection candidates.
Actual old source triangles are clipped ONLY in offline review memory.
No old code or registry changes; no mounting, no new reward/permission.
Four original R30 floors -> R5 local assemblies via rigid ENH transforms."""
from pathlib import Path
import importlib.util,math,copy,sys,collections,json
import numpy as np
import trimesh
from shapely.geometry import box,Polygon,LineString
from shapely.ops import unary_union
from shapely.affinity import affine_transform
s=importlib.util.spec_from_file_location('r3',Path(__file__).with_name('underground-scale-r3.py'));Q=importlib.util.module_from_spec(s);s.loader.exec_module(Q)
R,F,B,C,L=Q.R,Q.F,Q.B,Q.C,Q.R.L
ROOT=B.SRC/'r4';DEST=ROOT/'legacy-bridge';SURVEY=C.read(ROOT/'legacy-survey.json');SIDE=C.read(ROOT/'legacy-side-survey.json')
GROUPS={
 'mine':dict(pack='r4-return-station-rear-linked',newPoint=[18,16,0],side='E',entryFrom=[13,16.6,0],domain='underground/mine',roof=5.6),
 'river':dict(pack='r3-river-west-depot',newPoint=[0,24,0],side='W',entryFrom=[8,24,0],domain='underground/mine-2',roof=6.8),
 'city':dict(pack='r4-city-palace-road',newPoint=[24,0,0],side='S',entryFrom=[24,4,0],domain='underground/warrior-city',roof=12),
 'palace':dict(pack='r3-palace-west-archives',newPoint=[0,24,0],side='W',entryFrom=[8,24,0],domain='underground/palace',roof=8.5)}
def wpoint(p):return np.array([p['east'],p['north'],p['height']],float)
def yaw(a):return np.array([[math.cos(a),-math.sin(a),0],[math.sin(a),math.cos(a),0],[0,0,1.]])
def frame(g):
    if g=='mine':
        ctr=SURVEY['firstControls'];return yaw(SURVEY['first']['yaw']),wpoint(ctr[0]['world'])
    n={'river':'minus140','city':'minus165','palace':'minus190'}[g]
    f=next(x['frame'] for x in SURVEY['frames'] if x['id']==n)
    return yaw(f['yaw']),wpoint(f['worldOffset'])
def transform_poly(poly,rot,off):
    return affine_transform(poly,[rot[0,0],rot[0,1],rot[1,0],rot[1,1],off[0],off[1]])
def occupied():
    out=[]
    for g,rows in SIDE['oldOccupancy'].items():
        rot,off=frame(g);poly=unary_union([box(x['min'][0],x['min'][1],x['max'][0],x['max'][1]) for x in rows])
        # Source room footprint plus conservative allowance for old shell.
        poly=poly.buffer(.8 if g!='city' else .1)
        low=min(x['min'][2] for x in rows)+off[2]-.3;high=max(x['max'][2] for x in rows)+off[2]+.4
        out.append((g,transform_poly(poly,rot,off),low,high))
    f=SURVEY['crystal']['frame'];o=wpoint(f);rot=yaw(f['yaw'])
    # Old crystal source reserve: preserve exact gate and 180x120 authored
    # cavern plus host's [-100,100] / [-12,113] conservative shell envelope.
    out.append(('crystal',transform_poly(box(-100,-12,100,113),rot,o),-95.936,-55.936))
    for l in SURVEY['links']:
        a,b=wpoint(l['start']),wpoint(l['end']);poly=LineString([a[:2],b[:2]]).buffer(2.05,cap_style=2)
        out.append((l['id'],poly,min(a[2],b[2])-.25,max(a[2],b[2])+3.8))
    return out
def open_variant(g,row):
    name=row['pack'];m=Q.model_from(name);m.name='r4-legacy-mouth-'+g
    axis=0 if row['side'] in 'EW' else 1;value=row['newPoint'][axis];centre=row['newPoint'][1-axis]
    tag='shell' if g=='mine' else 'wall-'+row['side']
    wall=next(x for x in m.parts if x['region']==tag and x['role']=='blocker' and abs(x['c'][axis]-value)<.01 and x['s'][1-axis]>3.5)
    lo,hi=B.bounds(wall);m.parts.remove(wall);th=wall['s'][axis];mat=wall['mat'];width=3.4
    for a,b in [(lo[1-axis],centre-width/2),(centre+width/2,hi[1-axis])]:
        if b<=a:continue
        p=[0,0];d=[0,0];p[axis]=value;p[1-axis]=(a+b)/2;d[axis]=th;d[1-axis]=b-a
        m.wall(tag,*p,lo[2],*d,hi[2]-lo[2],mat)
    p=[0,0];d=[0,0];p[axis]=value;p[1-axis]=centre;d[axis]=th;d[1-axis]=width
    m.wall(tag,*p,3.5,*d,hi[2]-3.5,mat)
    m.native=[x for x in m.native if not(x['region']==tag and x['bounds'][0][axis]<value+.45 and x['bounds'][1][axis]>value-.45 and x['bounds'][0][1-axis]<centre+width/2 and x['bounds'][1][1-axis]>centre-width/2)]
    dx,dy=R.DIR[row['side']];dest=[row['newPoint'][0]-dx*.65,row['newPoint'][1]-dy*.65,0]
    path=[row['entryFrom'],dest];m.route('legacy-connector-return',path+path[-2::-1]);m.anchor('legacy-connector',dest);m.portal('room','legacy-connector',row['newPoint'],width,3.5)
    m.extra.update(previousVariant=name,legacyMouthCandidate=True,authority='unbound; old wall stays closed; no new route grant')
    R.emit(m);return m
def connector(group,length):
    # Each segment is at most 36m. Source ENH local +N = outward.
    n=math.ceil(length/36);run=length/n;models=[]
    for i in range(n):
        m=B.Model(f'r4-legacy-bridge-{group}-{i}',GROUPS[group]['domain'],'vki_rooms_mine.py' if group in ('mine','river') else 'vki_rooms_dwarf.py');m.native=[]
        m.slab('floor',-1.7,1.7,0,run,0,'stone')
        for e in (-1.86,1.86):m.wall('walls',e,run/2,0,.32,run,3.5,'rock')
        m.box('roof','rock',0,run/2,3.68,3.72,run,.36,'blocker')
        for t in np.arange(3,run-1.5,6):
            for e in (-1.56,1.56):
                m.box('ribs','beam' if group in ('mine','river') else 'stone',e,t,1.64,.26,.30,3.28,'blocker')
                m.box('ribs','iron',e,t,.4,.30,.35,.1,'blocker')
            m.box('ribs','wood' if group in ('mine','river') else 'stone',0,t,3.39,3.4,.32,.22,'blocker')
            m.lamp('lamps',1.3,t,2.55)
        m.room('walk',[[-1.7,0,0],[1.7,run,3.5]])
        m.anchor('in',[0,.65,0]);m.anchor('out',[0,run-.65,0])
        m.route('walk-return',[[0,.65,0],[0,run-.65,0],[0,.65,0]])
        m.portal('in','walk',[0,0,0],3.4,3.5);m.portal('walk','out',[0,run,0],3.4,3.5)
        m.extra.update(legacyBridgeCandidate=True,authority='unbound',length=run)
        R.emit(m);models.append(m)
    return models
def split(poly,axis,value,sign):
    inside=[];outside=[]
    for a,b in zip(poly,poly[1:]+poly[:1]):
        f=sign*(a[axis]-value);g=sign*(b[axis]-value)
        if f>=-1e-8:inside.append(a)
        else:outside.append(a)
        if (f>1e-8 and g< -1e-8) or (f< -1e-8 and g>1e-8):
            p=a+(b-a)*(f/(f-g));inside.append(p);outside.append(p)
        elif abs(f)<=1e-8:
            if not outside or np.linalg.norm(outside[-1]-a)>1e-8:outside.append(a)
    return inside,outside
def tri_poly(poly):
    return [[poly[0],poly[i],poly[i+1]] for i in range(1,len(poly)-1) if np.linalg.norm(np.cross(poly[i]-poly[0],poly[i+1]-poly[0]))>1e-8]
def cut_old(side):
    p=np.array(side['point']);normal=np.array(side['normal']);axis=0 if abs(normal[0])>.5 else 1;lat=1-axis
    lo=p.copy();hi=p.copy();lo[axis]-=1.1;hi[axis]+=3.6;lo[lat]-=1.7;hi[lat]+=1.7;lo[2]-=.025;hi[2]+=3.5
    # For negative normals wall thickness outside extends toward negative axis.
    if normal[axis]<0:lo[axis]=p[axis]-3.6;hi[axis]=p[axis]+1.1
    old=[];opened=[];cuts=collections.Counter()
    for t in side['near']:
        poly=[np.array(v,float) for v in t['p']]
        if not tri_poly(poly):continue
        old+=tri_poly(poly);n=np.cross(poly[1]-poly[0],poly[2]-poly[0]);n/=np.linalg.norm(n)
        # Retain original footing, ceiling and floor. The river's named
        # masonry wall has horizontal internal block faces; those specific
        # wall faces must also be clipped, not its separate dry-bypass-floor.
        river_wall=side['group']=='river' and t['source'].startswith('bypass-east/wall/')
        if abs(n[2])>.25 and not river_wall:opened+=tri_poly(poly);continue
        if side['group']=='river' and not river_wall:opened+=tri_poly(poly);continue
        if any(max(x[k] for x in poly)<lo[k] or min(x[k] for x in poly)>hi[k] for k in range(3)):
            opened+=tri_poly(poly);continue
        pieces=[];inside=poly
        for k in range(3):
            for v,sign in [(lo[k],1),(hi[k],-1)]:
                if len(inside)<3:break
                inside,out=split(inside,k,v,sign);pieces+=tri_poly(out)
        if tri_poly(inside):cuts[t['source']]+=1;opened+=pieces
        else:opened+=tri_poly(poly)
    assert cuts,(side['group'],'no old wall was actually cut')
    def mesh(t):
        v=np.array([F.pc(p) for a in t for p in a]);return trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3),process=False)
    return mesh(old),mesh(opened),dict(min=lo.tolist(),max=hi.tolist(),affectedSourceTriangles=dict(cuts))
def actual_mesh(name):
    man=C.read(F.OUT/name/(name+'.chunk.json'));assets={a['assetId']:a for a in man['assets']}
    return trimesh.util.concatenate([L.instance_mesh(assets[i['assetId']],i) for i in man['instances'] if assets[i['assetId']]['kind']!='continuous-visual'])
def rotate_render(mesh,rot,off):
    # Convert ENH rigid transform into Three render XYZ.
    A=np.array([[1,0,0],[0,0,1],[0,-1,0.]])
    m=np.eye(4);m[:3,:3]=A@rot@A.T;m[:3,3]=A@off
    return mesh.copy().apply_transform(m)
def hitcount(mesh,points,normal):
    o=np.array([F.pc(p) for p in points]);d=np.array([F.pc(normal) for _ in points]);v,ids,_=mesh.ray.intersects_location(o,d,multiple_hits=True)
    return len(set(i for p,i in zip(v,ids) if 0<=np.dot(p-o[i],d[i])<5))
def build(g,oc):
    row=GROUPS[g];side=next(x for x in SIDE['sides'] if x['group']==g);assert all(x['accepted'] for x in side['samples'])
    oldp=np.array(side['point']);normal=np.array(side['normal']);rot,off=frame(g)
    selected=C.read(R.ROOT/(g+'-r5')/'assembly.json');pl=next(x for x in selected['placements'] if x['pack']==row['pack']);po=np.array(pl.get('offsetENH',pl.get('localOffset')))
    newp=po+np.array(row['newPoint']);chosen=None;attempts=[]
    for length in (12,18,24,36,48,60,72,96,120):
        t=oldp+normal*length-newp;origin=rot@t+off
        conflicts=[]
        for ch in selected['chunks']:
            b=ch['bounds'];poly=transform_poly(box(b['min'][0],b['min'][1],b['max'][0],b['max'][1]),rot,origin)
            low=b['min'][2]+origin[2];high=b['max'][2]+origin[2]
            for name,res,lo,hi in oc:
                if min(high,hi)-max(low,lo)<=.01:continue
                area=poly.intersection(res).area
                if area>.01:conflicts.append(dict(chunk=ch['chunkId'],oldReserve=name,area=area,heightOverlap=min(high,hi)-max(low,lo)))
        path=LineString([(rot@oldp+off)[:2],(rot@(oldp+normal*length)+off)[:2]]).buffer(1.98,cap_style=2)
        floor=oldp[2]+off[2]
        for name,res,lo,hi in oc:
            if name==g or min(floor+3.86,hi)-max(floor-.22,lo)<=.01:continue
            area=path.intersection(res).area
            if area>.01:conflicts.append(dict(chunk='bridge',oldReserve=name,area=area,heightOverlap=min(floor+3.86,hi)-max(floor-.22,lo)))
        attempts.append(dict(length=length,conflicts=conflicts))
        if not conflicts:chosen=(length,t,origin);break
    if chosen is None:
        C.dump(DEST/(g+'-rejected.json'),dict(candidateOnly=True,attempts=attempts,authority='unbound',reason='old protected reserve overlap; no mount'))
        print('LEGACY_BRIDGE_REJECTED',g,len(attempts),flush=True);return
    length,t,origin=chosen;m=open_variant(g,row);models=connector(g,length)
    old,opened,cut=cut_old(side)
    # +N goes outward, +E is perpendicular, orientation preserves ENH.
    theta=math.atan2(-normal[0],normal[1]);rr=yaw(theta)
    assert np.allclose(rr[:,1],normal)
    bridge=[];run=length/len(models);segments=[]
    for i,model in enumerate(models):
        o=oldp+normal*(i*run);bridge.append(rotate_render(actual_mesh(model.name),rr,o))
        segments.append(dict(pack=model.name,localToOld=dict(rotation=rr.tolist(),translation=o.tolist()),world=dict(rotation=(rot@rr).tolist(),translation=(rot@o+off).tolist()),support=F.public_uri(F.OUT/model.name/'placement-support.json')))
    newmesh=rotate_render(actual_mesh(m.name),np.eye(3),po+t)
    # Closed original wall must still be real; this is not a teleport.
    points=[oldp-normal*.65+np.array([-normal[1],normal[0],0])*s+[0,0,h] for s in (-.25,0,.25) for h in (.32,.95,1.65)]
    closed=hitcount(old,points,normal);assert closed==len(points),(g,closed)
    full=trimesh.util.concatenate([opened,*bridge,newmesh])
    a=oldp-normal*.65;b=oldp+normal*(length+.65)
    route=dict(id='old-clipped-candidate-to-R5-return',points=[a.tolist(),b.tolist(),a.tolist()])
    ray=F.ray_audit(full,[route])
    assert ray['failed']==0
    # Save actual candidate trimmed source mesh for independent review,
    # not as a replacement game asset. New wall remains closed in old code.
    dest=DEST/g;dest.mkdir(parents=True,exist_ok=True)
    opened.export(dest/'old-wall-cut-review.glb')
    old.export(dest/'old-wall-closed-review.glb')
    oldworld=rot@oldp+off;newworld=rot@(oldp+normal*length)+off
    controls=[dict(local=p,world=(rot@np.array(p)+origin).tolist()) for p in ([0,0,0],[1,0,0],[0,1,0],[0,0,1],newp.tolist())]
    assert np.linalg.norm(np.array(controls[-1]['world'])-newworld)<1e-6
    corners=[]
    for ch in selected['chunks']:
        b=ch['bounds'];corners.extend([rot@np.array([e,n,h])+origin for e in (b['min'][0],b['max'][0]) for n in (b['min'][1],b['max'][1]) for h in (b['min'][2],b['max'][2])])
    prior=next(d for d in SIDE['registeredDomains'] if d['id']==row['domain'])
    o=wpoint(prior['origin']);hi=o+np.array([prior['width'],prior['depth'],prior['height']])
    lo=np.minimum(o,np.floor(np.min(corners,axis=0))-1);up=np.maximum(hi,np.ceil(np.max(corners,axis=0))+1);span=up-lo
    # No registry mutation, signed-local origin migration must be reviewed.
    reg=dict(existing=prior,candidateOrigin=lo.tolist(),candidateSize=span.tolist(),withinUnsignedCm65535=bool(np.max(span)<=655.35),requiresCheckpointReencode=bool(np.any(lo!=o)),authority='unbound; no registry edit')
    C.dump(dest/'adapter.json',dict(candidateOnly=True,authority='unbound',group=g,oldDomain=row['domain'],selection='scale-r2/'+g+'-r5/assembly.json',replacement=dict(chunkId=pl['chunkId'],oldPack=row['pack'],newPack=m.name,localOffset=po.tolist()),localToOld=dict(rotation=np.eye(3).tolist(),translation=t.tolist()),localToWorld=dict(rotation=rot.tolist(),translation=origin.tolist(),controls=controls),oldFoot=oldp.tolist(),oldWorld=oldworld.tolist(),newBoundaryWorld=newworld.tolist(),corridorLength=length,segments=segments,actualOldTriangleCount=len(old.faces),actualClippedTriangleCount=len(opened.faces),cut=cut,closedOriginalRays=closed,oldSideSourceSamples=side['samples'],openTrialRayAudit=ray,returnRoute=route,placementScreen=attempts,worldBounds=dict(min=np.min(corners,axis=0).tolist(),max=np.max(corners,axis=0).tolist()),registryCandidate=reg,limitations='old wall cut only offline; old source geometry outside sampled neighbourhood, dynamic encounters, original transport and actual live loader unverified. Never mount until total-control approval. No new domain or reward.'))
    print('LEGACY_BRIDGE',g,length,len(models),closed,ray['rays'],reg['withinUnsignedCm65535'],flush=True)
if __name__=='__main__':
    oc=occupied()
    for g in sys.argv[1:] or GROUPS:build(g,oc)
