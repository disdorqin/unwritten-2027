"""Incremental R4/R5 exact structural batch alternatives, reuse old 53+131.
Only selected packs. Baked UV2 regions remain separate, no dynamic props,
water, tracks, doors, runtime change or claim of measured FPS."""
from pathlib import Path
import importlib.util,collections
s=importlib.util.spec_from_file_location('h',Path(__file__).with_name('underground-hlod.py'));H=importlib.util.module_from_spec(s);s.loader.exec_module(H)
SRC=H.SRC/'r5/optimization';OUT=H.PUBLIC/'r5-hlod';S=H.SRC/'scale-r2'
groups=['mine-r5','river-r5','city-r5','palace-r5']
def safe(r):return r.startswith('wall-') or r in ('pillars','ceiling','floor','bank-revetment','dry-bridges','cave-overhang','vault-rock','stratified-rock','arch-bases','arch-capitals')
def main():
    selected={p['pack'] for g in groups for p in H.read(S/g/'assembly.json')['placements']}
    old=[]
    for p in [H.SRC/'hlod/catalog.json',S/'optimization/catalog.json']:
        old+=H.read(p)['groups']
    inherited={}
    for r in old:
        if r['scene'] not in selected:continue
        p=H.path_for(r['uri'])
        assert p.is_file() and H.sha(p.read_bytes())==r['sha256']
        key=(r['scene'],r['region'])
        # Prefer the later structural-only pass if both cover the same
        # room; never select two batches replacing overlapping instances.
        inherited[key]=r
    rows=[];hits=misses=0
    for name in sorted(selected):
        p=H.IN/name/(name+'.chunk.json')
        if not p.is_file():continue
        m=H.read(p);audit=H.read(H.SRC/'native-fusion'/name/'audit.json')
        assets={a['assetId']:a for a in m['assets']};instances={i['instanceId']:i for i in m['instances']}
        for region,ids in audit['regions'].items():
            if not safe(region) or (name,region) in inherited:continue
            bake=H.SRC/'native-lighting'/name/(region+'-bake.json')
            if bake.is_file():continue
            items=[]
            for iid in ids:
                i=instances[iid];a=assets[i['assetId']]
                if a['kind'] not in ('fixed-static','repeated-static'):continue
                if '.shell.' not in a['assetId'] and not any(x in a['assetId'].lower() for x in ('rock','pillar')):continue
                p0,d,b=H.source(a)
                if any(ma.get('alphaMode')=='BLEND' for ma in d['materials']):continue
                items.append((a,i))
            if len(items)<2:continue
            dst=OUT/name/(region+'.glb');receipt=SRC/name/(region+'.json')
            hashes=[H.sha(H.path_for(a['visual']['lods'][0]['uri']).read_bytes()) for a,i in items]
            dep=H.sha(H.canon([H.sha(Path(__file__).read_bytes()),H.sha(Path(H.__file__).read_bytes()),hashes,[i for a,i in items]]).encode())
            oldrow=H.read(receipt) if receipt.is_file() else {}
            if oldrow.get('dependencyHash')==dep and dst.is_file() and H.sha(dst.read_bytes())==oldrow.get('sha256'):row=oldrow;hits+=1
            else:
                row=H.merge(items,dst);row.update(scene=name,region=region,dependencyHash=dep,uri='/'+dst.relative_to(H.ROOT/'public').as_posix(),replaces=[i['instanceId'] for a,i in items],candidateOnly=True,scope='exact static structural alternative; no UV2 or authority',collision='independent original S remains selected')
                H.dump(receipt,row);misses+=1
            rows.append(row)
    def stats(x):return dict(groups=len(x),before=sum(r['primitivesBefore'] for r in x),after=sum(r['primitivesAfter'] for r in x),triangles=sum(r['triangles'] for r in x),bytes=sum(r['bytes'] for r in x))
    # Inherited batches remain alternatives, not automatic selections.
    # Exclude any batch that would replace a room with newly selected UV2.
    inherited=[r for r in inherited.values() if not (H.SRC/'native-lighting'/r['scene']/(r['region']+'-bake.json')).is_file() and safe(r['region'])]
    H.dump(SRC/'catalog.json',dict(candidateOnly=True,groups=rows,stats=stats(rows),cacheHits=hits,cacheMisses=misses,scope='new selected structural candidates only; uncompressed defaults'))
    H.dump(SRC/'inherited.json',dict(candidateOnly=True,groups=inherited,stats=stats(inherited),scope='immutable existing exact batches with selected source packs, not duplicated; UV2 regions excluded'))
    print('R5_OPT',stats(rows),hits,misses,'INHERITED',stats(inherited),flush=True)
if __name__=='__main__':main()
