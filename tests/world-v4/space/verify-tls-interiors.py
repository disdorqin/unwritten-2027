"""Read-only artifact gate for the TLS interior candidates."""
from pathlib import Path
import json,hashlib,math
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/tls-v1/interiors-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
a=read(SRC/'assembly.json');r=read(SRC/'route-report.json');s=read(SRC/'support-triangles.json')
assert a['packs']==r['packs']
assets={x['id']:x for x in a['assets']}
for x in assets.values():
    p=ROOT/'public'/x['uri'].lstrip('/')
    assert p.stat().st_size==x['bytes'] and sha(p)==x['sha256']
for k,x in s.items():
    assert x['sourceSha256']==assets[k]['sha256']
    v=x['verticesENH'];f=x['triangles']
    assert v and f and all(len(t)==3 and all(math.isfinite(z) for z in t) for t in v)
    assert all(len(t)==3 and all(isinstance(z,int) and 0<=z<len(v) for z in t) for t in f)
assert {p['id'] for p in a['packs']}=={'ship-interior','research','industrial','habitat'}
for p in a['packs']:
    q=p['report']
    assert all(i['assetId'] in assets for i in p['instances'])
    assert q['pass'] and q['missingFloor']==q['blockedClearance']==q['blockedSweep']==0
    assert q['floorProbes']==q['clearanceProbes']==q['serializedSupportProbes']==q['sampleCount']*13
    assert q['serializedSupportMaxError']<=.002
    assert q['maxStepRise']<=.19 and q['maxFootprintRelief']<=.19
    if p['id']!='ship-interior':
        assert q['closedLeafBlocked']==q['closedLeafRays']==15
        assert p['openLeafPose']['assetId']=='entry-leaf'
        assert abs(p['openLeafPose']['yawRadians']+math.pi/2)<1e-9
    else:
        assert 'boarding not certified' in p['originalAftHatch']
assert sum(p['report']['floorProbes'] for p in a['packs'])==7293
assert sum(p['report']['sweepRays'] for p in a['packs'])==5013
print('PASS: 4 assembly candidates, actual resource hashes, support indices and route witnesses; 7293 floor + 7293 clearance + 5013 sweep, 45 closed-leaf probes; NOT a runtime gate.')
