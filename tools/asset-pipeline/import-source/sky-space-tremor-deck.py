"""Reconcile source playerclip with actual lower machine-deck floor geometry.
Extract a separate exact triangle support asset; never replace source brush
solids or use a render AABB. Offline candidate, no new runtime or authority.
"""
from pathlib import Path
from collections import defaultdict
import numpy as np
import json,math,hashlib,trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/space/usstremor-v1'
SP=SRC/'spatial-v1'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def dump(p,v):p.write_text(json.dumps(v,indent=2,allow_nan=False)+'\n',encoding='utf8')
idx=read(SRC/'index.json');col=read(SRC/'collision.json');sp=read(SP/'routes.json');dyn=read(SP/'dynamic-geometry.json')
planes=np.array(col['planes'],float);world=col['models'][0]['brushes']
def pc(a):return np.array(a)[...,[0,2,1]]*np.array([1,1,-1])
def enh(a):return np.array(a)[...,[0,2,1]]*np.array([1,-1,1])
def bound(q):
    lo=np.full(3,-np.inf);hi=np.full(3,np.inf)
    for n,d in zip(q[:,:3],q[:,3]):
        ax=int(np.argmax(abs(n)))
        if abs(abs(n[ax])-1)<1e-6 and np.linalg.norm(np.delete(n,ax))<1e-6:
            if n[ax]>0:hi[ax]=min(hi[ax],d)
            else:lo[ax]=max(lo[ax],-d)
    assert np.isfinite(lo).all() and np.isfinite(hi).all()
    return lo,hi
brs=[];clip=[]
clip_h=-12.21875
# Source metal floor band and exact existing playerclip footprints in the
# machine room section. This deliberately does not repair other decks.
area_lo=np.array([8,-46,-12.10]);area_hi=np.array([60,0,-11.60])
for br in world:
    q=planes[br['planes']];lo,hi=bound(q)
    brs.append((br['brush'],q,lo,hi))
    if br['contents']&0x10000 and abs(hi[2]-clip_h)<.03 and np.all(hi[:2]>=area_lo[:2]) and np.all(lo[:2]<=area_hi[:2]):clip.append((br['brush'],q,lo,hi))
assert len(clip)>0
by_model={m['model']:m for m in col['models']}
for d in dyn['doors']:
    for br in by_model[d['model']]['brushes']:
        q=planes[br['planes']].copy();q[:,3]+=q[:,:3]@np.array(d['openOffsetENH'])
        lo,hi=bound(q);brs.append((br['brush'],q,lo,hi))
# Buttons remain solid; the unmounted cargo lift cannot support the route.
for d in idx['dynamicModels']:
    if d['entityClass']!='func_button':continue
    for br in by_model[d['model']]['brushes']:
        q=planes[br['planes']];lo,hi=bound(q);brs.append((br['brush'],q,lo,hi))
R=.28;HEIGHT=1.8
def clear(e,n,h):
    p=np.array([e,n,h+HEIGHT/2+.025])
    for bid,q,lo,hi in brs:
        if not (lo[0]-R<=e<=hi[0]+R and lo[1]-R<=n<=hi[1]+R and lo[2]-HEIGHT/2<=p[2]<=hi[2]+HEIGHT/2):continue
        d=q[:,3]+R*np.linalg.norm(q[:,:2],axis=1)+HEIGHT/2*np.abs(q[:,2])
        if np.all(q[:,:3]@p<=d+1e-5):return False,bid
    return True,None
# Actual GLB floor primitives, preserve exact vertices and source provenance.
triangles=[];sources=[]
for c in idx['staticChunks']:
    o=np.array(c['originENH']);lo=o+c['boundsENH']['min'];hi=o+c['boundsENH']['max']
    if np.any(hi<area_lo) or np.any(lo>area_hi):continue
    f=ROOT/'public'/c['uri'].lstrip('/')
    assert hashlib.sha256(f.read_bytes()).hexdigest()==c['sha256']
    s=trimesh.load(f,force='scene',process=False)
    for node in s.graph.nodes_geometry:
        transform,geom=s.graph[node];m=s.geometry[geom].copy();m.apply_transform(transform);m.apply_translation(pc(o))
        material=getattr(m.visual.material,'name','')
        if not material.startswith('metal_01_lm'):continue
        t=enh(m.triangles);normal=m.face_normals[:,1]
        mask=(normal>=.98)&(t[:,:,2].min(axis=1)>=area_lo[2])&(t[:,:,2].max(axis=1)<=area_hi[2])&np.all(t.max(axis=1)[:,:2]>=area_lo[:2],axis=1)&np.all(t.min(axis=1)[:,:2]<=area_hi[:2],axis=1)
        if not mask.any():continue
        triangles.extend(t[mask]);sources.append({'cell':c['id'],'sha256':c['sha256'],'material':material,'triangles':int(mask.sum())})
assert triangles
# Independent S vertices/triangles, exact original source float32 coordinates
# transformed once. Dedup only identical 1e-6m vertices.
t=np.array(triangles);verts,inv=np.unique(np.round(t.reshape(-1,3),6),axis=0,return_inverse=True)
tri=inv.reshape(-1,3)
deck=trimesh.Trimesh(vertices=pc(verts),faces=tri,process=False)
assert len(deck.faces)>0
def clip_witness(e,n):
    p=np.array([e,n,clip_h])
    return next((bid for bid,q,lo,hi in clip if lo[0]-.001<=e<=hi[0]+.001 and lo[1]-.001<=n<=hi[1]+.001 and np.all(q[:,:3]@p<=q[:,3]+.001)),None)
def floor_heights(points):
    o=pc(np.array(points)+[0,0,1.0]);dr=np.tile([0,-1,0],(len(points),1))
    xyz,ids,_=deck.ray.intersects_location(o,dr,multiple_hits=True)
    h=np.full(len(points),-np.inf)
    for v,j in zip(xyz,ids):h[j]=max(h[j],v[1])
    return h
# Re-run actual path support and capsule tests at visible deck level.
results=[]
all_segments=[]
for r in sp['routes']:
    if r['status']!='offline-brush-clearance-witness':continue
    old=np.array([p[:3] for p in r['samples']],float)
    h=floor_heights(old)
    if not np.isfinite(h).all():print('missing center deck',r['from'],r['to'],int(np.isfinite(h).sum()),len(h),flush=True)
    assert np.isfinite(h).all()
    assert np.max(np.abs(h-old[:,2]))<.65
    path=np.column_stack([old[:,:2],h])
    probes=[];centers=[]
    for i,p in enumerate(path):
        d=path[min(i+1,len(path)-1),:2]-path[max(0,i-1),:2];d/=np.linalg.norm(d)
        side=np.array([-d[1],d[0],0])
        for off in [-R,0,R]:probes.append(np.array([p[0],p[1],old[i,2]])+side*off);centers.append(p[2])
    hh=floor_heights(probes)
    assert np.isfinite(hh).all(),(r['from'],r['to'],'missing shoulder')
    assert np.max(np.abs(hh-centers))<.08,(r['from'],r['to'],'shoulder delta')
    clips=[clip_witness(*p[:2]) for p in probes]
    assert all(c is not None for c in clips),(r['from'],r['to'],'original clip footprint shoulder missing')
    failures=[]
    for p in path:
        ok,bid=clear(*p)
        if not ok:failures.append((p.tolist(),bid))
    if failures:print('capsule FAIL',r['from'],r['to'],len(failures),failures[:8],flush=True)
    assert not failures,(r['from'],r['to'],failures[:8])
    max_rise=float(np.max(np.abs(np.diff(h))))
    assert max_rise<=.22
    # Horizontal physical mesh rays between adjacent samples, at three
    # lateral offsets and three body heights, with actual slope retained.
    for p,q in zip(path,path[1:]):
        d=q-p;side=np.array([-d[1],d[0],0]);side/=np.linalg.norm(side)
        L=np.linalg.norm(d)
        for off in [-R,0,R]:
            for ht in [.22,.95,1.7]:all_segments.append((r['from']+'-'+r['to'],pc(p+side*off+[0,0,ht]),pc(d/L),L))
    delta=h-old[:,2]
    results.append({'from':r['from'],'to':r['to'],'samples':path.tolist(),'sampleCount':len(path),'shoulderProbes':len(probes),'oldClipOffsetRange':[float(delta.min()),float(delta.max())],
        'maxSubstepRise':max_rise,'maxShoulderHeightDelta':float(np.max(np.abs(hh-centers))),'distanceMetres':float(np.linalg.norm(np.diff(path,axis=0),axis=1).sum()),'status':'exact-deck-and-source-brush-witness'})
    print('PASS corrected deck',r['from'],r['to'],len(path),'samples, actual offset',delta.min(),delta.max(),flush=True)
# Independently test visible mesh obstructions. Includes original open pose
# door GLBs; no lift/teleport or original game logic.
orig=np.array([s[1] for s in all_segments]);dirs=np.array([s[2] for s in all_segments]);lens=np.array([s[3] for s in all_segments])
ends=orig+dirs*lens[:,None];hit=np.full(len(orig),np.inf);owner=np.full(len(orig),'',dtype=object)
def check_mesh(m,name):
    lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(orig,ends)>=lo-.005,axis=1)&np.all(np.minimum(orig,ends)<=hi+.005,axis=1))
    if not len(ii):return
    xyz,k,_=m.ray.intersects_location(orig[ii],dirs[ii],multiple_hits=True)
    for p,j in zip(xyz,k):
        k=ii[j];d=np.dot(p-orig[k],dirs[k])
        if -.001<=d<=lens[k]+.001 and d<hit[k]:hit[k]=d;owner[k]=name
route_lo=np.minimum(orig,ends).min(axis=0);route_hi=np.maximum(orig,ends).max(axis=0)
for c in idx['staticChunks']:
    p=np.array(c['originENH']);lo=p+c['boundsENH']['min'];hi=p+c['boundsENH']['max'];low=pc([lo[0],hi[1],lo[2]]);high=pc([hi[0],lo[1],hi[2]])
    if np.any(high<route_lo-.01) or np.any(low>route_hi+.01):continue
    m=trimesh.load(ROOT/'public'/c['uri'].lstrip('/'),force='scene',process=False).to_mesh();m.apply_translation(pc(p));check_mesh(m,c['id'])
for d in dyn['doors']:
    if not d['visualAsset']:continue
    raw=next(m for m in idx['dynamicModels'] if m['model']==d['model'])['asset']
    p=np.array(d['openPlacementENH']);lo=p+raw['boundsENH']['min'];hi=p+raw['boundsENH']['max']
    low=pc([lo[0],hi[1],lo[2]]);high=pc([hi[0],lo[1],hi[2]])
    if np.any(high<route_lo-.01) or np.any(low>route_hi+.01):continue
    m=trimesh.load(ROOT/'public'/raw['uri'].lstrip('/'),force='scene',process=False).to_mesh();m.apply_translation(pc(p));check_mesh(m,'door-'+str(d['model']))
fail=[{'route':all_segments[i][0],'originPC':orig[i].tolist(),'object':owner[i],'distance':float(hit[i])} for i in np.flatnonzero(hit<=lens+.001)]
if fail:print('visual collisions',len(fail),fail[:12],flush=True)
assert not fail
# Export only after successful real geometry proof. Exact support independent
# of render; source clip footprint + triangle top required, not AABB.
dump(SP/'machine-deck-support.json',{'kind':'independent-exact-source-floor-triangles','frame':'source ENH metres; no canonical Weiyang placement','verticesENH':verts.tolist(),'triangles':tri.tolist(),'sourcePrimitives':sources,
   'sourceClipPlaneHeight':clip_h,'clipBrushIds':[b[0] for b in clip],'useRule':'actual triangle height within source clip footprint only; keep original convex brush obstacles; do not use visual bounds as support','offline':True})
dump(SP/'machine-deck-routes.json',{'sourceBspSha256':idx['bspSha256'],'radius':R,'height':HEIGHT,'support':'machine-deck-support.json','routes':results,'meshClearanceRays':len(orig),'meshClearanceFailures':0,'doorPose':'open candidate translated source brushes/meshes; no runtime','state':'offline actual visible floor + brush clearance; canonical placement/controller and dynamic behavior unverified'})
print('PASS exact deck',len(verts),'vertices,',len(tri),'triangles,',len(results),'routes,',sum(r['sampleCount'] for r in results),'centers,',sum(r['shoulderProbes'] for r in results),'shoulders,',len(orig),'actual mesh clearance rays',flush=True)
