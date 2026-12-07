"""Independent receipt composition and offline V/S/P/N selection index.
No runtime authority, no automatic placement. Old proven assemblies retain
their original evidence. Locked interior inspection is never a walk edge."""
from pathlib import Path
import importlib.util,collections,hashlib,json,math,subprocess,sys
import numpy as np
s=importlib.util.spec_from_file_location('r2',Path(__file__).with_name('underground-scale-r2.py'))
R=importlib.util.module_from_spec(s);s.loader.exec_module(R)
F,B,C=R.F,R.B,R.C;S=R.ROOT;PUB=B.ROOT/'public';BASE=B.SRC/'native-assembly'
GROUPS=('mine-r3-reviewed','river-r3','city-r3','palace-r3')
PREFIX='uw.c.connected.'
def segments(points):
    return [(np.array(a,float),np.array(b,float)) for a,b in zip(points,points[1:]) if math.dist(a,b)>1e-8]
def route_gap(samples,segs):
    assert segs
    a,b=np.array(segs,float).transpose(1,0,2);v=b-a
    delta=np.asarray(samples)[:,None,:]-a[None,:,:]
    t=np.clip(np.einsum('ijk,jk->ij',delta,v)/np.einsum('jk,jk->j',v,v),0,1)
    residual=delta-t[:,:,None]*v[None,:,:]
    return float(np.sqrt(np.min(np.einsum('ijk,ijk->ij',residual,residual))))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def uri(p):return '/'+p.relative_to(PUB).as_posix()
def file(u):
    p=(PUB/u.lstrip('/')).resolve();assert PUB.resolve() in p.parents and p.is_file(),u;return p
def paths_for(p):
    name=p['pack'];root=F.SRC/name
    if not (root/'recipe.json').is_file():root=B.SRC/name
    r=C.read(root/'recipe.json');off=p.get('offsetENH',p.get('localOffset'))
    routes=[dict(id=x['id'],points=R.L.offset_points(x['points'],off)) for x in r['routes'] if x['id']!='inside-inspection-only']
    return r,routes,root
def assemble_graph(group,m,a):
    placements={p['chunkId']:p for p in m['placements']}
    aliases={k.removeprefix(PREFIX):k for k in placements};by_pack=collections.defaultdict(list)
    routes={};recipes={};roots={}
    for k,p in placements.items():
        by_pack[p['pack']].append(k)
        recipes[k],routes[k],roots[k]=paths_for(p)
    def key(name):
        if name in aliases:return aliases[name]
        assert len(by_pack[name])==1,(group,name,by_pack[name]);return by_pack[name][0]
    def segs(k):return [s for r in routes[k] for s in segments(r['points'])]
    edges=[];graph={k:set() for k in placements}
    def edge(x,y,**meta):
        x=key(x);y=key(y);assert x!=y
        graph[x].add(y);graph[y].add(x);edges.append(dict(a=x,b=y,**meta))
    for r in a['seams']+m.get('priorUnchangedSeams',[]):
        x,y=key(r['a']),key(r['b']);p,q=np.array(r['route'][0]),np.array(r['route'][1])
        assert r['failed']==0 and r['rays']>0
        # Every tested seam must meet a route which itself belongs to the
        # selected exact local recipe. Avoid a fictitious edge between merely
        # adjacent chunk bounds. Test actual segment overlap, not just anchors.
        samples=np.linspace(p,q,105)
        d=[route_gap(samples,segs(k)) for k in (x,y)]
        extension=None
        if max(d)>.075:
            # A house approach may stop 1.4m before its door, whereas the
            # original two-mesh seam covered only 1.3m either side. Extend
            # and actually recast every ray; never accept a tolerance waiver.
            assert max(d)<.35,(group,r['a'],r['b'],d)
            chunks={c['chunkId']:c for c in m['chunks']}
            def data(k):
                place=placements[k];name=place['pack']
                _,_,_,c=R.L.load_pack(name,(F.OUT/name/(name+'.chunk.json')).is_file())
                return chunks[k],c,place.get('offsetENH',place.get('localOffset'))
            u=q-p
            side=('E' if u[0]>0 else 'W') if abs(u[0])>abs(u[1]) else ('N' if u[1]>0 else 'S')
            print('EXTEND_SEAM',group,r['a'],r['b'],flush=True)
            extension=R.pair_check(*data(x),*data(y),r['point'],side,half=1.65)
            p,q=np.array(extension['route'][0]),np.array(extension['route'][1])
            samples=np.linspace(p,q,133)
            d=[route_gap(samples,segs(k)) for k in (x,y)]
        assert max(d)<=.075,(group,r['a'],r['b'],d)
        widths=[]
        for k in (x,y):
            off=placements[k].get('offsetENH',placements[k].get('localOffset'))
            for port in recipes[k]['portals']:
                at=[v+w for v,w in zip(port['point'],off)]
                if math.dist(at,r['point'])<=.18:widths.append(port['width'])
        edge(r['a'],r['b'],kind='actual-tested-seam',point=r['point'],route=(extension or r)['route'],localRouteGap=d,nominalWidth=min(widths) if widths else None,verifiedCapsuleRadius=.27,verifiedHeight=1.8,rays=(extension or r)['rays'],extendedPhysicalProof=extension)
    # Original joint assembly path receipts remain valid for their selected
    # unchanged chunks. Internal links here represent known audited routes,
    # not guessed edges from every nominal portal or locked gate.
    if group.startswith('mine'):
        prior='mine-camp-return-connected'
        # The previously finished campus tour used the same four dwellings
        # and positions; the later campus variant only opens a remote wall.
        for x,y in [('mine-m1','mine-camp-link'),('mine-camp-link','camp-campus-return-linked'),('camp-campus-return-linked','camp-return-link'),('camp-return-link','return-cage-station')]:
            edge(x,y,kind='retained-verified-assembly',receipt='native-assembly/'+prior+'/route-audit.json')
        for n in ('camp-dormitory','camp-canteen','camp-tool-house','camp-infirmary'):
            edge('camp-campus-return-linked',n,kind='retained-campus-tour',receipt='native-assembly/mine-camp-finished/route-audit.json',scope='same home geometry and placements; campus rear aperture changed')
        entry=key('mine-m1')
    elif group=='city-r3':
        prior='native-assembly/warrior-city-connected/route-audit.json'
        for n in ['city-'+str(i)+'-'+str(j) for i in range(3) for j in range(3)]+['wall','annex']:
            edge('city',n,kind='retained-verified-assembly',receipt=prior)
        entry=key('dwarf-column-hall')
    elif group=='palace-r3':
        prior='native-assembly/palace-guard-connected/route-audit.json'
        for x,y in [('palace-processional-linked','palace-guard-link'),('palace-guard-link','guard-vault-ring')]:
            edge(x,y,kind='retained-verified-assembly',receipt=prior)
        entry=key('palace-processional-linked')
    else:entry=key('r2-river-downstream')
    visited=set();todo=[entry]
    while todo:
        k=todo.pop()
        if k in visited:continue
        visited.add(k);todo.extend(graph[k]-visited)
    assert len(visited)==len(graph),(group,set(graph)-visited)
    return placements,recipes,routes,roots,graph,edges,entry
def audit(group):
    d=S/group;m=C.read(d/'assembly.json');a=C.read(d/'audit.json')
    placements,recipes,routes,roots,graph,edges,entry=assemble_graph(group,m,a)
    chunks={c['chunkId']:c for c in m['chunks']};support={s['chunkId']:s for s in m['physicalSupport']}
    records=[];refs={};dynamic=[]
    for k,p in placements.items():
        c=chunks[k];r=recipes[k];off=p.get('offsetENH',p.get('localOffset'))
        assets={x['assetId']:x for x in c['assets']};V=set();Sfiles=set()
        for asset in assets.values():
            sr=asset['source'];assert sr.get('licenseId') and sr.get('sourceRevision'),asset['assetId']
            source_path,_,fragment=sr['path'].partition('#');source=B.ROOT/source_path
            assert source.is_file(),sr['path']
            if fragment:assert any(x['id']==fragment for x in C.read(source)['assets']),sr['path']
            for l in asset['visual']['lods']:
                glb=file(l['uri']);V.add(glb)
                if glb not in refs:
                    j,b=C.parse_glb(glb.read_bytes());assert j['asset']['version']=='2.0' and j.get('meshes')
                    tex=[]
                    for im in j.get('images',[]):
                        if 'uri' not in im:continue
                        q=(glb.parent/im['uri']).resolve();assert PUB.resolve() in q.parents and q.is_file(),(glb,q)
                        tex.append(q)
                    refs[glb]=tex
                V.update(refs[glb])
            side=file(asset['collision']['uri']);Sfiles.add(side)
            sd=C.read(side);assert sd['schemaVersion']==1 and sd['assetId']==asset['assetId']
            assert asset['collision']['supportRequired']==bool(sd['floors'])
            for bb in sd['floors']+sd['colliders']:assert all(x<y for x,y in zip(bb['min'],bb['max'])),side
        if k in support:
            s=support[k];assert s['offsetENH']==off and s['authority']=='unbound'
            f=file(s['localSidecar']);Sfiles.add(f);sd=C.read(f);assert sd['floors']
        else:assert k in m.get('supportReviewOnly',[]),(group,k)
        for inst in c['instances']:
            assert 'stateBinding' not in inst,inst['instanceId']
            if assets[inst['assetId']]['kind'] in ('dynamic-interactive','continuous-visual'):
                dynamic.append(dict(chunkId=k,instanceId=inst['instanceId'],assetId=inst['assetId'],authority='unbound'))
        bounds=c['bounds'];span=[b-a for a,b in zip(bounds['min'],bounds['max'])]
        records.append(dict(chunkId=k,pack=p['pack'],bounds=bounds,spanENH=span,offsetENH=off,
          V=sorted(uri(q) for q in V),S=sorted(uri(q) for q in Sfiles),P=dict(recipe=str((roots[k]/'recipe.json').relative_to(B.SRC)).replace('\\','/'),routes=routes[k],rooms=[dict(id=x['id'],bounds=R.L.offset_points(x['bounds'],off)) for x in r['rooms']]),N=dict(authority='unbound',anchors={n:R.L.offset_points([v],off)[0] for n,v in r['anchors'].items()}),canonicalPlacementSupport=k in support))
    def workset(keys):
        selected=[x for x in records if x['chunkId'] in keys]
        V={v for x in selected for v in x['V']};Sset={s for x in selected for s in x['S']}
        return dict(chunks=sorted(keys),VFiles=len(V),VBytes=sum(file(x).stat().st_size for x in V),SFiles=len(Sset),SBytes=sum(file(x).stat().st_size for x in Sset),placedCost=R.cost([chunks[k] for k in sorted(keys)]),N='unbound; zero granted permissions')
    current={entry}|graph[entry];predicted=current|{n for k in current for n in graph[k]}
    alluris={u for r in records for k in ('V','S') for u in r[k]}
    resources=[dict(uri=u,bytes=file(u).stat().st_size,sha256=sha(file(u))) for u in sorted(alluris)]
    previews=[]
    for p in sorted((d/'previews').glob('*.json')):
        r=C.read(p);png=p.with_suffix('.png');assert png.is_file() and sha(png)==r['sha256'] and r['std']>3
        previews.append(str(p.relative_to(B.SRC)).replace('\\','/'))
    donor=m.get('externalDonor')
    external=None
    if donor:
        # Existing D native assets are referenced only by fixed commit;
        # do not copy into C's resource size or claim their canonical S.
        commit=donor['commit'];assets=[]
        for x in donor['assets']:
            l=next(v for v in x['visual']['lods'] if v['level']==0)
            name='public'+l['uri']
            raw=subprocess.check_output(['git','show',commit+':'+name],cwd=B.ROOT)
            assert raw[:4]==b'glTF'
            assets.append(dict(assetId=x['assetId'],sha256=hashlib.sha256(raw).hexdigest(),bytes=len(raw),uri=l['uri'],licenseId=x['source']['licenseId']))
        external=dict(commit=commit,assets=assets,homes=len(donor['homes']),required=donor['required'])
    C.dump(d/'review-index.json',dict(candidateOnly=True,group=group,sourceSelection='assembly.json',entry=entry,reachableChunks=len(graph),records=records,edges=edges,resources=resources,previewReceipts=previews,worksets=dict(current=workset(current),predicted=workset(predicted),total=workset(set(chunks))),dynamicCandidates=dynamic,externalDonor=external,oversizeChunks=[r['chunkId'] for r in records if max(r['spanENH'][:2])>64],scope='composed physical seam/route receipts and actual on-disk V/S estimates; retained base assembly receipts; not live path, network, GPU or authority'))
    print('REVIEW_INDEX',group,len(graph),len(edges),len(resources),len(current),len(predicted),len(previews),flush=True)
if __name__=='__main__':
    for g in sys.argv[1:] or GROUPS:
        assert g in GROUPS
        audit(g)
