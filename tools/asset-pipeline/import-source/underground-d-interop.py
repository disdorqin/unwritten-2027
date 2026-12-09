"""Reuse D's pinned three-source assets, by ID and Git object, not binary copies.
Creates only a C-owned stone annex candidate and an offline cross-branch receipt.
No source generator, runtime loader or authority changes.
"""
import pathlib,importlib.util,subprocess,json,hashlib,io,math,copy
import numpy as np
import trimesh
spec=importlib.util.spec_from_file_location('halls',pathlib.Path(__file__).with_name('underground-halls.py'))
H=importlib.util.module_from_spec(spec);spec.loader.exec_module(H)
B=H.B
REF='347130b692850a2eddbf96604f6b12193d0b8faf'
PREFIX='assets-source/world-v4/sky/three-source-v1/'
def blob(path):return subprocess.check_output(['git','show',REF+':'+path],cwd=B.ROOT)
def read(path):return json.loads(blob(path))
catalog=read(PREFIX+'prototypes.json');stats=read(PREFIX+'asset-stats.json')
assets={a['assetId']:a for a in catalog['assets']}
cache={}
def mesh(aid):
    if aid not in cache:
        uri=assets[aid]['visual']['lods'][0]['uri'];data=blob('public'+uri)
        assert hashlib.sha256(data).hexdigest()==stats[aid]['sha256'][0],aid
        cache[aid]=trimesh.load(io.BytesIO(data),file_type='glb',force='scene',process=False).to_mesh()
    return cache[aid].copy()
def pc(p):return np.array([p[0],p[2],-p[1]],float)
def enh(p):return np.array([p[0],-p[2],p[1]],float)
def multiply(q,r):
    return list(trimesh.transformations.quaternion_multiply([q[3],q[0],q[1],q[2]],[r[3],r[0],r[1],r[2]])[[1,2,3,0]])
def place(c):
    t=c['transform'];q=t['rotation'];mat=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    mat[:3,:3]@=np.diag(t['scale']);mat[:3,3]=pc(t['position'])
    return mesh(c['assetId']).apply_transform(mat)
def hitdist(mesh,orig,dirs):
    orig=np.array(orig);dirs=np.array(dirs);out=np.full(len(orig),np.inf)
    xyz,idx,_=mesh.ray.intersects_location(orig,dirs,multiple_hits=True)
    for p,i in zip(xyz,idx):
        d=np.dot(p-orig[i],dirs[i])
        if d>=0:out[i]=min(out[i],d)
    return out
def floor_mesh(m):
    meshes=[]
    for p in m.parts:
        if p['role']!='floor':continue
        e,n,h=p['c'];w,d,t=p['s'];a=trimesh.creation.box(extents=[w,t,d]);a.apply_translation([e,h,-n]);meshes.append(a)
    return trimesh.util.concatenate(meshes)
def setup(id,center):
    h=next(x for x in catalog['dwellings'] if x['id']==id);sup=read(h['support'])
    f=next(x for x in sup['floors'] if x['level']==0)
    entry=next(x for x in sup['portals'] if x['kind']=='Entrance' and x['level']==0)
    a,b=np.array(entry['a']),np.array(entry['b']);t=(b-a)[:2];t/=np.linalg.norm(t)
    p=np.array(f['outline']);normal=np.array([-t[1],t[0]])
    if np.dot(normal,p[:,:2].mean(axis=0))<0:normal=-normal;t=-t
    R=np.stack([t,normal]);ang=math.atan2(R[1,0],R[0,0]);quat=[0,math.sin(ang/2),0,math.cos(ang/2)]
    q=p[:,:2]@R.T;mid=(q[:,0].min()+q[:,0].max())/2
    offset=np.array([center-mid,6.,0.])
    def world(v):
        v=np.array(v,float);return [*(R@v[:2]+offset[:2]),v[2]+offset[2]]
    rect=np.array([world(p) for p in f['outline']])
    lo=rect.min(axis=0);hi=rect.max(axis=0)
    # Ground source outline is a rectangular plot in entry-aligned coordinates.
    assert all(min(abs(p[0]-lo[0]),abs(p[0]-hi[0]))<.015 and min(abs(p[1]-lo[1]),abs(p[1]-hi[1]))<.015 for p in rect),id
    comps=[]
    for c in h['components']:
        d=copy.deepcopy(c);d['instanceId']='c-annex-'+c['instanceId'];tr=d['transform']
        tr['position']=world(tr['position']);tr['rotation']=multiply(quat,tr['rotation'])
        if 'stateBinding' in d:
            d['donorStateBinding']=d.pop('stateBinding');d['authorityStatus']='unbound; candidate open doorway inspection excludes door leaf'
        comps.append(d)
    used={c['assetId'] for c in comps}
    assert any('ircss' in a for a in used) and any('vki' in a for a in used)
    # Actual static and replacement furniture/window meshes, not proxies.
    full=trimesh.util.concatenate([place(c) for c in comps if 'donorStateBinding' not in c])
    mn=np.array([enh(p) for p in full.bounding_box.vertices]).min(axis=0)
    mx=np.array([enh(p) for p in full.bounding_box.vertices]).max(axis=0)
    assert 1<mn[0] and mx[0]<39 and mn[1]>2 and mx[1]<23 and mx[2]<17.5,(id,mn,mx)
    return dict(id=id,sourceSupport=h['support'],sourceOrigin=h['sourceOrigin'],localOffset=offset.tolist(),yawRadians=ang,rect=[lo.tolist(),hi.tolist()],actualBounds=[mn.tolist(),mx.tolist()],components=comps,entry=world([0,0,0])),full
def main():
    homes=[];meshes=[]
    for id,c in [('house-220',10),('house-246',30)]:
        rec,mesh0=setup(id,c);homes.append(rec);meshes.append(mesh0)
    assert homes[0]['actualBounds'][1][0]+1.0<homes[1]['actualBounds'][0][0]
    m=H.model('warrior-three-source-annex','underground/warrior-city')
    # Planar support is cut around the actual donor floor outline; no duplicate
    # city support under source building floors. Connecting wall remains an
    # explicit proposed seam, not a modification to any live domain.
    xs=sorted(set([0.,40.]+[x for h in homes for x in (h['rect'][0][0],h['rect'][1][0])]))
    ys=sorted(set([0.,24.]+[y for h in homes for y in (h['rect'][0][1],h['rect'][1][1])]))
    for x0,x1 in zip(xs,xs[1:]):
        for y0,y1 in zip(ys,ys[1:]):
            mid=[(x0+x1)/2,(y0+y1)/2]
            if any(h['rect'][0][0]<mid[0]<h['rect'][1][0] and h['rect'][0][1]<mid[1]<h['rect'][1][1] for h in homes):continue
            if x1-x0>1e-5 and y1-y0>1e-5:m.slab('annex-street',x0,x1,y0,y1,0,'stone')
    for e,n,w,d in [(20,0,40,.4),(20,24,40,.4),(40,12,.4,24),(0,.75,.4,1.5),(0,14.5,.4,19)]:
        m.wall('annex-rock',e,n,0,w,d,17.5,'rock')
    for e in range(2,40,4):m.box('annex-roof','rock',e,12,17.7,4,24,.4,'blocker')
    for e in (1.5,20,38.5):m.lamp('annex-street',e,3,3)
    m.room('annex-street',[[0,0,0],[40,24,17.5]])
    start=[.7,3,0];m.anchor('entry',start);m.anchor('return',start)
    for h in homes:
        e,n,_=h['entry'];m.slab('thresholds',e-.48,e+.48,n-.48,n+.36,0,'stone',.12)
        approach=[e,4.8,0];path=[start,[e,3,0],approach]
        m.route('street-'+h['id'],path+path[-2::-1])
        m.portal('annex-street',h['id'],h['entry'],.85,2.2,'dynamicDoor')
    m.extra={'sharedDonorCommit':REF,'sharedAssembly':'cross-branch-assembly.json','authority':'unmounted; city east access seam needs G2 placement approval'}
    B.validate(m)
    support=floor_mesh(m);report=[]
    for h,body in zip(homes,meshes):
        e,n,_=h['entry'];union=trimesh.util.concatenate([support,body])
        # Actual mesh floor coverage across street-to-door threshold, and a
        # full-height unobstructed body sweep through the original cut.
        starts=[];dirs=[];tags=[]
        for y in np.arange(n-1.0,n+.65,.10):
            for side in (-.27,0,.27):
                starts.append([e+side,.12,-y]);dirs.append([0,-1,0]);tags.append('floor')
                starts.append([e+side,.03,-y]);dirs.append([0,1,0]);tags.append('headroom')
        distances=hitdist(union,starts,dirs)
        failures=[(i,t,float(d)) for i,(t,d) in enumerate(zip(tags,distances)) if (t=='floor' and abs(d-.12)>.06) or (t=='headroom' and d<1.77)]
        assert not failures,(h['id'],failures)
        # Independently check D's actual source stair treads in the relocated
        # assembly, including furniture, with the same ray criteria.
        s=read(h['sourceSupport']);R=np.array([[math.cos(h['yawRadians']),-math.sin(h['yawRadians'])],[math.sin(h['yawRadians']),math.cos(h['yawRadians'])]])
        off=np.array(h['localOffset']);starts=[];dirs=[];tags=[]
        for st in s['stairs']:
            assert st['clearWidth']>=1.2 and st['run']>=.28 and st['riser']<=.17
            for t in st['treads']:
                v=np.mean(t['polygon'],axis=0);u=st['up']
                for side in (-.27,0,.27):
                    p=v+np.array([-u[1]*side,u[0]*side,0]);p[:2]=R@p[:2]+off[:2];p[2]+=off[2]
                    starts.append(pc(p)+[0,.08,0]);dirs.append([0,-1,0]);tags.append('tread')
                    starts.append(pc(p)+[0,.03,0]);dirs.append([0,1,0]);tags.append('headroom')
        dist=hitdist(body,starts,dirs)
        assert all(abs(d-.08)<=.025 if t=='tread' else d>=1.66 for t,d in zip(tags,dist)),h['id']
        report.append({'id':h['id'],'thresholdRays':len(distances),'stairRays':len(dist),'staticTriangles':len(body.faces),'failed':0})
    B.emit(m)
    src=B.SRC/m.name
    used=sorted({c['assetId'] for h in homes for c in h['components']})
    for aid in used:assert len(mesh(aid).faces)>0,aid
    B.dump(src/'cross-branch-assembly.json',{'schema':'C-D-offline-reference-v1','donorCommit':REF,'sourceRevisions':catalog['sourceRevisions'],'placement':'local candidate, not mounted','homes':homes,'sharedAssets':[assets[a] for a in used],'verifiedLod0Sha256':{a:stats[a]['sha256'][0] for a in used if a in cache},'connection':{'candidateCityOffset':[66,3,0],'required':'C city east seam cut and G2 surveyed support; do not mount before approval'},'rayReport':report})
    # Plot actual shared floor polygons alongside authored stone street.
    from PIL import Image,ImageDraw
    im=Image.new('RGB',(960,620),(24,27,31));d=ImageDraw.Draw(im)
    def xy(p):return (40+p[0]*21,570-p[1]*21)
    d.rectangle((xy([0,24]),xy([40,0])),fill=(75,74,70))
    for h in homes:
        lo,hi=h['rect'];d.rectangle((xy([lo[0],hi[1]]),xy([hi[0],lo[1]])),fill=(153,131,92),outline=(230,208,150),width=3)
        e,n,_=h['entry'];d.line((xy(start),xy([e,3]),xy([e,n+.65])),fill=(240,182,75),width=4)
        d.text(xy([lo[0]+.2,hi[1]-.6]),h['id']+' | D shared asset',fill=(18,19,22))
    d.text((20,14),'C stone annex / D real source footprint and threshold tests (unmounted)',fill=(240,235,218));im.save(src/'shared-plan.png')
    print(json.dumps(report));print('D shared asset IDs',len(used),'actual meshes verified',len(cache),'no binary copied')
if __name__=='__main__':main()
