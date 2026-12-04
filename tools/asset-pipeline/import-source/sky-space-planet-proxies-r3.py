"""R3 actual full-area LOD parents, POI protection and planet view proxies.
No new terrain authority. All near support and old six domains untouched."""
from sky_space_r2_common import *
from scipy.spatial import Delaunay
from PIL import Image,ImageDraw
A=BASE/'alien';folders=sorted(p for p in A.glob('x0*') if (p/'height-grid.npy').is_file());assert len(folders)==6
PALS=[[[123,66,45],[183,104,70],[207,145,102]],[[64,101,95],[108,151,114],[155,174,123]],[[69,79,96],[113,128,144],[163,170,184]]]
def palette(v,pal):
    v=np.clip(v,0,1);pal=np.asarray(pal)
    return np.column_stack([np.interp(v,[0,.5,1],pal[:,i]) for i in range(3)]).astype(np.uint8)
def export(path,v,f,c):
    m=trimesh.Trimesh(vertices=pc(v),faces=f,vertex_colors=c,process=False)
    path.parent.mkdir(parents=True,exist_ok=True);path.write_bytes(m.export(file_type='glb'))
    return {'uri':'/'+path.relative_to(PUBLIC).as_posix(),'sha256':sha(path),'bytes':path.stat().st_size,'triangles':len(f),'primitives':1,'bounds':{'min':v.min(0).tolist(),'max':v.max(0).tolist()}}
def segdist(E,N,a,b):
    d=np.asarray(b[:2])-a[:2];l=float(d@d)
    if l<1e-12:return np.hypot(E-a[0],N-a[1])
    t=np.clip(((E-a[0])*d[0]+(N-a[1])*d[1])/l,0,1)
    return np.hypot(E-a[0]-t*d[0],N-a[1]-t*d[1])
records=[];grids=[]
for k,folder in enumerate(folders):
    d=load(folder/'index.json');grid=folder/d['heightGrid']['file'];assert sha(grid)==d['heightGrid']['sha256']
    Z=np.load(grid,allow_pickle=False);grids.append(Z);assert Z.shape==(257,257)
    p=Pack('alien',d['id']+'-parent-r3',d['domainId'])
    # Keep exact 2m perimeter, 16m interior, including all actual POI and
    # route-protection samples on the parent mesh where feasible.
    xy=np.array([(e,n) for e in range(257) for n in range(257) if e in [0,256] or n in [0,256] or (e%8==0 and n%8==0)],int)
    v=np.column_stack((xy*2,Z[xy[:,0],xy[:,1]]));f=Delaunay(v[:,:2]).simplices
    tr=v[f];neg=np.cross(tr[:,1]-tr[:,0],tr[:,2]-tr[:,0])[:,2]<0;f[neg]=f[neg][:,[0,2,1]]
    c=palette((v[:,2]-Z.min())/max(float(np.ptp(Z)),1e-6),PALS[k//2]);c=np.column_stack([c,np.full(len(c),255,np.uint8)])
    rec=export(p.pub/'whole-parent.glb',v,f,c)
    aid=p.register('whole-parent',[rec],{'kind':'visual-only parent fallback','supports':False,'nearSupportOwner':folder.name,'heightGridSha256':sha(grid)},False,kind='fixed-static')
    p.place(aid,d['id']+'-parent',[0,0,0],cell=(0,0,0))
    E,N=np.meshgrid(np.arange(257)*2,np.arange(257)*2,indexing='ij');mask=np.zeros(Z.shape,np.uint8)
    regions=[]
    for name,anchor in [('landing',d['landingCandidateENH']),('return',d['returnCandidateENH'])]:
        mask[np.hypot(E-anchor[0],N-anchor[1])<=18]|=1
        regions.append({'id':name,'type':'anchor','positionENH':anchor,'radiusMetres':18})
    for r in d['routes']:
        for a,b in zip(r['pointsENH'],r['pointsENH'][1:]):mask[segdist(E,N,a,b)<=8]|=2
        regions.append({'id':r['id'],'type':'route','pointsENH':r['pointsENH'],'halfWidthMetres':8})
    assets={};instances=[]
    for file in d['chunks']:
        ch=load(folder/file)
        assets.update({a['assetId']:a for a in ch['assets']});instances+=ch['instances']
    # Protect actual facility, bridge, water, distinct POI obstacle bounds.
    # Do not use these expanded regions as collision geometry.
    for i in instances:
        key=i['instanceId']
        if key.startswith(('terrain-','rock-','grove-')):continue
        t=i['transform'];q=t['rotation'];a=assets[i['assetId']]
        b=aabb(a['visual']['bounds'],t['position'],2*math.atan2(q[1],q[3]),t['scale'])
        lo=np.array(b['min'][:2])-6;hi=np.array(b['max'][:2])+6
        mask[(E>=lo[0])&(E<=hi[0])&(N>=lo[1])&(N<=hi[1])]|=4
        regions.append({'id':key,'type':'actual placed feature bounds','assetId':i['assetId'],'boundsEN':[*lo.tolist(),*hi.tolist()]})
    for poi in d['pois']:
        e,n,_=poi['positionENH'];mask[np.hypot(E-e,N-n)<=10]|=4
        regions.append({'id':poi['id']+'-activity','type':'POI activity protection','positionENH':poi['positionENH'],'radiusMetres':10})
    np.save(p.src/'protected-grid.npy',mask,allow_pickle=False)
    protected=Z[mask!=0]
    mask_sha=sha(p.src/'protected-grid.npy')
    # Exact height sample fingerprint for any later terrain adaptation.
    protection={'shape':[257,257],'spacingMetres':2,'bitMeaning':{'1':'landing/return','2':'normal route','4':'actual POI or structure bounds'},'gridSha256':sha(grid),'maskSha256':mask_sha,'protectedSampleCount':int((mask!=0).sum()),'protectedHeightSha256':hashlib.sha256(protected.tobytes()).hexdigest(),'regions':regions,'oldDomainsProtected':d['oldDomainsProtected'],'rule':'no terrain regeneration or near-support simplification inside this mask without independent revalidation; parent is visual-only'}
    dump(p.src/'protection.json',protection)
    p.finish({'sourceLandingArea':folder.name,'nearCoverageChildren':d['chunks'],'parentCoverageEN':[0,0,512,512],'parentRole':'visual fallback only, never authority or support; hide only once child coverage ready','protectedGrid':'protected-grid.npy','protection':'protection.json','oldDomainsProtected':d['oldDomainsProtected'],'heightGridSha256':sha(grid),'sourceNearTriangles':131072,'parentTriangles':len(f),'parentEdgeSamples':int(np.count_nonzero(np.any((xy==0)|(xy==256),axis=1))), 'preview':str((folder/'plan-preview.png').relative_to(ROOT).as_posix())})
    records.append({'id':d['id'],'pack':p.name,'parentTriangles':len(f),'parentBytes':rec['bytes'],'protectedSampleCount':protection['protectedSampleCount'],'sourceGridSha256':sha(grid),'maskSha256':mask_sha})
# Three actual renderable orbit proxies, project-authored sphere and
# local-height-inspired palette only. Not global geographic truth.
p=Pack('alien','orbital-proxies-r3','candidate-orbital-visuals')
for star,(name,pal) in enumerate(zip(['red','garden','silent'],PALS)):
    # Spherical UV lattice, pole triangles rather than degenerate quads.
    # Separate sphere local radius 1, actual distant scale is host-owned.
    meshes=[]
    for level,(long,lat) in enumerate([(96,48),(32,16)]):
        v=[[0,0,-1.0]];val=[.5];f=[]
        z0,z1=grids[2*star:2*star+2]
        def disp(lon,phi):
            u=(lon/(2*math.pi))%1.;t=(phi+math.pi/2)/math.pi
            q=z0 if u<.5 else z1
            i=min(256,int((u*2%1)*256));j=min(256,int(t*256))
            n=(float(q[i,j])-float(q.min()))/max(float(np.ptp(q)),1e-6)
            return .5+.32*math.sin(7*lon+2*math.sin(phi*5))*math.cos(phi*3)+.16*(n-.5)
        for j in range(1,lat):
            phi=-math.pi/2+math.pi*j/lat
            for i in range(long):
                lon=2*math.pi*i/long;t=disp(lon,phi)
                radius=1+.018*(t-.5);v.append([radius*math.cos(phi)*math.cos(lon),radius*math.cos(phi)*math.sin(lon),radius*math.sin(phi)]);val.append(t)
        v.append([0,0,1.0]);val.append(.5);north=len(v)-1
        for i in range(long):
            ii=(i+1)%long;f.append([0,1+ii,1+i])
            for j in range(lat-2):
                a=1+j*long+i;b=1+j*long+ii;c=b+long;d=a+long
                f.extend([[a,b,c],[a,c,d]])
            f.append([1+(lat-2)*long+i,1+(lat-2)*long+ii,north])
        v=np.array(v,float);f=np.array(f,int);tr=v[f];neg=np.einsum('ij,ij->i',np.cross(tr[:,1]-tr[:,0],tr[:,2]-tr[:,0]),tr.mean(1))<0;f[neg]=f[neg][:,[0,2,1]]
        c=np.column_stack([palette(np.array(val),pal),np.full(len(v),255,np.uint8)])
        meshes.append(export(p.pub/(name+'-lod'+str(level)+'.glb'),v,f,c))
    id=p.register(name,meshes,{'kind':'visual-only orbit proxy','support':False,'collision':False,'globalGeography':'none; illustrative from actual local terrain color and sample statistics'},False)
    p.place(id,name,[star*4.,0,0])
p.finish({'selection':'three visual-only source-colored bodies, separate render space, not registered domains','landingAreas':records,'scale':'unit radius proxies, host sets apparent size/position; no astronomy or physics','oldDomainsProtected':sorted({d for folder in folders for d in load(folder/'index.json')['oldDomainsProtected']}),'runtime':'none; shared window sky or orbit view candidate, no per-window camera'})
print('R3 parent records',json.dumps(records),flush=True)
