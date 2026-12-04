"""Pinned D source support -> C selected city placement review.
Keep exact polygons, voids, wall opening spans and dynamic leaves separate.
No copying D GLBs, no public loader, no registry or authority changes."""
from pathlib import Path
import importlib.util,copy,math,json,hashlib
import numpy as np
import trimesh
from shapely.geometry import Polygon,Point,box
from shapely.ops import unary_union
s=importlib.util.spec_from_file_location('donor',Path(__file__).with_name('underground-d-interop.py'));D=importlib.util.module_from_spec(s);s.loader.exec_module(D)
B=D.B;SRC=B.SRC/'r4'/'donor-adapter'
def dump(p,d):B.dump(p,d)
def transform(h,p):
    a=h['yawRadians'];c,s=math.cos(a),math.sin(a);e,n,z=p;o=h['localOffset']
    return [c*e-s*n+o[0]+66,s*e+c*n+o[1]+3,z+o[2]]
def point_render(p):return [p[0],p[2],-p[1]]
def aabb(poly,low,high):
    loe,lon,hie,hin=poly.bounds
    return dict(min=[loe,low,-hin],max=[hie,high,-lon])
def snap_rect(poly,tol=.003):
    b=box(*poly.bounds)
    # Tiny precision drift of source path rotations, never replace a
    # genuinely angled floor, hole or wall by an oversized AABB.
    assert poly.symmetric_difference(b).area<tol,(poly.bounds,poly.area,b.area)
    return b
def rect_floor(poly,holes):
    p=snap_rect(poly);hs=[snap_rect(h) for h in holes]
    land=p.difference(unary_union(hs)) if hs else p
    xs=sorted({p.bounds[0],p.bounds[2],*[v for h in hs for v in (h.bounds[0],h.bounds[2])]})
    ys=sorted({p.bounds[1],p.bounds[3],*[v for h in hs for v in (h.bounds[1],h.bounds[3])]})
    out=[]
    for x,y in zip(xs,xs[1:]):
        for n,m in zip(ys,ys[1:]):
            if y-x>1e-5 and m-n>1e-5 and land.covers(Point((x+y)/2,(n+m)/2)):out.append(box(x,n,y,m))
    assert abs(sum(q.area for q in out)-land.area)<1e-5
    return out,land
def polygon(h,p):return Polygon([transform(h,v)[:2] for v in p])
def wall_boxes(h,f,w):
    a=np.array(w['a'][:2]);b=np.array(w['b'][:2]);u=b-a;length=np.linalg.norm(u);u/=length;v=np.array([-u[1],u[0]])
    # Source wallRule: walkable Doorway/Entrance spans removed below
    # lintel. Windows remain collision. Keep wall thickness and height.
    cuts=[]
    for o in f['openings']:
        if o['kind'] not in ('Entrance','Doorway','Door','Archway','Arch'):continue
        p,q=np.array(o['a'][:2]),np.array(o['b'][:2])
        if max(abs(np.dot(p-a,v)),abs(np.dot(q-a,v)))>w['thickness']/2+.035:continue
        t,z=sorted([np.dot(p-a,u),np.dot(q-a,u)])
        if min(length,z)-max(0,t)<.015:continue
        cuts.append((max(0,t),min(length,z),o))
    xs=sorted(set([0.,length,*[t for x,y,o in cuts for t in (x,y)]]))
    out=[]
    for lo,hi in zip(xs,xs[1:]):
        if hi-lo<1e-5:continue
        mid=(lo+hi)/2
        active=[o for x,y,o in cuts if x<=mid<=y]
        heights=[(0.,f['ceilingHeight'])]
        if active:
            bottom=min(o['sill'] for o in active);top=max(o['sill']+o['height'] for o in active)
            heights=[(0,bottom),(top,f['ceilingHeight'])]
        corners=[]
        for t,s in [(lo,-1),(hi,-1),(hi,1),(lo,1)]:
            p=a+u*t+v*s*w['thickness']/2
            corners.append(transform(h,[*p,f['elevation']]))
        poly=Polygon([p[:2] for p in corners])
        # Keep oriented wall exact and canonical rectangular conversion only
        # when source wall orientation actually permits it.
        for zl,zh in heights:
            if zh-zl<1e-5:continue
            z=f['elevation']+h['localOffset'][2]
            out.append(dict(outline=corners,low=z+zl,high=z+zh,sourceWall=w,axisAligned=poly.symmetric_difference(box(*poly.bounds)).area<.001))
    return out
def main():
    donor=B.read(B.SRC/'warrior-three-source-annex/cross-branch-assembly.json') if hasattr(B,'read') else json.loads((B.SRC/'warrior-three-source-annex/cross-branch-assembly.json').read_text(encoding='utf8'))
    assert donor['donorCommit']==D.REF
    SRC.mkdir(parents=True,exist_ok=True)
    rows=[]
    for h in donor['homes']:
        raw=D.blob(h['sourceSupport']);s=json.loads(raw)
        floors=[];walls=[];treads=[];stairs=[];rooms=[];portals=[];parts=[];furniture=[]
        for f in s['floors']:
            outline=polygon(h,f['outline']);holes=[polygon(h,p) for p in f['floorVoids']]
            regions,land=rect_floor(outline,holes);z=f['elevation']+h['localOffset'][2]
            fs=[aabb(p,z-.08,z) for p in regions]
            floors+=fs
            parts.append(dict(level=f['level'],outline=[transform(h,p) for p in f['outline']],voids=[[transform(h,p) for p in q] for q in f['floorVoids']],rectilinearArea=land.area,sourcePolygonArea=outline.area-sum(q.area for q in holes),rectangles=fs,sourceFloorThicknessNotInferred=True,rectilinearNumericalToleranceSquareMeters=.003))
            for w in f['walls']:walls+=wall_boxes(h,f,w)
            for r in f['rooms']:rooms.append(dict(level=f['level'],id=r['id'],kind=r['kind'],outline=[transform(h,p) for p in r['shape']]))
            for f0 in f['furniture']:furniture.append(dict(level=f['level'],kind=f0['kind'],center=transform(h,f0['center']),size=f0['size'],yaw=f0['yaw']+h['yawRadians'],scope='source footprint only; height from actual referenced component, not assumed'))
        for st in s['stairs']:
            local=[]
            for t in st['treads']:
                points=[transform(h,p) for p in t['polygon']];poly=snap_rect(Polygon([p[:2] for p in points]));z=points[0][2]
                assert max(abs(p[2]-z) for p in points)<1e-7
                bb=aabb(poly,z-st['riser'],z);floors.append(bb);treads.append(bb);local.append(dict(height=z,polygon=points))
            angle=h['yawRadians'];u=st['up'];up=[math.cos(angle)*u[0]-math.sin(angle)*u[1],math.sin(angle)*u[0]+math.cos(angle)*u[1]]
            stairs.append(dict(fromLevel=st['fromLevel'],toLevel=st['toLevel'],up=up,clearWidth=st['clearWidth'],run=st['run'],riser=st['riser'],treads=local,railSide=st['railSide']))
        for p in s['portals']:portals.append({**p,'a':transform(h,p['a']),'b':transform(h,p['b']),'authority':'unbound'})
        # Canonical support proposal in city-assembly local render XYZ.
        # It must not be transformed again by any instance loader.
        colliders=[];oriented=[]
        for w in walls:
            poly=Polygon([p[:2] for p in w['outline']])
            if w['axisAligned']:colliders.append(aabb(poly,w['low'],w['high']))
            else:oriented.append(w)
        # Actual static meshes in C local placement from pinned D source.
        meshes=[];components=[];dynamic=[]
        axis=[math.sqrt(.5),math.sqrt(.5),0,0]
        for c in h['components']:
            d=copy.deepcopy(c);tr=d['transform'];tr['position']=[tr['position'][0]+66,tr['position'][1]+3,tr['position'][2]]
            q=tr['rotation'];v=trimesh.transformations.quaternion_multiply(axis,[q[3],q[0],q[1],q[2]])
            v=trimesh.transformations.quaternion_multiply(v,[axis[0],-axis[1],0,0])
            tr['rotation']=[float(v[1]),float(v[2]),float(v[3]),float(v[0])]
            body=D.place(c);body.apply_translation([66,0,-3])
            # Verify actual geometry under ENH -> render normalization.
            back=trimesh.transformations.quaternion_multiply([axis[0],-axis[1],0,0],v);back=trimesh.transformations.quaternion_multiply(back,axis)
            mat=trimesh.transformations.quaternion_matrix(back);mat[:3,:3]@=np.diag(tr['scale']);mat[:3,3]=point_render(tr['position'])
            test=D.mesh(c['assetId']);test.apply_transform(mat)
            assert np.max(np.abs(test.vertices-body.vertices))<1e-5
            rec=dict(instanceId=d['instanceId'],assetId=d['assetId'],transform=tr,sourceCommit=D.REF,actualRenderBounds=body.bounds.tolist())
            if 'donorStateBinding' in d:
                dynamic.append({**rec,'sourceStateBinding':d['donorStateBinding'],'authority':'unbound; preserve source closed leaf; no C state registration','closedLeafBounds':body.bounds.tolist()})
            else:meshes.append(body);components.append(rec)
        full=trimesh.util.concatenate(meshes)
        # Independently test actual placed stairs, and exact canonical
        # rectangles cover the sampled treads. Upper floor hole preserved.
        o=[];dirs=[];expected=[]
        for st in stairs:
            for t in st['treads']:
                p=np.mean(t['polygon'],axis=0)
                for side in (-.27,0,.27):
                    x=p+np.array([-st['up'][1]*side,st['up'][0]*side,0]);v=np.array(point_render(x))
                    assert any(bb['min'][0]-1e-5<=v[0]<=bb['max'][0]+1e-5 and bb['min'][2]-1e-5<=v[2]<=bb['max'][2]+1e-5 and abs(bb['max'][1]-v[1])<1e-5 for bb in treads)
                    o.extend([v+[0,.08,0],v+[0,.03,0]]);dirs.extend([[0,-1,0],[0,1,0]]);expected.extend(['tread','head'])
        dist=D.hitdist(full,o,dirs);assert all(abs(v-.08)<.025 if k=='tread' else v>=1.66 for k,v in zip(expected,dist)),h['id']
        out=dict(schema='uw.c.donor-placement-support-review-v1',candidateOnly=True,authority='unbound',id=h['id'],sourceCommit=D.REF,sourceSupport=h['sourceSupport'],sourceSupportSha256=hashlib.sha256(raw).hexdigest(),sourceSpace=s['frame'],outputSpace='C city assembly local ENH / canonical boxes render XYZ, already placement transformed',transformAppliedExactlyOnce=dict(yaw=h['yawRadians'],translation=[h['localOffset'][0]+66,h['localOffset'][1]+3,h['localOffset'][2]]),sourceOrigin=h['sourceOrigin'],floorPolygons=parts,canonicalFloorBoxes=floors,canonicalWallBoxes=colliders,orientedWallPrisms=oriented,stairs=stairs,rooms=rooms,portals=portals,furnitureFootprints=furniture,components=components,dynamicLeaves=dynamic,sourceDoorRules=s['dynamicDoors'],audit=dict(stairRays=len(dist),failed=0,componentTransformChecks=len(h['components']),doorAuthorityUnbound=True),limitations='candidate support surface slab thickness .08m for floors; source polygon retained, each numerical rectangular snap symmetric difference <.003 square metres; no fake visual-AABB floors; furniture footprints retain source semantics, dynamic leaf state not registered; actual old runtime/G2 required')
        dump(SRC/(h['id']+'.json'),out)
        rows.append(dict(id=h['id'],floors=len(floors),wallBoxes=len(colliders),orientedWalls=len(oriented),treads=len(treads),dynamicLeaves=len(dynamic),stairRays=len(dist),sourceSupportSha256=out['sourceSupportSha256']))
    dump(SRC/'index.json',dict(candidateOnly=True,donorCommit=D.REF,homes=rows,authority='unbound',canonicalSpace='already placed in city assembly local render XYZ; do not reapply per-instance transforms',annexStreetSupport='existing C annex geometry remains separate'))
    print('DONOR_ADAPTER',rows,flush=True)
if __name__=='__main__':main()
