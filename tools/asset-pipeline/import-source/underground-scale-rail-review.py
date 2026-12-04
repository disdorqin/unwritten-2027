"""Review the selected R3 mine rail overlay, not gameplay.
Original source track geometry, old rooms, and all prior variants retained."""
from pathlib import Path
import importlib.util,collections,math
import numpy as np
spec=importlib.util.spec_from_file_location('r3',Path(__file__).with_name('underground-scale-r3.py'))
Q=importlib.util.module_from_spec(spec);spec.loader.exec_module(Q)
R,F,B,C=Q.R,Q.F,Q.B,Q.C
BASE={'End':[(0,-1)],'Straight':[(0,-1),(0,1)],'Curve':[(0,-1),(1,0)],'Tee':[(0,-1),(1,0),(-1,0)],'Cross':[(0,-1),(1,0),(-1,0),(0,1)]}
def ports(rec):
    v=BASE[rec['sourceId'].split('_')[-1]];k=round(rec['yawDegrees']/90)%4
    for i in range(k):v=[(-y,x) for x,y in v]
    return v
def main():
    group='mine-r3';base=C.read(R.ROOT/group/'assembly.json')
    specs=[('r2-mine-sorting-2-1',None),('r2-mine-crystal-2-2','E'),('r3-mine-iron-1-0-extended','S')]
    patches=[]
    for old,remove in specs:
        p=next(p for p in base['placements'] if p['pack']==old)
        m=Q.model_from(old);m.name=old.replace('r2-','r3-',1)+'-rail-reviewed'
        if remove:
            sides=[s for s in m.extra['railPorts'] if s!=remove]
            m.native=[x for x in m.native if x['region']!='track'];R.rails(m,sides)
        else:
            m.native=[x for x in m.native if not(x['region']=='track' and x['position']==[48.,24.,0.])]
        m.extra.update(railReviewPrevious=old,railReview='source topology; no operating cart or new authority')
        R.emit(m);patches.append(dict(old=old,cell=Q.cell(m,p['offsetENH'],m.extra['function'])))
    selected=Q.join(group,patches,[],[],meta=dict(railGraph='actual native tile masks, unique placement, reciprocal edges; turntable state and cart operation unbound'),outname='mine-r3-reviewed')
    tiles={};types={}
    for p in selected['placements']:
        recipe=C.read(F.SRC/p['pack']/'recipe.json')
        for r in recipe['native']:
            if not r['sourceId'].startswith('Overlay_Track_'):continue
            e,n,h=[round(a+b,5) for a,b in zip(r['position'],p['offsetENH'])]
            assert abs(h)<1e-5 and r['scaleENH']==[1,1,1]
            k=(e,n);assert k not in tiles,(k,p['pack'])
            tiles[k]=dict(pack=p['pack'],ports=ports(r),source=r['sourceId'],yaw=r['yawDegrees'])
            types[(r['sourceId'],r['yawDegrees'])]=r
    adj={}
    for p,r in tiles.items():
        adj[p]=[]
        for x,y in r['ports']:
            q=(p[0]+1.5*x,p[1]+1.5*y)
            assert q in tiles and (-x,-y) in tiles[q]['ports'],(p,q,r)
            adj[p].append(q)
    visited=set();todo=[next(iter(adj))]
    while todo:
        p=todo.pop()
        if p in visited:continue
        visited.add(p);todo.extend(q for q in adj[p] if q not in visited)
    assert len(visited)==len(tiles),(len(visited),len(tiles))
    # Sample the actual compiled rail top near every connection of every
    # used prototype/orientation, independently of authored port metadata.
    checks=[]
    for (key,yaw),rec in sorted(types.items()):
        copy=dict(rec);copy['position']=[0,0,0]
        a,_=F.PROTOS[key];mesh=F.transformed_mesh(a,copy)
        rays=[];labels=[]
        for x,y in ports(rec):
            for side in (-1,1):
                e=x*.725-y*.30*side;n=y*.725+x*.30*side
                rays.append(F.pc([e,n,.30]));labels.append([x,y,side])
        o=np.array(rays);d=np.tile([0.,-1.,0.],(len(o),1));hits=np.full(len(o),np.inf)
        pts,ids,_=mesh.ray.intersects_location(o,d,multiple_hits=True)
        for p,i in zip(pts,ids):
            t=np.dot(p-o[i],d[i])
            if t>=0:hits[i]=min(hits[i],t)
        tops=.30-hits
        assert np.all(np.abs(tops-.117)<.012),(key,yaw,labels,tops)
        checks.append(dict(source=key,yaw=yaw,rays=len(o),minTop=float(tops.min()),maxTop=float(tops.max())))
    edges=sum(len(v) for v in adj.values())//2
    C.dump(R.ROOT/'mine-r3-reviewed'/'rail-graph.json',dict(candidateOnly=True,tiles=len(tiles),edges=edges,connectedTiles=len(visited),cycleRank=edges-len(tiles)+1,duplicateTiles=0,unmatchedPorts=0,prototypeRailTopRays=sum(x['rays'] for x in checks),checks=checks,scope='native rail surface/topology; turntables require rotation, no cart simulation',records=[dict(position=list(p),**r) for p,r in sorted(tiles.items())]))
    print('RAIL_REVIEW',len(tiles),edges,len(visited),edges-len(tiles)+1,sum(x['rays'] for x in checks),flush=True)
if __name__=='__main__':main()
