"""One-time metadata-only migration of early R2 main-island manifests.
Same Pack.finish origin-union rule; GLBs, transforms and support unchanged."""
from sky_space_r2_common import *
p=BASE/'sky/main-island-r2';idx=load(p/'index.json');records={};n=0
for f in idx['chunks']:
    c=load(p/f);b=c['bounds'];lo=np.asarray(b['min']);hi=np.asarray(b['max'])
    for i in c['instances']:
        pos=np.asarray(i['transform']['position']);lo=np.minimum(lo,pos);hi=np.maximum(hi,pos)
    new={'min':lo.tolist(),'max':hi.tolist()}
    if b!=new:
        c['bounds']=new;dump(p/f,c);n+=1
    records[c['chunkId']]=new
r=load(p/'residency.json')
for c in r['cells']:
    k=c['chunkId'];b=records[k];lo=np.asarray(b['min']);hi=np.asarray(b['max'])
    c['P']=sorted(q for q,v in records.items() if q!=k and np.all(np.array(v['max'])>=lo-[64,64,8]) and np.all(np.array(v['min'])<=hi+[64,64,8]))
dump(p/'residency.json',r)
print('metadata-only repaired chunks',n,'; refreshed conservative neighbors',len(records),flush=True)
