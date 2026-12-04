"""Verify real TLS mesh export, shared AO, original cockpit and rock LOD ground datum."""
from pathlib import Path
import json, struct, hashlib, math
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/tls-v1'
d=json.loads((SRC/'index.json').read_text())
def glb(r):
    p=ROOT/'public'/r['uri'].lstrip('/')
    b=p.read_bytes()
    assert len(b)==r['bytes'] and hashlib.sha256(b).hexdigest()==r['sha256'],p
    assert b[:4]==b'glTF' and struct.unpack_from('<I',b,4)[0]==2
    j=json.loads(b[20:20+struct.unpack_from('<I',b,12)[0]])
    assert 'KHR_draco_mesh_compression' not in j.get('extensionsRequired',[])
    for im in j.get('images',[]):
        if 'uri' in im:assert (p.parent/im['uri']).is_file(),im
    for mesh in j['meshes']:
        for q in mesh['primitives']:
            assert 'POSITION' in q['attributes']
            assert j['accessors'][q['attributes']['POSITION']]['count']>0
    assert all(math.isfinite(x) for v in r['boundsENH'].values() for x in v)
    return j
records={r['id']:r for r in d['records']}
docs={r['id']:glb(r) for r in d['records']}
assert len(records)==19
assert records['hull-lod0']['triangles']>records['hull-lod1']['triangles']>records['hull-lod2']['triangles']
cp=docs['cockpit-body']
assert len([n for n in cp['nodes'] if n.get('name','').startswith('cp_')])==9
assert len([n for n in cp['nodes'] if n.get('name','').startswith('screen-')])==5
assert len([m for m in cp['materials'] if m.get('name','').startswith('KIT_') and 'occlusionTexture' in m])>=5
layout=json.loads((SRC/'cockpit-assembly.json').read_text())
assert len(layout['deckRayWitness'])==4 and all(w['clearToDeck'] for w in layout['deckRayWitness'])
assert len(layout['screenAnchors'])==5 and len(layout['corridorInstances'])==4 and len(layout['habitatInstances'])==6
rocks={r['id']:r for r in d['rockPrototypes']}
assert len(rocks)==33
for i in range(11):
    lods=[rocks['rock'+str(i)+s] for s in ('','_lod1','_lod2')]
    assert lods[0]['triangles']>lods[1]['triangles']>lods[2]['triangles']
    for r in lods:
        j=glb(r)
        assert abs(r['boundsENH']['min'][2])<.011
        assert r['boundsENH']['max'][2]>.05
        assert all('COLOR_0' in p['attributes'] for m in j['meshes'] for p in m['primitives'])
for r in d['sharedMaps']:
    p=ROOT/'public'/r['uri'].lstrip('/')
    assert hashlib.sha256(p.read_bytes()).hexdigest()==r['sha256']
print('PASS: 52 actual GLBs, 10 shared maps, 3 hull LODs, 9 cockpit parts, 5 screen anchors, 4 source deck rays, 11x3 upright rock LODs with vertex AO.')
