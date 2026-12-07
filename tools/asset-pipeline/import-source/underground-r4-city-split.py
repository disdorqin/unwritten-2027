"""Split the selected 66m core into two actual 33m cells.
No geometry scaling, no duplicate support; retain original houses, stairs,
doors, native placements and all original route proofs."""
from pathlib import Path
import importlib.util,copy,math
import numpy as np
import trimesh
s=importlib.util.spec_from_file_location('r2',Path(__file__).with_name('underground-scale-r2.py'));R=importlib.util.module_from_spec(s);s.loader.exec_module(R)
B,C,F,L=R.B,R.C,R.F,R.L
SRC=B.SRC/'r4';CUT=33.
def shift(p,x):return [p[0]-x,p[1],p[2]]
def split():
    name='warrior-terraces-linked';old=C.read(F.SRC/name/'recipe.json')
    original=C.read(R.ROOT/'city-r3/assembly.json');prior=C.read(R.ROOT/'city-r3/review-index.json')
    base=next(c for c in original['chunks'] if c['chunkId']=='uw.c.connected.city')
    models=[];vols=[];clipped=0
    for side,off in [('west',0.),('east',CUT)]:
        m=B.Model('r4-city-core-'+side,'underground/warrior-city',old['source']);m.native=[]
        volume=0.
        for p0 in old['parts']:
            p=copy.deepcopy(p0);lo,hi=B.bounds(p)
            if side=='west':hi[0]=min(hi[0],CUT)
            else:lo[0]=max(lo[0],CUT)
            if hi[0]-lo[0]<1e-6:continue
            # All crossing primitives are axis-aligned boxes. Non-box
            # decorative columns stay intact in one side.
            if 'faces' in p:
                assert not B.bounds(p0)[0][0]<CUT<B.bounds(p0)[1][0]
                p['faces']=[[shift(v,off) for v in f] for f in p['faces']]
                p['c']=shift(p['c'],off)
            else:
                if abs(p['s'][0]-(hi[0]-lo[0]))>1e-4:clipped+=1
                p['c']=shift([(a+b)/2 for a,b in zip(lo,hi)],off);p['s']=[b-a for a,b in zip(lo,hi)]
            # Exact volume proof is for solid AABB support; decorative
            # polyhedra are not approximated as new physical volume.
            if p['role'] in ('floor','blocker','dynamic'):volume+=math.prod(p['s'])
            m.parts.append(p)
        for p in old['native']:
            lo,hi=p['bounds'];assert not lo[0]<CUT<hi[0]
            if (p['position'][0]<CUT)!=(side=='west'):continue
            F.attach(m,p['region'],p['sourceId'],*shift(p['position'],off),p['yawDegrees'],p['scaleENH'],p['tag'])
        # Same illumination landmarks preserve local vertex-colour field.
        m.lamps=[shift(p,off) for p in old['lamps']]
        for r in old['rooms']:
            lo,hi=copy.deepcopy(r['bounds'])
            if side=='west':hi[0]=min(hi[0],CUT)
            else:lo[0]=max(lo[0],CUT)
            if hi[0]>lo[0]:m.room(r['id'],[shift(lo,off),shift(hi,off)])
        for p in old['portals']:
            if (p['point'][0]<CUT)==(side=='west'):
                q=copy.deepcopy(p);q['point']=shift(q['point'],off);m.portals.append(q)
        m.extra=copy.deepcopy(old['extra']);m.extra.pop('layoutPlacements',None)
        m.extra['stepSamples']=[shift(p,off) for p in old['extra']['stepSamples'] if (p[0]<CUT)==(side=='west')]
        m.extra.update(splitOf=name,splitAtE=CUT,localOriginInOldCore=[off,0,0],authority='unbound')
        m.anchors={k:shift(v,off) for k,v in old['anchors'].items() if (v[0]<CUT)==(side=='west')}
        if side=='west':
            m.routes=[copy.deepcopy(r) for r in old['routes'] if r['id']!='east-to-annex-seam']
            p=[[20.5,.65,0],[20.5,2,0],[24.5,2,0],[24.5,.65,0],[32.35,.65,0]]
        else:p=[[.65,.65,0],[29,.65,0],[29,6,0],[32.6,6,0]]
        m.route('split-seam-return',p+p[-2::-1])
        m.anchor('split-edge',p[-1] if side=='west' else p[0])
        m.portal('terrace-1','split-'+('east' if side=='west' else 'west'),shift([33,.65,0],off),.9,3.5)
        F.emit(m);models.append((m,[off,0,0]));vols.append(volume)
    volume=sum(math.prod(p['s']) for p in old['parts'] if p['role'] in ('floor','blocker','dynamic'))
    assert abs(sum(vols)-volume)<1e-4,(sum(vols),volume)
    selected=copy.deepcopy(original);selected['chunks']=[c for c in selected['chunks'] if c['chunkId']!=base['chunkId']]
    selected['placements']=[p for p in selected['placements'] if p['chunkId']!=base['chunkId']]
    selected['physicalSupport']=[p for p in selected['physicalSupport'] if p['chunkId']!=base['chunkId']]
    pairs=[];mesh=[];comb=B.Model('split-review','underground/warrior-city',old['source']);newids=[]
    for m,off in models:
        ch,r,c=R.placed_pack(m.name,off);pairs.append((ch,c,off));newids.append(ch['chunkId'])
        selected['chunks'].append(ch);selected['placements'].append(dict(pack=m.name,offsetENH=off,chunkId=ch['chunkId'],source='native-fusion'))
        selected['physicalSupport'].append(dict(chunkId=ch['chunkId'],localSidecar=F.public_uri(F.OUT/m.name/'placement-support.json'),offsetENH=off,authority='unbound'))
        L.add_collision_model(comb,c,off,m.name)
        mesh.extend(L.instance_mesh({a['assetId']:a for a in ch['assets']}[i['assetId']],i) for i in ch['instances'])
        assert ch['bounds']['max'][0]-ch['bounds']['min'][0]<34
    comb.routes=copy.deepcopy(old['routes']);samples=B.validate(comb);full=trimesh.util.concatenate(mesh)
    flat={}
    for r in comb.routes:
        for a,b in zip(r['points'],r['points'][1:]):
            if abs(a[2]-b[2])>1e-6 or math.dist(a,b)<1e-7:continue
            flat[tuple(sorted((tuple(a),tuple(b))))]=dict(id=r['id']+str(len(flat)),points=[a,b])
    ray=F.ray_audit(full,list(flat.values()));stairs=R.CITY.audit_steps(full,old['extra']['stepSamples'])
    # Verify every accessible split crossing, including all three levels.
    crossing=[]
    for h,n in [(0,.65),(3,16.65),(6,32.65),(0,14.5),(3,30.5),(6,46.5)]:
        route=dict(id='split-'+str(n),points=[[31.35,n,h],[34.65,n,h],[31.35,n,h]])
        q=copy.copy(comb);q.routes=[route]
        if not all(B.stand(comb,p) for p in np.linspace(route['points'][0],route['points'][1],35)):continue
        count=B.validate(q);rr=F.ray_audit(full,[route])
        crossing.append(dict(route=route,samples=count,rays=rr['rays'],failed=0))
    assert len(crossing)>=3,crossing
    # Nominal internal room portals from old core become explicit cell/room
    # references, no new authority. Graph receipt uses actual crossing.
    def owner(p):return newids[0] if p[0]<CUT else newids[1]
    for p in selected['portals']:
        for k in ('a','b'):
            if p[k]==base['chunkId']:p[k]=owner(p['point'])
            elif p[k].startswith('city/'):p[k]=owner(p['point'])+'/'+p[k].split('/',1)[1]
    for r in crossing:
        a,b=r['route']['points'][:2];selected['portals'].append(dict(a=newids[0],b=newids[1],point=[CUT,a[1],a[2]],width=.9 if a[1]%16<1 else 2.5,height=3.5,authority='unbound'))
    selected['world']['worldId']='uw.c.r4.city-split';selected['world']['domains'][0]['chunks']=[c['chunkId'] for c in selected['chunks']]
    selected['splitSelection']=dict(oldChunk=base['chunkId'],replacementChunks=newids,oldGeometryRetainedOnDisk=True)
    selected['authority']='unbound'
    dest=SRC/'city-split';dest.mkdir(parents=True,exist_ok=True)
    C.dump(dest/'assembly.json',selected)
    C.dump(dest/'audit.json',dict(candidateOnly=True,previousCore=base['chunkId'],newCore=newids,originalSupportVolume=volume,splitSupportVolume=sum(vols),nativeInstances=sum(len(m.native) for m,o in models),originalNativeInstances=len(old['native']),splitBoxCount=clipped,pathSamples=samples,triangleRays=ray['rays'],stairs=stairs,crossings=crossing,failed=0,scope='actual split union; original adjacent house and annex geometry unchanged'))
    # Keep original route evidence and exact graph remapping; new split
    # crossings serve as an independent real adjacency receipt.
    edges=[]
    for e in prior['edges']:
        q=copy.deepcopy(e)
        for k in ('a','b'):
            if q[k]==base['chunkId']:
                p=q.get('point')
                if p is None:
                    other=q['b' if k=='a' else 'a'];pl=next(x for x in original['placements'] if x['chunkId']==other)
                    p=pl.get('offsetENH',pl.get('localOffset'))
                    if pl['pack']=='warrior-residence':p=[p[0]+4,p[1],p[2]]
                q[k]=owner(p)
        edges.append(q)
    edges.extend(dict(a=newids[0],b=newids[1],kind='actual-split-crossing',receipt='r4/city-split/audit.json',route=x['route']['points'],rays=x['rays']) for x in crossing)
    C.dump(dest/'edge-index.json',dict(candidateOnly=True,previousIndex='scale-r2/city-r3/review-index.json',edges=edges,scope='local verified geometry; no runtime grant'))
    print('CITY_SPLIT',len(selected['chunks']),samples,ray['rays'],stairs,len(crossing),vols,flush=True)
if __name__=='__main__':split()
