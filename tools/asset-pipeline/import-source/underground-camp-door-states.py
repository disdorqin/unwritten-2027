"""Reuse the C05 exact leaf/sweep implementation for the four P01 camp doors.
Separate candidate, no frozen geometry, authority or registry modification."""
from pathlib import Path
import importlib.util,json,math,hashlib
import numpy as np
p=Path(__file__).with_name('underground-c05-doors.py')
spec=importlib.util.spec_from_file_location('c05',p)
C=importlib.util.module_from_spec(spec);spec.loader.exec_module(C)
ROOT=C.B.ROOT
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return json.loads(p.read_text(encoding='utf8'))
regfile=ROOT/'public/models/world-v4/underground/runtime/c-p01-closed.registry.json'
reg=read(regfile);packs=['camp-dormitory','camp-canteen','camp-tool-house','camp-infirmary']
rows=[]
for pack in packs:
    proof=C.model(pack)
    print('CAMP_DOOR',pack,proof['best'],flush=True)
    chunk=next(c for c in reg['chunks'] if c['chunkId']=='uw.c.connected.'+pack)
    asset=reg['sharedAssets'][proof['assetId']]
    instance=next(i for i in chunk['instances'] if i['assetId']==asset['assetId'])
    t=instance['transform'];q=t['rotation'];theta=2*math.atan2(q[2],q[3]);rot=C.S.yaw_matrix(theta)
    assert proof['sourceSha256']==asset['visual']['lods'][0]['sha256']
    cpath=ROOT/'public'/asset['collision']['uri'].lstrip('/')
    assert sha(cpath.read_bytes())==asset['collision']['sha256']
    h=np.array(proof['hinge'])
    row=dict(chunkId=chunk['chunkId'],domainId=chunk['domainId'],instanceId=instance['instanceId'],assetId=asset['assetId'],
             sourceVisualSha256=proof['sourceSha256'],collisionSha256=asset['collision']['sha256'],sourceTransform=t,proof=proof)
    if proof['best']:
        shift=np.array(proof['best']['shift']);poses={}
        for key,angle in [('closed',-math.pi/2),('open',0)]:
            pos=np.array(t['position'])+rot@(h+shift-C.S.yaw_matrix(angle)@h)
            poses[key]=dict(position=pos.tolist(),rotation=[0,0,math.sin((theta+angle)/2),math.cos((theta+angle)/2)],scale=t['scale'])
        row['poses']=poses
        row['worldHinge']=(np.array(t['position'])+rot@(h+shift)).tolist()
        portal=proof['portal']['point']
        row['portalPoint']=(np.array(t['position'])+rot@np.array(portal)).tolist()
        row['outside']=(np.array(t['position'])+rot@(np.array(portal)+[0,-.75,0])).tolist()
        row['inside']=(np.array(t['position'])+rot@(np.array(portal)+[0,.75,0])).tolist()
    rows.append(row)
report=dict(schemaVersion=1,selectionId='c-p01-closed',registrySha256=sha(regfile.read_bytes()),authority='none',candidateOnly=True,
            sourceAlgorithmSha256=sha(p.read_bytes()),rows=rows)
out=ROOT/'public/models/world-v4/underground/runtime/c-p01-closed.camp-door-states.json'
out.write_text(json.dumps(report,separators=(',',':'))+'\n',encoding='utf8')
print('CAMP_DOOR_PIN',sha(out.read_bytes()),'passed',sum('poses' in r for r in rows),flush=True)
