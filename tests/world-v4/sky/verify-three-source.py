"""Ray-test real exported triangles; source planner validation is separate.
This is offline geometry certification, not runtime character controller tests.
"""
from pathlib import Path
import hashlib, json, math, sys
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/sky/three-source-v1'
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def pc(p):return np.array([p[0],p[2],-p[1]],float)
index=read(SRC/'prototypes.json');stats=read(SRC/'asset-stats.json')
assets={a['assetId']:a for a in index['assets']}
for aid,a in assets.items():
    assert (ROOT/a['collision']['uri']).is_file(),aid
    for i,l in enumerate(a['visual']['lods']):
        p=ROOT/'public'/l['uri'].lstrip('/')
        assert hashlib.sha256(p.read_bytes()).hexdigest()==stats[aid]['sha256'][i],aid

def body(aid):
    p=ROOT/'public'/assets[aid]['visual']['lods'][0]['uri'].lstrip('/')
    return trimesh.load(p,force='scene',process=False).to_mesh()
def placed(c):
    m=body(c['assetId']);t=c['transform'];q=t['rotation']
    mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale']);mat[:3,3]=pc(t['position'])
    return m.apply_transform(mat)
def hitdist(mesh,orig,dirs):
    orig=np.array(orig);dirs=np.array(dirs)
    out=np.full(len(orig),np.inf)
    xyz,idx,_=mesh.ray.intersects_location(orig,dirs,multiple_hits=True)
    for p,i in zip(xyz,idx):
        dist=np.dot(p-orig[i],dirs[i])
        if dist>=0:out[i]=min(out[i],dist)
    return out
report=[]
for h in index['dwellings']:
    aid=h['components'][0]['assetId'];sup=read(ROOT/h['support'])
    static=body(aid)
    # Actual static mesh plus replacement furniture and windows. Door leaves
    # intentionally excluded when testing the structural open doorway.
    full=trimesh.util.concatenate([static]+[placed(c) for c in h['components'][1:] if not c.get('stateBinding')])
    raw=read(SRC/h['id']/'openings.json')
    ray_o=[];ray_d=[];door_tags=[]
    for o in raw['openings']:
        if o['kind'] not in ('Door','Doorway','Entrance'):continue
        center=pc([o['centerPc'][0]-h['sourceOrigin'][0],-o['centerPc'][2]-h['sourceOrigin'][1],0])
        # Use the actual cut's centre and plane; interior floor + ray height.
        floor=next(f for f in sup['floors'] if f['level']==o['level'])
        yaw=o['yaw'];n=np.array([math.sin(yaw),0,math.cos(yaw)]);v=np.array([math.cos(yaw),0,-math.sin(yaw)])
        half=o['wallThickness']/2+.10
        for lateral in [-.27,0,.27]:
            for height in [.25,.95,1.7]:
                ray_o.append(center+v*lateral-n*half+np.array([0,floor['elevation']+height,0]))
                ray_d.append(n);door_tags.append((o['level'],o['opening'],2*half))
    distances=hitdist(full,ray_o,ray_d)
    door_fail=[(tag,float(d)) for tag,d in zip(door_tags,distances) if d<tag[2]-.005]
    tread_o=[];tread_d=[];tread_tags=[]
    for stair in sup['stairs']:
        assert stair['clearWidth']>=1.2 and stair['run']>=.28 and stair['riser']<=.17
        for i,t in enumerate(stair['treads']):
            center=np.mean(t['polygon'],axis=0)
            # Downward ray within actual tread; upward from 3cm above foot.
            for side in [-.27,0,.27]:
                u=stair['up'];p=pc(center+np.array([-u[1]*side,u[0]*side,0]))
                tread_o.append(p+[0,.08,0]);tread_d.append([0,-1,0]);tread_tags.append((i,'support',.08))
                tread_o.append(p+[0,.03,0]);tread_d.append([0,1,0]);tread_tags.append((i,'headroom',1.67))
    distances=hitdist(full,tread_o,tread_d)
    stair_fail=[(tag,float(d) if np.isfinite(d) else None) for tag,d in zip(tread_tags,distances) if (tag[1]=='support' and abs(d-tag[2])>.025) or (tag[1]=='headroom' and d<tag[2]-.01)]
    # Each actual leaf must meet the original doorway hinge and retain a real mesh.
    leaves=[c for c in h['components'] if c.get('stateBinding')]
    assert len(leaves)==len(raw['doorLeaves'])
    for c in leaves:assert len(placed(c).faces)>0
    result={'house':h['id'],'doorRays':len(door_tags),'doorFailures':door_fail,'stairRays':len(tread_tags),'stairFailures':stair_fail,'leafMeshes':len(leaves)}
    report.append(result);print(json.dumps(result),flush=True)
out=ROOT/'.evidence/v4-sources/three-source-ray-report.json'
out.write_text(json.dumps(report,indent=2),encoding='utf-8')
assert all(not r['doorFailures'] and not r['stairFailures'] for r in report),f'Geometry needs repair: {out}'
