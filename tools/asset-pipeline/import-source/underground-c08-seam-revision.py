"""Separate candidate source cuts + shortest orthogonal frozen-city connector.
No original builder, selected registry or actual old wall is modified.
Generate only C-owned assets and an explicit old-source replacement contract."""
from pathlib import Path
import importlib.util,math,json,collections,sys
import numpy as np
import trimesh
from shapely.geometry import box,Polygon
from shapely.ops import unary_union
s=importlib.util.spec_from_file_location('legacy',Path(__file__).with_name('underground-r4-legacy-bridge.py'));G=importlib.util.module_from_spec(s);s.loader.exec_module(G)
R,F,B,C,L=G.R,G.F,G.B,G.C,G.L
BASE=B.SRC/'c6-pre';palace='--palace' in sys.argv;mine='--mine' in sys.argv;assert not(palace and mine)
prefix='c08-mine-seam' if mine else 'c08-palace-seam' if palace else 'c08-seam';src=BASE/(prefix+'-source.json');data=C.read(src)
if mine:data={'groups':[{'id':'mine',**data}]}
else:assert all(r['triangleCount']==12 for g in data['groups'] for r in g['records'])
def diff(lo,hi,cl,ch):
    lo=np.array(lo);hi=np.array(hi);cl=np.maximum(lo,cl);ch=np.minimum(hi,ch)
    if np.any(ch<=cl):return [(lo,hi)]
    parts=[];a=lo.copy();b=hi.copy()
    for i in range(3):
        if cl[i]-a[i]>1e-6:
            x=b.copy();x[i]=cl[i];parts.append((a.copy(),x))
        if b[i]-ch[i]>1e-6:
            x=a.copy();x[i]=ch[i];parts.append((x,b.copy()))
        a[i]=cl[i];b[i]=ch[i]
    assert abs(sum(np.prod(b-a) for a,b in parts)+np.prod(ch-cl)-np.prod(hi-lo))<1e-6
    return parts
def meshbox(lo,hi):
    lo=np.array(lo);hi=np.array(hi);m=trimesh.creation.box(extents=hi-lo);m.apply_translation((hi+lo)/2)
    # ENH to render XYZ.
    return m.apply_transform(np.array([[1,0,0,0],[0,0,1,0],[0,-1,0,0],[0,0,0,1.]]))
def candidate(name,reused=False):
    p=F.OUT/name/(name+'.chunk.json');man=C.read(p);deps={}
    reg=C.read(BASE/'registry-candidate.json')
    canonical={a['assetId']:a for ch in reg['registryPayload']['chunks'] for a in ch['assets']}
    for k,a in enumerate(man['assets']):
        old=B.ROOT/'public'/a['collision']['uri'].lstrip('/')
        if a['assetId'] in canonical:
            q=canonical[a['assetId']];assert a['visual']==q['visual']
            oldraw=C.read(old);newraw=C.read(B.ROOT/'public'/q['collision']['uri'].lstrip('/'))
            assert oldraw['floors']==newraw['floors'] and oldraw['colliders']==newraw['colliders']
            man['assets'][k]=a=q
        else:
            v2=old.with_name(old.stem+('.c02-v2.json' if mine and reused else '.c08-v2.json' if reused else '.v2.json'))
            c=C.read(old);c.update(schemaVersion=2,frame=dict(space='instance-local',axes='THREE'))
            if mine and reused:
                assert C.read(v2)==c
                a['revision']=C.sha(json.dumps([a['revision'],C.sha(v2.read_bytes())],separators=(',',':')).encode())[:16]
            else:
                C.dump(v2,c);a['revision']=C.sha((a['revision']+C.sha(v2.read_bytes())).encode())[:16]
            a['collision']['uri']=F.public_uri(v2)
        f=B.ROOT/'public'/a['collision']['uri'].lstrip('/');deps[a['collision']['uri']]=dict(kind='S',sha256=C.sha(f.read_bytes()),bytes=f.stat().st_size)
        for lod in a['visual']['lods']:
            f=B.ROOT/'public'/lod['uri'].lstrip('/');deps[lod['uri']]=dict(kind='V',sha256=C.sha(f.read_bytes()),bytes=f.stat().st_size)
            j,_=C.parse_glb(f.read_bytes())
            for im in j.get('images',[]):
                if 'uri' in im:
                    t=(f.parent/im['uri']).resolve();deps[F.public_uri(t)]=dict(kind='V',sha256=C.sha(t.read_bytes()),bytes=t.stat().st_size)
    v=p.with_name(name+('.c08-candidate.chunk.json' if reused else '.candidate.chunk.json'));C.dump(v,man)
    return dict(pack=name,manifest=str(v.relative_to(B.ROOT)).replace('\\','/'),manifestSha256=C.sha(v.read_bytes()),dependencies=deps)
def emit(m):
    F.emit(m);return candidate(m.name)
def cut(g,origin):
    name='c08-'+g['id']+'-source-jamb-r2';domain=G.GROUPS[g['id']]['domain'];m=B.Model(name,domain,'vki_rooms_mine.py' if g['id']=='river' else 'vki_rooms_dwarf.py');m.native=[]
    cl=np.array(g['cut']['min']);ch=np.array(g['cut']['max']);assert all(x['matches']==1 for x in g['selected'])
    closed=[];parts=[]
    for row in g['selected']:
        lo=np.array(row['bounds']['min']);hi=np.array(row['bounds']['max']);closed.append(meshbox(lo,hi))
        mat='gold' if row['material']=='gold' else 'iron' if row['material'] in ('iron','rust') else 'stone' if row['material'] in ('granite','stone') else 'rock'
        fragments=diff(lo,hi,cl,ch)
        for a,b in fragments:
            c=(a+b)/2-origin;m.box('rail-remnants' if '/east-rail/' in row['id'] else 'relief-remnants' if g['id']=='palace' and not row['solid'] else 'jambs',mat,*c,*(b-a),'decor' if g['id']=='palace' and not row['solid'] else 'blocker',tag=row['id'])
        parts.append(dict(sourceId=row['id'],original=row['bounds'],fragments=[dict(min=a.tolist(),max=b.tolist()) for a,b in fragments],solid=row['solid'],retainedOverheadBlocker=bool(g['id']!='palace' or row['solid'])))
    m.extra.update(authority='unbound',oldSourceReplacement=True,oldSourceIds=[x['id'] for x in g['selected']],sourceSha256=C.sha(src.read_bytes()))
    result=emit(m);result.update(oldOrigin=origin.tolist(),sourceReplacement=parts,cut=g['cut'],oldDefaultClosed=True,selectors=g['records'])
    return result,closed,G.rotate_render(G.actual_mesh(name),np.eye(3),origin)
def cut_mine(g,origin):
    # Exact planar wall pairs from canonical triangle array, not invented
    # free-standing collision. Replace complete rectangular face pairs and
    # extrude the residual masonry only 2cm OUTSIDE the old wall plane.
    m=B.Model('c08-mine-source-jamb-r2',G.GROUPS['mine']['domain'],'vki_rooms_mine.py');m.native=[]
    groups=collections.defaultdict(list)
    for t in g['wall']:
        if t['hi'][1]>g['cut']['min'][1] and t['lo'][1]<g['cut']['max'][1]:groups[(t['lo'][1],t['hi'][1],t['lo'][2],t['hi'][2])].append(t)
    replacements=[];selectors=[];closed=[]
    for (n,N,h,H),ts in sorted(groups.items()):
        assert len(ts)==2 and all(t['kind']=='rock' and all(p[0]==-100 for p in t['p']) for t in ts)
        poly=unary_union([Polygon([(p[1],p[2]) for p in t['p']]) for t in ts])
        assert abs(poly.area-(N-n)*(H-h))<1e-6 and poly.symmetric_difference(box(n,h,N,H)).area<1e-6
        lo=np.array([-100.02,n,h]);hi=np.array([-100,N,H])
        fragments=diff(lo,hi,g['cut']['min'],g['cut']['max'])
        for a,b in fragments:
            c=(a+b)/2-origin;m.box('jambs','rock',*c,*(b-a),'blocker')
        selectors.extend(ts);closed.extend(ts)
        replacements.append(dict(sourceTriangleIndices=[t['triangleIndex'] for t in ts],sourceFloatOffsets=[t['sourceFloatOffset'] for t in ts],originalPlaneBounds=dict(min=[-100,n,h],max=[-100,N,H]),fragments=[dict(min=a.tolist(),max=b.tolist()) for a,b in fragments],solid=True))
    assert len(selectors)==12 and len({t['triangleIndex'] for t in selectors})==12
    m.extra.update(authority='unbound',sourceSha256=C.sha(src.read_bytes()),originalWallPlane=-100,outwardThickness=.02,exactSourceTriangleIndices=[t['triangleIndex'] for t in selectors])
    r=emit(m);r.update(oldOrigin=origin.tolist(),sourceReplacement=replacements,cut=g['cut'],oldDefaultClosed=True,selectors=selectors,oldWallPlane=-100,outwardThickness=.02,closedWitnessBoxes=[dict(min=[-100.02,k[0],k[2]],max=[-100,k[1],k[3]]) for k in sorted(groups)])
    return r,[tridata(closed)],G.rotate_render(G.actual_mesh(m.name),np.eye(3),origin)
def city_connector():
    origin=np.array([76.5,30.,0.]);m=B.Model('c08-city-dogleg-r2','underground/warrior-city','vki_rooms_dwarf.py');m.native=[]
    # N30 to N38, E76.5 to E160, N38 to N42. 3.4m clear;
    # slabs are exact nonoverlapping tiles, corners have full coverage.
    tiles=[(-1.7,1.7,0,6.3),(-1.7,1.7,6.3,9.7),(1.7,29,6.3,9.7),(29,57,6.3,9.7),(57,81.8,6.3,9.7),(81.8,85.2,6.3,9.7),(81.8,85.2,9.7,12)]
    poly=unary_union([box(e,x,E,X) for e,E,x,X in tiles]);assert poly.geom_type=='Polygon'
    for k,(e,E,n,N) in enumerate(tiles):
        m.slab('floor-'+str(k),e,E,n,N,0,'stone')
        m.box('roof-'+str(k),'rock',(e+E)/2,(n+N)/2,3.68,E-e,N-n,.36,'blocker')
        m.room('walk-'+str(k),[[e,n,0],[E,N,3.5]])
    # Actual solid side walls only on the exterior of the union.
    ring=list(poly.exterior.coords)
    from shapely.geometry import Point
    edge_normals={}
    for k,(a,b) in enumerate(zip(ring,ring[1:])):
        if abs(a[1]-b[1])<1e-8 and (abs(a[1])<1e-8 or abs(a[1]-12)<1e-8):continue
        d=np.array(b)-a;length=np.linalg.norm(d);mid=(np.array(a)+b)/2;normal=np.array([-d[1],d[0]])/length
        if poly.contains(Point(*(mid+normal*.05))):normal=-normal
        edge_normals[k]=normal
        for j in range(math.ceil(length/28)):
            nn=math.ceil(length/28);p=np.array(a)+d*((j+.5)/nn)+normal*.16
            m.wall('walls-'+str(k)+'-'+str(j),*p,0,length/nn if abs(d[0])>.01 else .32,.32 if abs(d[0])>.01 else length/nn,3.5,'rock')
    # Seal the convex exterior wall corners with real stone; no thin
    # diagonal visual cracks and no material inside the walking polygon.
    for k,p in enumerate(ring[:-1]):
        prev=(k-1)%(len(ring)-1)
        if k not in edge_normals or prev not in edge_normals:continue
        n1,n2=edge_normals[prev],edge_normals[k]
        if abs(float(n1@n2))>.01:continue
        c=np.array(p)+.16*(n1+n2)
        corner=box(c[0]-.16,c[1]-.16,c[0]+.16,c[1]+.16)
        if corner.intersection(poly).area>1e-8:continue
        m.wall('corner-masonry',*c,0,.32,.32,3.5,'rock')
    for e in range(5,82,6):
        m.lamp('lamps',e,6.65,2.8)
        for n in (6.45,9.55):m.box('ribs','stone',e,n,1.6,.28,.30,3.2,'blocker')
    points=[[0,.65,0],[0,8,0],[83.5,8,0],[83.5,11.35,0]]
    m.route('dogleg-return',points+points[-2::-1]);m.anchor('old-in',points[0]);m.anchor('new-out',points[-1]);m.portal('old','walk-0',[0,0,0],3.4,3.5);m.portal('walk-6','new',[83.5,12,0],3.4,3.5)
    for i in range(6):
        a=box(tiles[i][0],tiles[i][2],tiles[i][1],tiles[i][3]);b=box(tiles[i+1][0],tiles[i+1][2],tiles[i+1][1],tiles[i+1][3]);q=a.boundary.intersection(b.boundary);assert q.length>=3.399
        c=q.centroid;m.portal('walk-'+str(i),'walk-'+str(i+1),[c.x,c.y,0],3.4,3.5)
    m.extra.update(authority='unbound',oldOrigin=origin.tolist(),replacementFor='r4-legacy-bridge-city-0',frozenNewAssembly=True)
    # Screen actual corridor outer envelope against every other old domain
    # reserve and all unchanged new-city chunks. Only seam strips allowed.
    from shapely.affinity import translate
    footprint=translate(poly.buffer(.32,join_style=2),xoff=origin[0],yoff=origin[1]);rot,off=G.frame('city');world=G.transform_poly(footprint,rot,off)
    oldConf=[];ownOverlap=0.
    for n,res,lo,hi in G.occupied():
        if n=='city':
            allowedOld=G.transform_poly(box(74.4,29.6,78.6,34.2),rot,off)
            inter=world.intersection(res);ownOverlap=inter.area
            assert inter.difference(allowedOld).area<1e-6,inter.difference(allowedOld).area
            continue
        if min(hi,-161.14)-max(lo,-165.22)<=.01:continue
        area=world.intersection(res).area
        if area>.01:oldConf.append([n,area])
    assert not oldConf,oldConf
    a=C.read(G.DEST/'city'/'adapter.json');new=C.read(R.ROOT/'city-r5'/'assembly.json');trans=np.array(a['localToOld']['translation'])
    conflicts=[];allowed=[]
    for ch in new['chunks']:
        lo=np.array(ch['bounds']['min'])+trans;hi=np.array(ch['bounds']['max'])+trans
        if min(hi[2],3.86)-max(lo[2],-.22)<=.01:continue
        inter=footprint.intersection(box(lo[0],lo[1],hi[0],hi[1]))
        if inter.area>.01:
            if ch['chunkId']==a['replacement']['chunkId'] and inter.difference(box(157.9,41.7,162.1,42.4)).area<1e-6:allowed.append([ch['chunkId'],inter.area])
            else:conflicts.append([ch['chunkId'],inter.area])
    assert not conflicts,conflicts
    out=emit(m);out.update(oldOrigin=origin.tolist(),oldCentreline=[[76.5,30,0],[76.5,38,0],[160,38,0],[160,42,0]],lengthM=95.5,oldReserveConflicts=oldConf,ownOldReserveOnlyEntranceOverlapM2=ownOverlap,newChunkConflicts=conflicts,allowedMouthOverlap=allowed,roomCount=len(m.rooms),portalCount=len(m.portals))
    return out,G.rotate_render(G.actual_mesh(m.name),np.eye(3),origin)
def tridata(ts):
    v=np.array([F.pc(p) for t in ts for p in t['p']]);return trimesh.Trimesh(vertices=v,faces=np.arange(len(v)).reshape(-1,3),process=False)
out=[]
for g in data['groups']:
    group=g['id'];old=G.C.read(G.DEST/group/'adapter.json');rot,off=G.frame(group)
    origin=np.array([-100,-72.5,-91] if group=='mine' else [55,140,0] if group=='river' else [15,87,-2.4] if group=='palace' else [76.5,30,0],float)
    patch,closed,opened=cut_mine(g,origin) if group=='mine' else cut(g,origin)
    if group=='mine':
        oldfloor=tridata(g['floors']+g['other']+[t for t in g['wall'] if t['triangleIndex'] not in [s['triangleIndex'] for s in patch['selectors']]])
        seg=old['segments'][0];connector=G.rotate_render(G.actual_mesh(seg['pack']),np.array(seg['localToOld']['rotation']),np.array(seg['localToOld']['translation']))
        conn=candidate(seg['pack'],True);conn.update(reuse=True,oldOrigin=seg['localToOld']['translation'])
        route=[[-99.35,-72.5,-91],[-100,-72.5,-91],[-112.65,-72.5,-91],[-117,-71.9,-91],[-112.65,-72.5,-91],[-99.35,-72.5,-91]]
        normal=np.array([-1,0,0]);a=np.array(route[0])
    elif group=='river':
        side=next(x for x in G.SIDE['sides'] if x['group']=='river')
        oldfloor=tridata([x for x in side['near'] if 'dry-bypass-floor/' in x['source']])
        seg=old['segments'][0];connector=G.rotate_render(G.actual_mesh(seg['pack']),np.array(seg['localToOld']['rotation']),np.array(seg['localToOld']['translation']))
        conn=candidate(seg['pack'],True);conn.update(reuse=True,oldOrigin=seg['localToOld']['translation'])
        route=[[54,140,0],[55,140,0],[81,140,0],[54,140,0]];normal=np.array([1,0,0]);a=np.array([54,140,0])
    elif group=='palace':
        assert not g['unmatched'] and data['vaultClosed']
        oldfloor=trimesh.util.concatenate([meshbox(x['bounds']['min'],x['bounds']['max']) for x in g['retainedFloors']])
        seg=old['segments'][0];connector=G.rotate_render(G.actual_mesh(seg['pack']),np.array(seg['localToOld']['rotation']),np.array(seg['localToOld']['translation']))
        conn=candidate(seg['pack'],True);conn.update(reuse=True,oldOrigin=seg['localToOld']['translation'])
        route=[[13.65,87,-2.4],[15,87,-2.4],[35,87,-2.4],[13.65,87,-2.4]];normal=np.array([1,0,0]);a=np.array(route[0])
    else:
        f=g['unmatched'][0];assert len(g['unmatched'])==1 and f['bounds']['max'][2]<0
        oldfloor=meshbox(f['bounds']['min'],f['bounds']['max'])
        conn,connector=city_connector()
        route=[[76.5,29.35,0],[76.5,38,0],[160,38,0],[160,46,0],[160,38,0],[76.5,38,0],[76.5,29.35,0]];normal=np.array([0,1,0]);a=np.array(route[0])
    # Original frozen new mouth is reused, no new assembly relocation.
    newmesh=G.rotate_render(G.actual_mesh(old['replacement']['newPack']),np.eye(3),np.array(old['replacement']['localOffset'])+np.array(old['localToOld']['translation']))
    before=trimesh.util.concatenate(closed);points=[a+np.array([-normal[1],normal[0],0])*v+[0,0,h] for v in (-.25,0,.25) for h in (.32,.95,1.65)]
    blocked=G.hitcount(before,points,normal);assert blocked==9
    full=trimesh.util.concatenate([oldfloor,opened,connector,newmesh])
    audit=F.ray_audit(full,[dict(id=group+'-full-old-seam-r2',points=route)])
    out.append(dict(group=group,domainId=G.GROUPS[group]['domain'],oldFrame=dict(rotation=rot.tolist(),translation=off.tolist()),sourcePatch=patch,connector=conn,existingNewMouth=old['replacement'],mouthManifest=candidate(old['replacement']['newPack'],True),existingAdapterSha256=C.sha((G.DEST/group/'adapter.json').read_bytes()),originalClosedRays=blocked,openTriangleAudit=audit,oldLocalRoute=route,worldRoute=[(rot@np.array(p)+off).tolist() for p in route],mountAllowed=False))
    print('C08_SEAM_R2',group,blocked,audit['rays'],flush=True)
C.dump(BASE/(prefix+'-revision.json'),dict(candidateOnly=True,mountAllowed=False,sourceReceiptSha256=C.sha(src.read_bytes()),groups=out,scope='Actual emitted V/S candidate fragments + frozen new mouth. Original source selector and collision replacement must be consumed atomically by AB/host after approval. Original floor kept; no old geometry, domain or permissions modified. City dogleg replaces previous straight bridge only in open-review selection.'))
