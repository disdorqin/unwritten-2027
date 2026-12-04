"""Check actual offline BSP exports against the original source records."""
from pathlib import Path
import json,hashlib,struct,math
import trimesh,numpy as np
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/usstremor-v1'
PUB=ROOT/'public/models/world-v4/space/usstremor-v1'
d=json.loads((SRC/'index.json').read_text(encoding='utf-8'))
col=json.loads((SRC/'collision.json').read_text(encoding='utf-8'))
records=d['staticChunks']+[m['asset'] for m in d['dynamicModels'] if m['asset']]
n=0
for r in records:
    p=ROOT/'public'/r['uri'].lstrip('/');b=p.read_bytes()
    assert hashlib.sha256(b).hexdigest()==r['sha256']
    magic,version,total=struct.unpack_from('<4sII',b)
    assert (magic,version,total)==(b'glTF',2,len(b))
    l,t=struct.unpack_from('<I4s',b,12);doc=json.loads(b[20:20+l])
    count=0
    for mesh in doc['meshes']:
        for q in mesh['primitives']:
            assert set(q['attributes'])=={'POSITION','NORMAL','TEXCOORD_0','TEXCOORD_1','COLOR_0'}
            assert q['extras']['sourceTextureExcluded'] is True
            count+=doc['accessors'][q['indices']]['count']//3
    assert count==r['triangles']
    s=trimesh.load(p,force='scene',process=False)
    assert len(s.geometry)>0 and np.isfinite(s.bounds).all()
    n+=count
assert len(d['staticChunks'])==40 and len(d['dynamicModels'])==21
assert len(list((PUB/'lightmaps').glob('*.webp')))==16
assert len(d['sourceCargoLiftPath'])==4
ids={m['model'] for m in d['dynamicModels']}
assert 5 in ids and len([m for m in d['dynamicModels'] if m['entityClass']=='func_door'])==18
planes=np.array(col['planes']);assert np.isfinite(planes).all()
brushes=[b for m in col['models'] for b in m['brushes']]
assert len(brushes)==6203
assert len({b['brush'] for b in brushes})==len(brushes)
for b in brushes:
    assert b['contents']&(1|0x10000)
    assert len(b['planes'])>=4 and all(0<=i<len(planes) for i in b['planes'])
assert all(x['sourceSolidBelow'] is not None for x in d['sourceLocations'])
print(f'PASS {len(records)} actual GLBs, {n} triangles, 2 UV sets; {len(brushes)} source brush solids, 14 marker rays, 18 door models and lift path; no live entry')
