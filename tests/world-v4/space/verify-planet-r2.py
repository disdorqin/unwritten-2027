"""Read actual six candidate GLBs, sidecars and route samples. No runtime."""
from pathlib import Path
import numpy as np,trimesh,json,math,hashlib,sys,itertools
ROOT=Path(__file__).resolve().parents[3]
BASE=ROOT/'assets-source/world-v4/alien'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def pc(a):return np.asarray(a)[...,[0,2,1]]*[1,1,-1]
def enh(a):return np.asarray(a)[...,[0,2,1]]*[1,-1,1]
cache={}
def mesh(uri):
    if uri not in cache:cache[uri]=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
    return cache[uri].copy()
def transform(i,m):
    t=i['transform'];q=t['rotation'];mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale']);mat[:3,3]=pc(t['position']);m.apply_transform(mat);return m
def bounds(i,a):
    t=i['transform'];q=t['rotation'];b=a['visual']['bounds'];v=pc(np.array(list(itertools.product(*zip(b['min'],b['max'])))))
    m=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]]);m[:3,:3]@=np.diag(t['scale']);m[:3,3]=pc(t['position'])
    x=trimesh.transform_points(v,m);return x.min(0),x.max(0)
def ray(m,o,d,L):
    end=o+d*L[:,None];lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1));out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];dist=np.dot(p-o[k],d[k])
            if -.001<=dist<=L[k]+.001:out[k]=min(out[k],max(0,dist))
    return out
def verify(p):
    d=read(p/'index.json');s=read(p/'asset-stats.json');assets={};instances=[]
    assert d['registry'].startswith('unregistered') and d['extentEN']==[0,0,512,512]
    assert d['landingCandidateENH']==d['returnCandidateENH']
    assert len(d['pois'])>=3 and len(d['chunks'])==64 and len(d['oldDomainsProtected'])==2
    assert len({q['id'] for q in d['pois']})==len(d['pois'])
    f=p/d['heightGrid']['file'];assert sha(f)==d['heightGrid']['sha256'];Z=np.load(f,allow_pickle=False);assert Z.shape==(257,257)
    for file in d['chunks']:
        c=read(p/file)
        assert c['domainId']==d['domainId']=='candidate-'+d['id']
        for a in c['assets']:
            if a['assetId'] in assets:assert assets[a['assetId']]==a
            assets[a['assetId']]=a
        instances+=c['instances']
    assert len({i['instanceId'] for i in instances})==len(instances)==d['instanceCount']
    for id,rr in s.items():
        for r in rr:
            f=ROOT/'public'/r['uri'].lstrip('/');assert f.stat().st_size==r['bytes'] and sha(f)==r['sha256']
    borders=0;terrain_tris=[0,0]
    for i in instances:
        if not i['instanceId'].startswith('terrain-'):continue
        _,e,n=i['instanceId'].split('-');e,n=int(e),int(n);a=assets[i['assetId']];cp=read(ROOT/a['collision']['uri'])
        h=np.asarray(cp['heightsEN']);assert np.array_equal(h.astype(np.float32),Z[e*32:e*32+33,n*32:n*32+33])
        for k,r in enumerate(a['visual']['lods']):
            m=mesh(r['uri']);v=enh(m.vertices);terrain_tris[k]+=len(m.faces)
            ij=np.rint(v[:,:2]/2).astype(int)
            assert np.max(abs(v[:,:2]-ij*2))<1e-5
            assert np.max(abs(v[:,2]-h[ij[:,0],ij[:,1]]))<1e-5
            # Both LOD borders contain every original 2m sample.
            b={(int(i),int(j)) for i,j in ij if i in [0,32] or j in [0,32]}
            assert len(b)==128,(p.name,e,n,k,len(b))
            borders+=len(b)
    # Actual world transform, including fully open original hinged leaf.
    for i in instances:
        if i['instanceId'] in d['openLeafPoses']:i['transform']=d['openLeafPoses'][i['instanceId']]
    samples=[];tags=[];sides=[];segments=[]
    for r in d['routes']:
        pp=np.asarray(r['pointsENH'],float);ids=[]
        step=.1 if r['id']=='facility-interior' else .65
        for j,(a,b) in enumerate(zip(pp,pp[1:])):
            v=b-a;L=np.linalg.norm(v);N=max(1,math.ceil(L/step));side=np.array([-v[1],v[0],0])/L
            for k in range(N+1):
                if j and k==0:continue
                ids.append(len(samples));samples.append(a+v*k/N);sides.append(side);tags.append(r['id'])
        segments.append(ids)
    points=np.asarray(samples);side=np.asarray(sides)
    q=np.concatenate([points+side*x for x in [-.28,0,.28]])
    o=pc(q+[0,0,.32]);v=np.tile([0,-1,0],(len(o),1));L=np.full(len(o),.62)
    # Restrict mesh loads to actual route envelopes, never entire world.
    minp=pc(points).min(0)-[1,.5,1];maxp=pc(points).max(0)+[1,2,1]
    near=[];support=np.full(len(o),np.inf)
    for i in instances:
        a=assets[i['assetId']];lo,hi=bounds(i,a)
        if np.any(hi<minp) or np.any(lo>maxp):continue
        m=transform(i,mesh(a['visual']['lods'][0]['uri']));near.append((i['instanceId'],m))
        if a['collision']['supportRequired']:
            support=np.minimum(support,ray(m,o,v,L))
    bad=np.flatnonzero(~np.isfinite(support))
    assert not len(bad),(p.name,'missing floor',[(tags[k%len(points)],q[k].tolist()) for k in bad[:12]])
    heights=(o[:,1]-support).reshape(3,-1);assert np.max(abs(heights-heights[1]))<=.19
    foot=q.copy();foot[:,2]=heights.ravel()
    o=pc(foot+[0,0,.035]);v=np.tile([0,1,0],(len(o),1));L=np.full(len(o),1.765)
    best=np.full(len(o),np.inf);owner=np.full(len(o),'',object)
    for id,m in near:
        z=ray(m,o,v,L);ok=z<best;best[ok]=z[ok];owner[ok]=id
    bad=np.flatnonzero(np.isfinite(best))
    assert not len(bad),(p.name,'body clearance',[(tags[k%len(points)],foot[k].tolist(),owner[k],float(best[k])) for k in bad[:15]])
    f=points.copy();f[:,2]=heights[1]
    o=[];v=[];L=[];rt=[]
    for ids in segments:
        for k,j in zip(ids,ids[1:]):
            a,b=f[k],f[j];delta=b-a;length=np.linalg.norm(delta);assert abs(delta[2])<=.22,(p.name,a,b)
            if length<1e-9:continue
            for off in [-.28,0,.28]:
                for h in [.22,.95,1.7]:
                    o.append(pc(a+side[k]*off+[0,0,h]));v.append(pc(delta/length));L.append(length);rt.append((tags[k],a.tolist(),off,h))
    o,v,L=np.array(o),np.array(v),np.array(L);best=np.full(len(o),np.inf);owner=np.full(len(o),'',object)
    for id,m in near:
        z=ray(m,o,v,L);ok=z<best;best[ok]=z[ok];owner[ok]=id
    bad=np.flatnonzero(np.isfinite(best))
    assert not len(bad),(p.name,'sweep',[(rt[k],owner[k],float(best[k])) for k in bad[:15]])
    print('PASS',p.name,'64 tiles',terrain_tris,'tris near/far',borders,'exact border samples',len(q),'support/head pairs',len(o),'sweep rays',len(near),'nearby actual meshes',flush=True)
    return {'id':d['id'],'terrainTrianglesNearFar':terrain_tris,'exactBorderSamples':borders,'routeFloorHeadPairs':len(q),'routeSweepRays':len(o),'nearbyMeshes':len(near),'status':'offline sampled geometry, no runtime'}
ids=sys.argv[1:] or ['x01','x03','x05']
reports=[]
for id in ids:
    p=next(p for p in BASE.glob(id+'-*') if (p/'height-grid.npy').is_file());reports.append(verify(p))
    cache.clear()
print(json.dumps(reports),flush=True)
