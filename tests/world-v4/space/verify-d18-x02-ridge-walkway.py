"""Independent real GLTF/source-GLB support and clearance witness.
No terrain modification, no authority, no substitute chart mesh."""
from pathlib import Path
import json,math,hashlib,itertools
import numpy as np,trimesh
p=Path(__file__).with_name('verify-d12-selected-landings.py')
exec(compile(p.read_text(encoding='utf8').split("for d in act['candidateLandings']:")[0],str(p),'exec'))
D=ROOT/'assets-source/world-v4/space/d18-x02-ridge-walkway-v1'
v=read(D/'variant.json');design=read(ROOT/v['design']);side=read(ROOT/v['sidecar']);asset=ROOT/('public'+v['uri'])
assert sha(asset)==v['sha256'] and sha(ROOT/v['design'])==v['designSha256'] and sha(ROOT/v['sidecar'])==v['sidecarSha256']
assert side['surfaces']==design['surfaces'] and side['colliders']==design['blockers']
scene=trimesh.load(asset,force='scene',process=False);origin=np.array(v['transform']['position']);parts=design['parts'];visuals=[]
for m,role in zip(scene.geometry.values(),['deck','pier','guard']):
    pp=[p for p in parts if p['role']==role];x=enh(m.vertices)
    assert len(x)==8*len(pp) and len(m.faces)==12*len(pp)
    for i,p in enumerate(pp):
        vv=x[i*8:i*8+8];f=m.faces[i*12:i*12+12]-i*8;solid=trimesh.Trimesh(vertices=vv,faces=f,process=False)
        assert np.max(abs(vv-np.asarray(p['vertices'])))<1e-5 and solid.is_watertight and solid.is_winding_consistent and solid.volume>0,(role,i,solid.volume)
    visuals.append((role,trimesh.Trimesh(vertices=x+origin,faces=m.faces,process=False),role=='deck'))
assert len(parts)==133 and len(side['surfaces'])==6 and len(side['colliders'])==127
# Full source site identity, all nearby original visual assets.
site=v['site'];d=next(x for x in act['candidateLandings'] if x['candidateDomain']==site)
idx=read(ROOT/'assets-source/world-v4'/d['package']/'index.json')
route=np.array(design['waypointsEN']);ring=design['ringStartENH']
assert np.allclose(route[0],next(r for r in idx['routes'] if r['id']=='facility-interior')['pointsENH'][0][:2])
assert np.allclose(route[-1],ring[:2])
corr=read(B/'d19-approach-candidate-x02.json')
assert corr['sourceDigest']==design['sourceDigest'] and corr['meshHash']==design['meshHash']
gf=ROOT/'assets-source/world-v4'/d['package']/idx['heightGrid']['file'];assert sha(gf)==design['gridSha256'];grid=np.load(gf)
def h(e,n):
    x,y=np.floor(np.asarray(e)/2).astype(int),np.floor(np.asarray(n)/2).astype(int);u=e/2-x;v=n/2-y
    a,b,c,d=grid[x,y],grid[x+1,y],grid[x+1,y+1],grid[x,y+1]
    return a+np.where(v<=u,u*(b-a)+v*(c-b),v*(d-a)+u*(c-d))
offs=np.array([[0,0],[-.27,0],[.27,0],[0,-.27],[0,.27]]+[[.27*math.cos(k*math.pi/4),.27*math.sin(k*math.pi/4)] for k in [1,3,5,7]])
xy=np.concatenate([np.linspace(a,b,math.ceil(np.linalg.norm(b-a)/.1)+1)[:-1] for a,b in zip(route,route[1:])]+[route[-1:]])
N=len(xy);q=np.concatenate([xy+o for o in offs]);lo,hi=q.min(0)-.1,q.max(0)+.1
meshes=[];hashes={};cache={}
for id,p in R['placements'].items():
    if p['package']!=d['package']:continue
    a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri'];f=ROOT/('public'+uri)
    if uri not in hashes:hashes[uri]=sha(f);assert hashes[uri]==corr['resourceHashes'][uri]
    corners=place(np.array(list(itertools.product(*zip(a['visual']['bounds']['min'],a['visual']['bounds']['max'])))),p['compiledTransform'])
    if np.any(corners.max(0)[:2]<lo) or np.any(corners.min(0)[:2]>hi):continue
    if uri not in cache:
        m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh();cache[uri]=(enh(m.vertices),m.faces)
    x,f=cache[uri];meshes.append((id,trimesh.Trimesh(vertices=place(x,p['compiledTransform']),faces=f,process=False),a['collision']['supportRequired']))
meshes+=visuals
# Expected deck height from actual triangle surface, not a substitute
# for support: downward ray over all original and new physical meshes.
ground=h(q[:,0],q[:,1]);high=np.column_stack([q,np.full(len(q),50.)])
deck=50-ray(visuals[0][1],high,np.tile([0.,0.,-1.],(len(q),1)),40)
expected=np.maximum(ground,deck)
O=np.column_stack([q,expected+.35]);z=np.full(len(q),np.inf)
for id,m,s in meshes:
    if s:z=np.minimum(z,ray(m,O,np.tile([0.,0.,-1.],(len(O),1)),.8))
assert np.isfinite(z).all(),('missing source support',q[~np.isfinite(z)][:6].tolist())
feet=(O[:,2]-z).reshape(len(offs),N);height=feet.max(0);relief=float((feet.max(0)-feet.min(0)).max());step=float(abs(np.diff(height)).max())
assert relief<=.18 and step<=.18,(relief,step)
p=np.column_stack([xy,height]);head=np.column_stack([q,np.tile(height,len(offs))+.035])
for id,m,s in meshes:
    hit=ray(m,head,np.tile([0.,0.,1.],(len(head),1)),1.765)
    assert not np.isfinite(hit).any(),('head',id,head[np.isfinite(hit)][:5].tolist())
O=[];V=[];L=[]
for direction in [p,p[::-1]]:
    for a,b in zip(direction,direction[1:]):
        delta=b-a;l=np.linalg.norm(delta);assert l>0
        for off in offs:
            for h0 in [.25,.95,1.65]:O.append(a+[*off,h0]);V.append(delta/l);L.append(l)
O,V,L=np.array(O),np.array(V),np.array(L)
for id,m,s in meshes:
    hit=ray(m,O,V,L);assert not np.isfinite(hit).any(),('sweep',id,O[np.isfinite(hit)][:5].tolist())
assert abs(p[-1,2]-ring[2])<.08,(p[-1],ring)
result={'site':site,'status':'PASS_GEOMETRY','variantSha256':sha(D/'variant.json'),'visualSha256':v['sha256'],'sidecarSha256':v['sidecarSha256'],'sourceDigest':design['sourceDigest'],'meshHash':design['meshHash'],'ringStartENH':ring,'waypointsEN':route.tolist(),'startFootENH':p[0].tolist(),'endFootENH':p[-1].tolist(),'lengthM':float(sum(np.linalg.norm(b-a) for a,b in zip(route,route[1:]))),'parts':len(parts),'visualTriangles':sum(len(m.faces) for _,m,_ in visuals),'originalResources':len(hashes),'actualNearMeshes':len(meshes),'supportSamples':len(q),'headChecks':len(head),'sweepChecks':len(O),'maxFootprintReliefM':relief,'maxStepM':step,'maxDeckSlopeDegrees':design['designSlopeDeg'],'candidateOnly':True,'mountAllowed':False,'scope':'independent actual original GLB and new glTF finite sampled physical route; original terrain unchanged; real controller and authority separate'}
print('D18_X02_WALKWAY '+json.dumps(result,separators=(',',':')))
