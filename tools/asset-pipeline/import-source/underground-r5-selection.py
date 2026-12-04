"""Select R5 exact variants once, retain immutable R4/R3 evidence.
Recast changed inter-room/house thresholds against actual emitted meshes.
Build unique V/S/P/N review index; no public loader or authority."""
from pathlib import Path
import importlib.util,copy,sys,collections,math,hashlib,json
import numpy as np
s=importlib.util.spec_from_file_location('review',Path(__file__).with_name('underground-scale-review-index.py'));I=importlib.util.module_from_spec(s);s.loader.exec_module(I)
R,F,B,C,S=I.R,I.F,I.B,I.C,I.S
PREFIX='uw.c.connected.'
GROUPS={'mine':('mine-r4','mine-r3-reviewed'),'river':('river-r4','river-r3'),'city':('city-r4','city-r3'),'palace':('palace-r4','palace-r3')}
def read(g,f='assembly.json'):return C.read(S/g/f)
def variants():
    result={C.read(p)['extra']['r5Previous']:p.parent.name for p in F.SRC.glob('r5-*/recipe.json')}
    for p in sorted(F.SRC.glob('r5b-*/recipe.json')):
        r=C.read(p);assert r['extra']['visualRevision']>=2
        result[r['extra']['r5Previous']]=p.parent.name
    return result
def main(group):
    g,old=GROUPS[group];m=read(g);prior=read(old,'review-index.json')
    repl=variants();changed=set();places={p['chunkId']:p for p in m['placements']}
    ch={c['chunkId']:c for c in m['chunks']};support={x['chunkId']:x for x in m['physicalSupport']}
    original=copy.deepcopy(places)
    for k,p in places.items():
        name=p['pack']
        if name not in repl:continue
        n=repl[name];off=p.get('offsetENH',p.get('localOffset'))
        chunk,r,c=R.placed_pack(n,off,k.removeprefix(PREFIX))
        assert chunk['chunkId']==k
        ch[k]=chunk;p['pack']=n;p['previousPack']=name
        support[k]=dict(chunkId=k,localSidecar=F.public_uri(F.OUT/n/'placement-support.json'),offsetENH=off,authority='unbound')
        changed.add(k)
    m['chunks']=list(ch.values());m['physicalSupport']=list(support.values());m['world']['worldId']='uw.c.r5.'+group
    m['bounds']=dict(min=[min(c['bounds']['min'][i] for c in ch.values()) for i in range(3)],max=[max(c['bounds']['max'][i] for c in ch.values()) for i in range(3)])
    m['r5Selection']=dict(sourceR4=g,changedInstances=sorted(changed),variants={original[k]['pack']:places[k]['pack'] for k in changed},oldVariantsRetainedOnDisk=True)
    for c in m.get('newCells',[]):
        if c['pack'] not in repl:continue
        c['pack']=repl[c['pack']];r=C.read(F.SRC/c['pack']/'recipe.json')
        c.update(rooms=r['rooms'],localAnchors=r['anchors'],localRoutes=r['routes'])
    # Source names are not globally unique: resolve exact placed aliases first.
    by=collections.defaultdict(list)
    for k,p in original.items():by[p['pack']].append(k)
    def resolve(n):
        k=PREFIX+n
        if k in places:return k
        if n in places:return n
        assert len(by[n])==1,(group,n,by[n]);return by[n][0]
    recipes={};routes={};roots={};graph={k:set() for k in places};edges=[]
    for k,p in places.items():recipes[k],routes[k],roots[k]=I.paths_for(p)
    coll={}
    def data(k):
        if k not in coll:
            p=places[k];n=p['pack'];off=p.get('offsetENH',p.get('localOffset'))
            _,_,_,c=R.L.load_pack(n,(F.OUT/n/(n+'.chunk.json')).is_file());coll[k]=(ch[k],c,off)
        return coll[k]
    def add(a,b,**meta):
        assert a in graph and b in graph and a!=b,(a,b)
        graph[a].add(b);graph[b].add(a);edges.append(dict(a=a,b=b,**meta))
    def seam(a,b,p,side,half=1.65,source=None):
        signature=hashlib.sha256(json.dumps([ch[a],ch[b],p,side,half,I.sha(Path(R.__file__)),I.sha(Path(F.__file__))],sort_keys=True).encode()).hexdigest()
        receipt=B.SRC/'r5'/'seams'/(signature+'.json')
        if receipt.is_file():
            proof=C.read(receipt)
            assert proof['failed']==0 and proof['rays']>0
        else:
            proof=R.pair_check(*data(a),*data(b),p,side,half=half)
            C.dump(receipt,proof)
            print('R5_RECAST',a,b,proof['rays'],flush=True)
        segs=lambda k:[s for r in routes[k] for s in I.segments(r['points'])]
        sample=np.linspace(proof['route'][0],proof['route'][1],133)
        gaps=[I.route_gap(sample,segs(k)) for k in (a,b)]
        # Old core local house paths were proven in composed tours rather
        # than independent core recipes. Only these use prior whole-tour
        # receipt, not an invented new local overlap.
        return dict(kind='r5-recast-seam',point=p,source=source,localRouteGap=gaps,**proof)
    audit=read('city-r4-unsplit' if group=='city' else g,'audit.json')
    for r in audit['seams']+m.get('priorUnchangedSeams',[]):
        def endpoint(n):
            if group=='city' and n in ('warrior-terraces-linked','city'):
                return m['splitSelection']['replacementChunks'][0 if r['point'][0]<33 else 1]
            return resolve(n)
        a,b=endpoint(r['a']),endpoint(r['b'])
        if a in changed or b in changed:
            d=np.array(r['route'][1])-r['route'][0];side=('E' if d[0]>0 else 'W') if abs(d[0])>abs(d[1]) else ('N' if d[1]>0 else 'S')
            proof=seam(a,b,r['point'],side,source='R4 affected seam')
            assert max(proof['localRouteGap'])<=.075,(a,b,proof)
        else:proof=dict(kind='retained-R4-seam',**{k:v for k,v in r.items() if k not in ('a','b')})
        add(a,b,**proof)
    # The R4 patch composition retains all original base tours. R5 only
    # changes actual listed packs; recast every changed base-house threshold.
    oldedges=C.read(B.SRC/'r4/city-split/edge-index.json')['edges'] if group=='city' else prior['edges']
    reverse={PREFIX+k:PREFIX+v for k,v in m.get('replacedVariants',{}).items()}
    for e in oldedges:
        if e['kind']=='actual-split-crossing':
            add(e['a'],e['b'],**{k:v for k,v in e.items() if k not in ('a','b')});continue
        if not e['kind'].startswith('retained-'):continue
        a,b=reverse.get(e['a'],e['a']),reverse.get(e['b'],e['b'])
        assert a in places and b in places,(group,a,b)
        if group=='city' and b in changed:
            p=places[b];off=p.get('offsetENH',p.get('localOffset'));rec=recipes[b]
            # Door is the true front boundary, not a guessed mesh centre.
            portal=next(x for x in rec['portals'] if x.get('kind')=='dynamicDoor')
            at=R.L.offset_points([portal['point']],off)[0]
            proof=seam(a,b,at,'N',half=1.65,source=e['receipt'])
            proof['kind']='r5-recast-base-house';proof['priorTour']=e['receipt']
            add(a,b,**proof)
        else:add(a,b,**{k:v for k,v in e.items() if k not in ('a','b')},scopeR5='same underlying route; R4/R5 remote aperture or unchanged geometry')
    entry=reverse.get(prior['entry'],prior['entry'])
    visited=set();todo=[entry]
    while todo:
        k=todo.pop()
        if k in visited:continue
        visited.add(k);todo.extend(graph[k]-visited)
    assert visited==set(places),(group,set(places)-visited)
    dest=S/(group+'-r5');dest.mkdir(parents=True,exist_ok=True)
    C.dump(dest/'assembly.json',m)
    C.dump(dest/'audit.json',dict(candidateOnly=True,sourceR4=g,edges=edges,changedInstances=len(changed),recastEdges=sum(e['kind'].startswith('r5-recast') for e in edges),reachable=len(visited),authority='unbound'))
    I.assemble_graph=lambda *_:(places,recipes,routes,roots,graph,edges,entry)
    I.audit(group+'-r5')
    print('R5_SELECTION',group,len(ch),len(changed),len(edges),sum(e.get('rays',0) for e in edges if e['kind'].startswith('r5-recast')),flush=True)
if __name__=='__main__':
    for g in sys.argv[1:] or GROUPS:main(g)
