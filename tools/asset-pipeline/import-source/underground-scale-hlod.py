"""R2/R3 incremental static batching, using the existing exact HLOD merger.
Only the currently selected new structural assets, never old reviewed bakes,
rails/turntables, doors, water, quest sites, or movable props."""
from pathlib import Path
import importlib.util,sys
spec=importlib.util.spec_from_file_location('hlod',Path(__file__).with_name('underground-hlod.py'))
H=importlib.util.module_from_spec(spec);spec.loader.exec_module(H)
S=H.SRC/'scale-r2';OUT=H.PUBLIC/'scale-hlod';RECEIPTS=S/'optimization'
GROUPS=('mine-r3-reviewed','river-r3','city-r3','palace-r3')
def safe_region(name):
    return name.startswith('wall-') or name in ('pillars','ceiling','floor','bank-revetment','dry-bridges')
def run(group):
    a=H.read(S/group/'assembly.json')
    names=sorted({p['pack'] for p in a['placements'] if p['pack'].startswith(('r2-','r3-'))})
    rows=[];hits=misses=0
    for name in names:
        manifest=H.read(H.IN/name/(name+'.chunk.json'));audit=H.read(H.SRC/'native-fusion'/name/'audit.json')
        assets={a['assetId']:a for a in manifest['assets']};instances={i['instanceId']:i for i in manifest['instances']}
        for region,ids in sorted(audit['regions'].items()):
            if not safe_region(region):continue
            items=[]
            for iid in ids:
                i=instances[iid];a=assets[i['assetId']]
                if a['kind'] not in ('fixed-static','repeated-static'):continue
                # Only known structural native prototypes or own shell.
                aid=a['assetId'].lower()
                if '.shell.' not in aid and not any(x in aid for x in ('rock','pillar')):continue
                p,d,b=H.source(a)
                if any(m.get('alphaMode')=='BLEND' for m in d['materials']):continue
                items.append((a,i))
            if len(items)<2:continue
            dst=OUT/name/(region+'.glb');receipt=RECEIPTS/name/(region+'.json')
            hashes=[H.sha(H.path_for(a['visual']['lods'][0]['uri']).read_bytes()) for a,i in items]
            deps=H.sha(H.canon([H.sha(Path(H.__file__).read_bytes()),H.sha(Path(__file__).read_bytes()),hashes,[i for a,i in items]]).encode())
            old=H.read(receipt) if receipt.exists() else {}
            if old.get('dependencyHash')==deps and dst.is_file() and H.sha(dst.read_bytes())==old.get('sha256'):
                row=old;hits+=1
            else:
                row=H.merge(items,dst);row.update(scene=name,region=region,dependencyHash=deps,uri='/'+str(dst.relative_to(H.ROOT/'public')).replace('\\','/'),replaces=[i['instanceId'] for a,i in items],candidateOnly=True,scope='structural static batch only; no collision/state',collision='independent sidecars unchanged')
                H.dump(receipt,row);misses+=1
            rows.append(row)
    H.dump(RECEIPTS/(group+'.json'),dict(group=group,selectedPacks=names,groups=rows,cacheHits=hits,cacheMisses=misses))
    print('SCALE_HLOD',group,len(rows),sum(r['primitivesBefore'] for r in rows),sum(r['primitivesAfter'] for r in rows),hits,misses,flush=True)
def main():
    for g in sys.argv[1:] or GROUPS:run(g)
    if not all((RECEIPTS/(g+'.json')).is_file() for g in GROUPS):return
    groups={r['uri']:r for g in GROUPS for r in H.read(RECEIPTS/(g+'.json'))['groups']}
    rows=list(groups.values())
    H.dump(RECEIPTS/'catalog.json',dict(candidateOnly=True,groups=rows,stats=dict(groups=len(rows),before=sum(x['primitivesBefore'] for x in rows),after=sum(x['primitivesAfter'] for x in rows),triangles=sum(x['triangles'] for x in rows),bytes=sum(x['bytes'] for x in rows)),scope='incremental selected R2/R3 structural batches; exact triangles, no UV2 or runtime swap'))
if __name__=='__main__':main()
