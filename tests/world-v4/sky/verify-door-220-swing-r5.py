"""Check the revised outward leaf against actual fixed source meshes.
Sample vertex/face-centre arcs at 1 degree; closed/open exact route checks
are independently covered by the placed-route verifier. No runtime claim."""
from pathlib import Path
p=Path(__file__).with_name('verify-house-interiors-r4.py')
exec(compile(p.read_text(encoding='utf8').split('result=[]')[0],str(p),'exec'))
R5=ROOT/'assets-source/world-v4/review-d-r5/housing'
h=next(x for x in D['dwellings'] if x['id']=='house-220')
r=next(x for x in read(R5/'receipt.json')['masters'] if x['master']=='house-220')
src=S/'house-220';sup=read(ROOT/r['newSupport'])
body=trimesh.load(ROOT/'public/models/world-v4/sky/three-source-v1/house-220/d-r5-aligned/static.glb',force='scene',process=False,skip_materials=True).to_mesh()
leafid='house-220-door-0';leafpart=next(x for x in h['components'] if x['instanceId']==leafid)
m=asset(leafpart['assetId']);hinge=np.array(leafpart['transform']['position'])
door=read(R5/'house-220/door-0.json')
parts=[body]
for c in h['components'][1:]:
    if c['instanceId']==leafid:continue
    # Other door at its original fully closed pose.
    parts.append(placed(c))
fixed=trimesh.util.concatenate(parts);ray_cache.clear()
v=enh(np.vstack([m.vertices,m.triangles_center]))
v=v[(np.linalg.norm(v[:,:2],axis=1)>.085)&(v[:,2]>.025)&(v[:,2]<door['height']-.012)]
def pos(a):
    e,n,z=v.T
    return np.column_stack([e*np.cos(a)-n*np.sin(a),e*np.sin(a)+n*np.cos(a),z])+hinge
angles=np.linspace(door['closedYaw'],door['openYaw'],int(round(abs(math.degrees(door['openYaw']-door['closedYaw']))))+1)
count=0;hits=[]
for a,b in zip(angles,angles[1:]):
    q=pos(a);w=pos(b);d=w-q;L=np.linalg.norm(d,axis=1);dir=d/np.maximum(1e-9,L[:,None])
    z=hit(fixed,pc(q),pc(dir),L)
    bad=np.flatnonzero(np.isfinite(z)&(z>.001))
    for k in bad[:2]:hits.append({'angleDeg':float(np.degrees(a-door['closedYaw'])),'pointENH':q[k].tolist(),'distance':float(z[k])})
    count+=len(q)
report={'source':'real revised house-220 mesh, original leaf GLB and all other actual closed fixture meshes','angles':len(angles),'samples':count,'collisions':hits,'result':'pass sampled non-hinge vertex/face-centre arcs' if not hits else 'failed sampled arc; open/closed endpoint witnesses only','exclusions':'within 8.5cm hinge, lowest 2.5cm, highest 1.2cm of door; not full swept-volume/physics proof'}
(R5/'door-220-swing.json').write_text(json.dumps(report,indent=2)+'\n',encoding='utf8')
print(json.dumps({**report,'collisions':hits[:5]}),flush=True)
assert not hits,'outward swing sampled collision'
