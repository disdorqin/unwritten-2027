"""Read back R4 vestibules, sealed approaches and old BSP clearance.
Only the two new approach routes can be traversed; old hull stays closed."""
from pathlib import Path
p=Path(__file__).with_name('verify-station-expedition-r3.py')
exec(compile(p.read_text(encoding='utf8').split('counts=[]')[0],str(p),'exec'))
J=read(B/'weiyang-expedition-r3/r4-joint-frames.json')
def transform(q,f):
    a=f['yawRadians'];e,n,h=np.asarray(q).T
    return np.column_stack([e*np.cos(a)-n*np.sin(a),e*np.sin(a)+n*np.cos(a),h])+f['translationENH']
for key in ['service','tremor']:
    f=J[key];q=np.array([c['localENH'] for c in f['controls']]);w=np.array([c['worldENH'] for c in f['controls']])
    assert np.linalg.norm(np.cross(q[1]-q[0],q[2]-q[0]))>1
    assert np.allclose(transform(q,f),w,atol=1e-9)
    assert np.allclose(np.linalg.norm(q[:,None]-q,axis=-1),np.linalg.norm(w[:,None]-w,axis=-1),atol=1e-9)
counts=[verify(r,rev) for r in D['r4InterfaceRoutes'] for rev in [False,True]]
# Independent west door blockers and whole motion against actual frame/vestibule.
for h in [-6,0]:
    for s in [-1,1]:
        k=f'west-leaf-{h}-{s}';i=I[k];m=mesh(i,i['transform']);c=np.array(i['transform']['position']);b=np.array(opens[k]['position'])
        o=pc(np.array([[-23.7,c[1],h+.8],[-23.7,c[1],h+1.65]]))
        assert np.isfinite(ray(m,o,np.tile([-1,0,0],(2,1)),1.2)).all(),k
        v=enh(m.vertices);o=pc(v);dr=pc((b-c)/np.linalg.norm(b-c))
        for id in [f'spine-{h}',f'r4-west-vestibule-{h}']:
            z=ray(mesh(I[id]),o,np.tile(dr,(len(o),1)),np.linalg.norm(b-c))
            assert not np.isfinite(z).any(),(k,id,'leaf motion')
for name,pos,dir in [('r4-canonical-cap',[-46.35,0,-6],[-1,0,0]),('r4-tremor-cap',[-34,-136.1,0],[0,-1,0])]:
    o=pc(np.array([np.array(pos)+[0,0,h] for h in [.25,.95,1.7]]));v=np.tile(pc(dir),(3,1))
    assert np.isfinite(ray(mesh(I[name]),o,v,1.2)).all(),name
# Keep the original source BSP intact, compare real new mesh point samples
# with source world brush volume, including door closed/open bounds.
src=B/'usstremor-v1';idx=read(src/'index.json');col=read(src/'collision.json');dyn=read(src/'spatial-v1/dynamic-geometry.json')
assert idx['bspSha256']==read(B/'weiyang-tremor-r2/index.json')['sourceBspSha256']
f=J['service'];t=J['tremor'];allp=[]
for id in I:
    if not id.startswith('r4-'):continue
    m=mesh(I[id]);v=enh(np.concatenate([m.vertices,m.triangles_center,(m.triangles[:,0]+m.triangles[:,1])/2,(m.triangles[:,1]+m.triangles[:,2])/2,(m.triangles[:,0]+m.triangles[:,2])/2]))
    allp.append(transform(v,f)-t['translationENH'])
q=np.concatenate(allp);bounds=(q.min(0),q.max(0))
planes=np.array(col['planes']);bad=[];checked=0
for model in col['models']:
    shifts=[np.zeros(3)]
    doors=[d for d in dyn['doors'] if d['model']==model['model']]
    if doors:shifts.append(np.array(doors[0]['openOffsetENH']))
    for shift in shifts:
        for br in model['brushes']:
            pl=planes[br['planes']].copy();pl[:,3]+=pl[:,:3]@shift
            lo=np.full(3,-np.inf);hi=np.full(3,np.inf)
            for n,d in zip(pl[:,:3],pl[:,3]):
                j=int(np.argmax(abs(n)))
                if abs(abs(n[j])-1)<1e-6 and np.linalg.norm(np.delete(n,j))<1e-6:
                    if n[j]>0:hi[j]=min(hi[j],d)
                    else:lo[j]=max(lo[j],-d)
            if np.any(lo>bounds[1]) or np.any(hi<bounds[0]):continue
            ids=np.flatnonzero(np.all(q>lo+.003,1)&np.all(q<hi-.003,1))
            if len(ids):
                checked+=len(ids);hit=ids[np.all(q[ids]@pl[:,:3].T<pl[:,3]-.003,1)]
                if len(hit):bad.append((br['brush'],q[hit[:2]].tolist()))
assert not bad,bad[:10]
# Sample original visual vertices and triangle centroids in new approach
# volume, never delete original brush or face. Broad-phase excludes other decks.
new=[]
for k in I:
    if k.startswith('r4-'):
        m=mesh(I[k]);v=transform(enh(m.vertices),f)-t['translationENH'];new.append((k,v.min(0),v.max(0)))
for rec in idx['staticChunks']:
    origin=np.array(rec['originENH']);a=origin+rec['boundsENH']['min'];b=origin+rec['boundsENH']['max']
    candidates=[(id,l,h) for id,l,h in new if np.all(a<=h) and np.all(b>=l)]
    if not candidates:continue
    file=ROOT/'public'/rec['uri'].lstrip('/');assert hashlib.sha256(file.read_bytes()).hexdigest()==rec['sha256']
    m=trimesh.load(file,force='scene',process=False,skip_materials=True).to_mesh()
    v=enh(np.concatenate([m.vertices,m.triangles_center]))+origin
    for id,l,h in candidates:
        hits=np.flatnonzero(np.all(v>l+.005,1)&np.all(v<h-.005,1))
        assert not len(hits),(id,rec['id'],'old mesh overlaps new corridor envelope',v[hits[:4]].tolist())
print('PASS R4 2 approaches both directions',np.sum(counts,axis=0).tolist(),'4 moving leaves, 2 sealed caps, 6 non-collinear control points; source brush candidate probes',checked,flush=True)
print('Canonical and Tremor endpoints remain physically sealed; no cross-hull movement claim.',flush=True)
