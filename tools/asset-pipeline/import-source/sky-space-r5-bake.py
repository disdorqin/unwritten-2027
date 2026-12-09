"""Actual GLB surface material and offline per-triangle light/AO atlas.
D-only assets. Keep exact triangle positions, old support and LOD silhouette.
Shared external tile textures; near assets carry real TEXCOORD_1/occlusionTexture.
No renderer, engine, physics, or network modifications.
"""
from sky_space_r2_common import *
import struct,os,io,sys,subprocess
from PIL import Image
from numba import njit
MAT=PUBLIC/'models/world-v4/d-materials-r5'
MAT.mkdir(parents=True,exist_ok=True)
REVIEW=BASE/'review-d-r5'
REVIEW.mkdir(parents=True,exist_ok=True)
TYPES={'sky':(.08,.87),'space':(.32,.68),'red':(.21,.82),'garden':(.03,.91),'silent':(.23,.80)}
# Actual reusable monochrome surface modulation tiles: one per art family,
# retaining base vertex colors from every original D-authored triangle.
def shared_texture(kind):
    seed=456+list(TYPES).index(kind)*113;rng=np.random.default_rng(seed);n=128
    x,y=np.meshgrid(np.arange(n),np.arange(n))
    noise=rng.normal(0,2.0,(n,n))
    if kind in ['sky','garden']:
        z=241+noise+4*np.sin(x*.16+y*.11)+2*np.sin(x*.78-y*.38)
        z[(x%64==0)|(y%32==0)]-=12
    else:
        z=244+noise+2*np.sin(x*1.05)+1.2*np.sin(y*.21)
        z[(x%64==0)|(y%64==0)]-=15
        for cx in [5,59,69,123]:
            for cy in [5,59,69,123]:z[(x-cx)**2+(y-cy)**2<=2]-=15
    a=np.clip(z,200,255).astype(np.uint8)
    p=MAT/(kind+'-surface.png');Image.fromarray(np.repeat(a[:,:,None],3,2)).save(p,optimize=True)
    return p
tiles={k:shared_texture(k) for k in TYPES}
def parse(b):
    assert b[:4]==b'glTF' and struct.unpack_from('<I',b,4)[0]==2
    off=12;d=None;binary=None
    while off<len(b):
        n,k=struct.unpack_from('<I4s',b,off);v=b[off+8:off+8+n]
        if k==b'JSON':d=json.loads(v)
        if k==b'BIN\0':binary=v
        off+=8+n
    return d,binary
def acc(d,b,k):
    a=d['accessors'][k];v=d['bufferViews'][a['bufferView']]
    t={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]
    n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
    dt=np.dtype(t);s=v.get('byteStride',dt.itemsize*n)
    return np.ndarray((a['count'],n),dtype=dt,buffer=b,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(s,dt.itemsize)).copy()
def save(d,b,p):
    j=json.dumps(d,separators=(',',':'),ensure_ascii=False).encode()
    j+=b' ' *((-len(j))%4);b=bytes(b)+b'\0'*((-len(b))%4)
    size=12+8+len(j)+8+len(b)
    p.write_bytes(struct.pack('<4sII',b'glTF',2,size)+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(b),b'BIN\0')+b)
def meshdata(p,raw=None):
    d,b=parse(p.read_bytes() if raw is None else raw);pr=d['meshes'][0]['primitives'][0]
    assert len(d['meshes'])==1 and len(d['meshes'][0]['primitives'])==1
    pos=acc(d,b,pr['attributes']['POSITION']);col=acc(d,b,pr['attributes']['COLOR_0'])
    idx=acc(d,b,pr['indices']).reshape(-1,3) if 'indices' in pr else np.arange(len(pos)).reshape(-1,3)
    return d,b,pr,pos,col,idx
@njit(cache=True)
def visible(o,d,L,T,skip):
    # Exact finite two-sided Moller-Trumbore intersections over the actual
    # asset triangles. AABB reject, then triangle intersection, no voxels.
    ox,oy,oz=o;dx,dy,dz=d;ex=ox+dx*L;ey=oy+dy*L;ez=oz+dz*L
    for k in range(len(T)):
        if k==skip:continue
        if T[k,9]>max(ox,ex)+.001 or T[k,12]<min(ox,ex)-.001 or T[k,10]>max(oy,ey)+.001 or T[k,13]<min(oy,ey)-.001 or T[k,11]>max(oz,ez)+.001 or T[k,14]<min(oz,ez)-.001:continue
        ax,ay,az=T[k,0],T[k,1],T[k,2];ux,uy,uz=T[k,3],T[k,4],T[k,5];vx,vy,vz=T[k,6],T[k,7],T[k,8]
        px=dy*vz-dz*vy;py=dz*vx-dx*vz;pz=dx*vy-dy*vx;det=ux*px+uy*py+uz*pz
        if abs(det)<1e-10:continue
        rx=ox-ax;ry=oy-ay;rz=oz-az;u=(rx*px+ry*py+rz*pz)/det
        if u<-.000001 or u>1.000001:continue
        qx=ry*uz-rz*uy;qy=rz*ux-rx*uz;qz=rx*uy-ry*ux
        v=(dx*qx+dy*qy+dz*qz)/det
        if v<-.000001 or u+v>1.000001:continue
        t=(vx*qx+vy*qy+vz*qz)/det
        if .002<t<L-.002:return False
    return True
@njit(cache=True)
def bake_tri(tri,norm,lights,T,dist):
    out=np.zeros((len(tri),3,3),np.float32)
    sun=np.array([-.48,.80,.35]);sun/=np.sqrt(np.dot(sun,sun))
    for k in range(len(tri)):
        n=norm[k];c=(tri[k,0]+tri[k,1]+tri[k,2])/3
        axis=np.array([1.,0.,0.]) if abs(n[0])<.8 else np.array([0.,0.,1.])
        t=np.cross(n,axis);t/=max(1e-9,np.sqrt(np.dot(t,t)));v=np.cross(n,t)
        for j in range(3):
            o=.78*tri[k,j]+.22*c+n*.009
            good=0.
            for i in range(8):
                a=(i+.37*j)*2*np.pi/8;z=.38 if i%2 else .78;r=np.sqrt(1-z*z)
                d=n*z+(np.cos(a)*t+np.sin(a)*v)*r
                if visible(o,d,dist,T,k):good+=1
            ao=.34+.66*good/8
            direct=0.
            if len(lights)==0:
                d=max(0.,np.dot(n,sun))
                if d>0. and visible(o,sun,35.,T,k):direct=d
            else:
                for l in lights:
                    delta=l-o;L=np.sqrt(np.dot(delta,delta));d=delta/max(.01,L)
                    facing=max(0.,np.dot(n,d))
                    if facing>0 and visible(o,d,L,T,k):direct+=facing*1.8/(1+.12*L*L)
                direct=min(1.,direct)
            out[k,j,0]=ao;out[k,j,1]=direct;out[k,j,2]=min(1.,.38*ao+.62*direct)
    return out
def normal(tri):
    n=np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]);length=np.linalg.norm(n,axis=1)
    n/=np.maximum(length[:,None],1e-9)
    n[length<1e-9]=[0,1,0]
    return n
def append_view(d,b,arr,typ,comp,target=None,normalized=False,minmax=False):
    a=np.ascontiguousarray(arr);b.extend(b'\0'*((-len(b))%4));off=len(b);b.extend(a.tobytes())
    v={'buffer':0,'byteOffset':off,'byteLength':a.nbytes}
    if target:v['target']=target
    vi=len(d.setdefault('bufferViews',[]));d['bufferViews'].append(v)
    acc={'bufferView':vi,'componentType':comp,'count':len(a),'type':typ,'byteOffset':0}
    if normalized:acc['normalized']=True
    if minmax:acc.update(min=a.min(0).tolist(),max=a.max(0).tolist())
    ai=len(d.setdefault('accessors',[]));d['accessors'].append(acc);return ai
def append_image(d,b,data):
    b.extend(b'\0'*((-len(b))%4));off=len(b);b.extend(data);i=len(d['bufferViews']);d['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':len(data)})
    idx=len(d['images']);d['images'].append({'bufferView':i,'mimeType':'image/png','name':'D baked UV2 AO / directional'})
    return idx
def atlas(values):
    n=len(values);tile=6;side=math.ceil(math.sqrt(n));size=2**math.ceil(math.log2(max(8,side*tile)))
    im=np.zeros((size,size,3),np.uint8);uv=np.empty((n,3,2),np.float32)
    # Vectorized padded charts: exact same barycentric samples and nearest
    # edge extension, no per-texel Python loop.
    yy,xx=np.meshgrid(np.arange(tile),np.arange(tile),indexing='ij')
    u=np.clip((xx-1)/(tile-3),0,1);w=np.clip((yy-1)/(tile-3),0,1)
    total=np.maximum(1.,u+w);u/=total;w/=total
    weights=np.stack([1-u-w,u,w],axis=-1)
    charts=np.rint(255*np.einsum('abc,ncd->nabd',weights,values)).astype(np.uint8)
    for k,v in enumerate(charts):
        x=(k%side)*tile;y=(k//side)*tile
        im[y:y+tile,x:x+tile]=v
        uv[k]=np.array([[x+1.5,y+1.5],[x+tile-1.5,y+1.5],[x+1.5,y+tile-1.5]])/size
    s=io.BytesIO();Image.fromarray(im).save(s,format='PNG',optimize=True)
    return uv,s.getvalue(),size
def geometry_hash(tri):
    # Exact old and new ordered float32 triangle surface hash.
    return hashlib.sha256(np.ascontiguousarray(tri,dtype='<f4').tobytes()).hexdigest()
def bake_file(p,kind,near,lamps=(),cloud=False):
    old,b0,pr,pos,col,idx=meshdata(p)
    assert not old.get('materials') or old.get('extras',{}).get('uwR5Bake'), (p,'refuse replacement of existing material')
    prior=old.get('extras',{}).get('uwR5Bake')
    if prior:
        assert prior['triangleSurfaceSha256']==geometry_hash(pos[idx]),p
        if not (near and lamps and not prior.get('fixedLightEmissionSha256')):return prior
        # Upgrade only explicitly targeted, previously baked room assets;
        # restore their exact source bytes from the committed R5 geometry.
        raw=subprocess.check_output(['git','show','d021eaf8d:'+p.relative_to(ROOT).as_posix()],cwd=ROOT)
        old,b0,pr,pos,col,idx=meshdata(p,raw)
        assert not old.get('materials') and prior['triangleSurfaceSha256']==geometry_hash(pos[idx]),p
    inside=bool(lamps)
    tri=pos[idx];g=geometry_hash(tri);n=normal(tri)
    if cloud:
        # Preserve original COLOR_0 alpha as real material BLEND.
        old['materials']=[{'name':'D cloudfall shared transparent material','alphaMode':'BLEND','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'metallicFactor':0,'roughnessFactor':1}}]
        pr['material']=0
        meta={'triangleSurfaceSha256':g,'triangleCount':len(tri),'oldVertexCount':len(pos),'newVertexCount':len(pos),'material':'alpha blend vertex color; no camera or support','aoSamples':0,'atlasSize':0,'atlasBytes':0}
        old.setdefault('extras',{})['uwR5Bake']=meta;save(old,b0,p);return meta
    # Preserve the source node graph and exact positions/colors. New near
    # triangle charts split vertices only where necessary; far keeps source
    # indexing (no chart duplication). No original texture is replaced.
    d={k:old[k] for k in ['asset','scene','scenes','nodes'] if k in old}
    d['asset']={'version':'2.0','generator':'D R5 deterministic material/light atlas'}
    d.update(buffers=[{'byteLength':0}],bufferViews=[],accessors=[],images=[{'uri':Path(os.path.relpath(tiles[kind],p.parent)).as_posix(),'name':kind+' shared surface tile'}],samplers=[{'magFilter':9729,'minFilter':9987,'wrapS':10497,'wrapT':10497}],textures=[{'sampler':0,'source':0}])
    metal,rough=TYPES[kind];material={'name':'D '+kind+' shared PBR','doubleSided':True,'pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'baseColorTexture':{'index':0,'texCoord':0},'metallicFactor':metal,'roughnessFactor':rough}}
    b=bytearray();at={};r={}
    if near:
        pp=tri.reshape(-1,3);cc=col[idx].reshape(-1,col.shape[1]);nn=np.repeat(n,3,axis=0)
        uv0=np.zeros((len(tri),3,2),np.float32)
        for k in range(len(tri)):
            axes=[i for i in range(3) if i!=int(np.argmax(abs(n[k])))]
            uv0[k]=tri[k][:,axes]*.6
        T=np.ascontiguousarray(np.column_stack([tri[:,0],tri[:,1]-tri[:,0],tri[:,2]-tri[:,0],tri.min(1),tri.max(1)]),dtype=np.float64)
        lights=np.array(pc(lamps) if inside else [],dtype=np.float64).reshape(-1,3)
        values=bake_tri(tri.astype(np.float64),n.astype(np.float64),lights,T,2.3 if inside else 3.5)
        uv2,png,size=atlas(values)
        img=append_image(d,b,png);d['samplers'].append({'magFilter':9729,'minFilter':9729,'wrapS':33071,'wrapT':33071});d['textures'].append({'sampler':1,'source':img})
        material['occlusionTexture']={'index':1,'texCoord':1,'strength':.82}
        if inside:
            # Add a bounded static diffuse illumination contribution in
            # standard glTF emissiveTexture, independent of AO. Use source
            # linear base colors, visibility-tested fixed fixture irradiance,
            # and sRGB encoding (glTF emissive textures are sRGB).
            linear=np.clip(col[idx][:,:,:3].astype(np.float32)/255.*values[:,:,1:2]*.28,0,1)
            srgb=np.where(linear<=.0031308,12.92*linear,1.055*np.power(linear,1/2.4)-.055)
            uv_light,light_png,light_size=atlas(srgb)
            assert light_size==size and np.array_equal(uv_light,uv2)
            light_image=append_image(d,b,light_png)
            d['images'][light_image]['name']='D fixed fixture diffuse contribution (sRGB)'
            d['textures'].append({'sampler':1,'source':light_image})
            material['emissiveTexture']={'index':2,'texCoord':1}
            material['emissiveFactor']=[1.,1.,1.]
            r.update(fixedLightEmissionSha256=hashlib.sha256(light_png).hexdigest(),fixedLightEmissionBytes=len(light_png),fixedLightAnchorsENH=lamps,linearPeak=.28,lightEncoding='sRGB emissiveTexture; bounded fixed diffuse contribution; no duplicate runtime light')
        at['TEXCOORD_1']=append_view(d,b,uv2.reshape(-1,2).astype('<f4'),'VEC2',5126,34962)
        r.update(atlasSize=size,atlasBytes=len(png),aoSamples=len(tri)*3*8,meanAO=round(float(values[:,:,0].mean()),5),meanDirect=round(float(values[:,:,1].mean()),5),occlusionAtlasSha256=hashlib.sha256(png).hexdigest(),channels={'R':'AO (glTF occlusionTexture)','G':'direct light visibility-weighted','B':'combined static irradiance candidate, linear; no second runtime multiply'})
        uv=uv0.reshape(-1,2)
    else:
        pp=pos;cc=col
        # Far geometry retains its original index buffer and avoids UV2.
        nn=np.zeros_like(pp,dtype=np.float32)
        for j in range(3):np.add.at(nn,idx[:,j],n)
        ln=np.linalg.norm(nn,axis=1);nn/=np.maximum(ln[:,None],1e-9);nn[ln<1e-9]=[0,1,0]
        uv=pp[:,[0,2]]*.6
        r['indices']=append_view(d,b,idx.reshape(-1,1).astype('<u4'),'SCALAR',5125,34963)
    at['POSITION']=append_view(d,b,pp.astype('<f4'),'VEC3',5126,34962,minmax=True)
    at['COLOR_0']=append_view(d,b,cc.astype('u1'),'VEC4' if cc.shape[1]==4 else 'VEC3',5121,34962,normalized=True)
    at['NORMAL']=append_view(d,b,nn.astype('<f4'),'VEC3',5126,34962)
    at['TEXCOORD_0']=append_view(d,b,uv.astype('<f4'),'VEC2',5126,34962)
    d['materials']=[material];primitive={'attributes':at,'material':0,'mode':4}
    if 'indices' in r:primitive['indices']=r.pop('indices')
    d['meshes']=[{'name':old['meshes'][0].get('name','D surface'),'primitives':[primitive]}]
    d['buffers'][0]['byteLength']=len(b)
    meta={'triangleSurfaceSha256':g,'triangleCount':len(tri),'oldVertexCount':len(pos),'newVertexCount':len(pp),'materialFamily':kind,'sharedTile':tiles[kind].relative_to(PUBLIC).as_posix(),'metallicFactor':metal,'roughnessFactor':rough,'aoSamples':0,'atlasSize':0,'atlasBytes':0,**r}
    d['extras']={'uwR5Bake':meta}
    save(d,b,p)
    _,_,_,p2,_,i2=meshdata(p);assert geometry_hash(p2[i2])==g,p
    return meta
# Only D-authored, previously color-only GLBs. Imported TLS/Tremor/IRCSS/
# legacy glazing remain byte-identical, existing sources not retextured.
targets={
 'sky/civic-r3':['repair-hangar','crystal-court','cloud-watchtower','academy-entry-court','r4-apron-service','r5-street-lantern','r5-hangar-roof-ribs','r5-clock-face','r5-rock-root-bundle','r5-cloudfall'],
 'space/weiyang-expedition-r3':['comms-room','observation-room','expedition-room','port-connector','r4-corridor-24m','r4-west-vestibule','r4-sealed-interface-cap'],
 'space/fleet-r3':['interceptor-r4-engines','escort-r4-engines','expedition-r4-engines','transport-engineering-r4-engines','station-exterior'],
 'alien/x01-red-canyon-mining':['r5-red-site-detail'],
 'alien/x02-red-plateau-power':['r4-ore-conveyor'],
 'alien/x03-garden-lakeside-ecology':['r5-garden-site-detail'],
 'alien/x04-garden-pillar-sanctuary':['r4-raised-island'],
 'alien/x05-silent-rift-antenna':['r5-silent-site-detail'],
 'alien/x06-silent-crater-archive':['r4-rim-instruments']}
change={};baked=[]
for pkg,keys in targets.items():
    group,name=pkg.split('/');folder=BASE/group/name
    kind=group if group!='alien' else 'red' if name[:3] in ['x01','x02'] else 'garden' if name[:3] in ['x03','x04'] else 'silent'
    stats=load(folder/'asset-stats.json')
    for key in keys:
        aid='uw.'+group+'.'+name+'.'+key
        if aid not in stats:raise ValueError(aid)
        rr=stats[aid];oldBytes=sum(r['bytes'] for r in rr)
        for lod,r in enumerate(rr):
            file=PUBLIC/r['uri'].lstrip('/')
            # Near light atlas only for moderate meshes. All far LODs keep
            # their original index/vertex count and triangle surfaces.
            lamps=[]
            if name=='weiyang-expedition-r3':
                if key.endswith('-room'):lamps=[[x,y,3.28] for x in [2,7,12,17,21] for y in [-3.9,0,3.9]]
                elif key=='r4-corridor-24m':lamps=[[float(x),0,3.14] for x in np.arange(1,24,3)]
                elif key=='port-connector':lamps=[[x,0,3.14] for x in [2,5,8]]
            meta=bake_file(file,kind,lod==0 and r['triangles']<=3200,lamps=lamps,cloud=key=='r5-cloudfall')
            r['sha256']=sha(file);r['bytes']=file.stat().st_size
            baked.append({'assetId':aid,'lod':lod,'uri':r['uri'],**meta})
        revision=hashlib.sha256(''.join(r['sha256'] for r in rr).encode()).hexdigest()[:16]
        change[aid]={'revision':revision,'records':rr}
        print('R5',key,len(rr),'LODs',oldBytes,'->',sum(r['bytes'] for r in rr),flush=True)
    dump(folder/'asset-stats.json',stats)
# Reconcile all actual shared references without changing placement IDs or
# support. Every selected occurrence gets exactly the same definition.
selection=load(BASE/'review-d-r3/selection.json')
for pkg in selection['packages']:
    folder=BASE/pkg;d=load(folder/'index.json');changed=False
    for f in d['chunks']:
        c=load(folder/f);dirty=False
        for a in c['assets']:
            if a['assetId'] in change:
                a['revision']=change[a['assetId']]['revision'];dirty=True
        if dirty:dump(folder/f,c);changed=True
    if changed:
        res=folder/'residency.json'
        if res.exists():
            z=load(res);chunks={load(folder/f)['chunkId']:load(folder/f) for f in d['chunks']}
            for x in z['cells']:
                c=chunks[x['chunkId']];A={a['assetId']:a for a in c['assets']}
                for key,l in [('nearUniqueBytes',0),('farUniqueBytes',-1)]:
                    x[key]=sum((PUBLIC/A[a]['visual']['lods'][l]['uri'].lstrip('/')).stat().st_size for a in set(x['V']))
            dump(res,z)
dump(REVIEW/'material-bake.json',{'method':'actual triangle surface SHA before/after, 8 hemisphere visibility rays per near chart vertex, finite triangle shadow intersections; actual standard PBR + AO texture; G/B optional offline light channels','sourceTextures':'D-authored shared texture files; one URI per family; do not clone textures per instance','textures':[{'family':k,'uri':'/'+p.relative_to(PUBLIC).as_posix(),'sha256':sha(p),'bytes':p.stat().st_size} for k,p in tiles.items()],'assets':baked,'nearAOCount':sum(r['atlasSize']>0 for r in baked),'nearAtlasBytes':sum(r['atlasBytes'] for r in baked),'actualAOVisibilityRays':sum(r['aoSamples'] for r in baked),'farPolicy':'same original far triangles and indices/vertex counts; same shared material, no UV2 allocation','fixedLightEmissionCount':sum('fixedLightEmissionSha256' in r for r in baked),'fixedLightEmissionBytes':sum(r.get('fixedLightEmissionBytes',0) for r in baked),'runtime':'standard glTF material, AO and bounded fixed-fixture emissive textures; no host consumption test; G/B are optional diagnostic channels, never apply twice'})
print('R5 material bake',len(change),'prototypes',len(baked),'LODs;',sum(r['aoSamples'] for r in baked),'actual AO visibility rays',flush=True)
