"""Preserve exact original triangles in the X04 landing/return band.
Use the existing 2m samples and vertex colors; no height editing.
Only three far tiles are changed, with exact shared edges."""
from sky_space_r2_common import *
from scipy.spatial import Delaunay
folder=BASE/'alien/x04-garden-pillar-sanctuary';d=load(folder/'index.json');s=load(folder/'asset-stats.json')
for i in [2,3,4]:
    j=2;key=f'terrain-{i}-{j}';aid='uw.alien.'+folder.name+'.'+key
    a,b=s[aid];file=PUBLIC/a['uri'].lstrip('/')
    m=trimesh.load(file,force='scene',process=False,skip_materials=True).to_mesh()
    v=enh(m.vertices);col=np.asarray(m.visual.vertex_colors)
    # source indexing is established by exact grid coordinates, not GLB order.
    order=np.lexsort((v[:,1],v[:,0]));v=v[order];col=col[order]
    assert len(v)==1089 and np.allclose(v[:,:2],[[e*2,n*2] for e in range(33) for n in range(33)])
    xy=v[:,:2];faces=[]
    # n=36..46m in local tile contains touchdown/return path + margin.
    for n0,n1 in [(0,36),(46,64)]:
        ids=np.flatnonzero((xy[:,1]>=n0)&(xy[:,1]<=n1)&((xy[:,1]==n0)|(xy[:,1]==n1)|(xy[:,0]==0)|(xy[:,0]==64)|((xy[:,0]%8==0)&(xy[:,1]%8==0))))
        ff=ids[Delaunay(xy[ids]).simplices]
        q=v[ff];normal=np.cross(q[:,1]-q[:,0],q[:,2]-q[:,0]);ff[normal[:,2]<0]=ff[normal[:,2]<0][:,[0,2,1]]
        faces.extend(ff.tolist())
    for e in range(32):
        for n in range(18,23):
            k=e*33+n;faces.extend([[k,k+33,k+34],[k,k+34,k+1]])
    ff=np.array(faces);ids=np.unique(ff);remap=np.full(len(v),-1,int);remap[ids]=np.arange(len(ids))
    far=trimesh.Trimesh(vertices=pc(v[ids]),faces=remap[ff],vertex_colors=col[ids],process=False)
    p=PUBLIC/b['uri'].lstrip('/');p.write_bytes(trimesh.Scene(far).export(file_type='glb'))
    b.update(sha256=sha(p),bytes=p.stat().st_size,triangles=len(ff),bounds={'min':v[ids].min(0).tolist(),'max':v[ids].max(0).tolist()})
    revision=hashlib.sha256((a['sha256']+b['sha256']).encode()).hexdigest()[:16]
    for f in d['chunks']:
        cp=folder/f;c=load(cp);dirty=False
        for a0 in c['assets']:
            if a0['assetId']==aid:a0['revision']=revision;dirty=True
        if dirty:dump(cp,c)
    print(key,'near',a['triangles'],'far',b['triangles'],'exact 2m return band',flush=True)
dump(folder/'asset-stats.json',s)
r=load(folder/'residency.json');chunks={load(folder/f)['chunkId']:load(folder/f) for f in d['chunks']}
for c in r['cells']:
    aa={a['assetId']:a for a in chunks[c['chunkId']]['assets']}
    c['farUniqueBytes']=sum((PUBLIC/aa[k]['visual']['lods'][-1]['uri'].lstrip('/')).stat().st_size for k in c['V'])
dump(folder/'residency.json',r)
# Preserve the actual accepted flight and path in the authoring index.
F=load(folder/'r5-glide-integrator.json');q=F['path'][-1]
d['routes']=[r for r in d['routes'] if r['id']!='r5-glide-touchdown-return']+[{'id':'r5-glide-touchdown-return','pointsENH':[q,[265,q[1],28],[265,170,28],[166,170,28]],'return':'same road, avoids ramp foot; no air travel permission'}]
d['r4GlideCandidate']['landingSurveyENH']=q;d['r4GlideCandidate']['flightEvidence']='assets-source/world-v4/alien/x04-garden-pillar-sanctuary/r5-glide-integrator.json'
d['r4GlideCandidate']['farLandingBand']={'tiles':[[i,2] for i in [2,3,4]],'localNMetres':[36,46],'spacingMetres':2,'sameOriginalHeightGrid':True}
dump(folder/'index.json',d)
