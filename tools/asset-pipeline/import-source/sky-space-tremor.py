"""Offline Quake3 IBSP46 conversion of the licensed USS Tremor v1.1.
Preserve static/dynamic brush model boundaries, patch surfaces, UV0/UV1,
original lightmaps and independent collision planes. No game entities imported.
"""
from pathlib import Path
from collections import defaultdict,Counter
import struct, json, re, zipfile, hashlib, math, shutil, io
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[3]
CACHE=ROOT/'.evidence/v4-sources'
PKG=CACHE/'map-usstremor_1.1.dpk'
SRC=ROOT/'assets-source/world-v4/space/usstremor-v1'
PUB=ROOT/'public/models/world-v4/space/usstremor-v1'
SRC.mkdir(parents=True,exist_ok=True);PUB.mkdir(parents=True,exist_ok=True)
REV='07d526dbb877ed04ddab2bb273c10e532a0aacf1'
SCALE=1/32
def dump(p,x):p.write_text(json.dumps(x,indent=2,allow_nan=False)+'\n',encoding='utf-8')
def hashbytes(b):return hashlib.sha256(b).hexdigest()
with zipfile.ZipFile(PKG) as z:
    b=z.read('maps/usstremor.bsp')
    assert struct.unpack_from('<4si',b)==(b'IBSP',46)
    lm=[]
    (PUB/'lightmaps').mkdir(exist_ok=True)
    for i in range(16):
        name=f'lm_{i:04}.webp';data=z.read('maps/usstremor/'+name)
        (PUB/'lightmaps'/name).write_bytes(data)
        lm.append(np.asarray(Image.open(io.BytesIO(data)).convert('RGB'),dtype=np.float32)/255)
    deps=z.read('DEPS').decode().split()
def lump(i):
    o,n=struct.unpack_from('<ii',b,8+i*8)
    assert o>=0 and n>=0 and o+n<=len(b)
    return b[o:o+n]
shaders=[(s.split(b'\0')[0].decode(),f,c) for s,f,c in struct.iter_unpack('<64sii',lump(1))]
planes=np.frombuffer(lump(2),dtype='<f4').reshape(-1,4)
models=list(struct.iter_unpack('<6f4i',lump(7)))
brushes=np.frombuffer(lump(8),dtype='<i4').reshape(-1,3)
sides=np.frombuffer(lump(9),dtype='<i4').reshape(-1,2)
vertex=np.frombuffer(lump(10),dtype=np.dtype([('xyz','<f4',(3,)),('uv','<f4',(2,)),('lm','<f4',(2,)),('normal','<f4',(3,)),('color','u1',(4,))]))
indices=np.frombuffer(lump(11),dtype='<i4')
faces=np.frombuffer(lump(13),dtype='<i4').reshape(-1,26)
entities=[dict(re.findall(r'"([^"]+)"\s+"([^"]*)"',t)) for t in re.findall(r'\{([^{}]*)\}',lump(0).decode(errors='replace'))]
ent_by_model={int(e['model'][1:]):e for e in entities if e.get('model','').startswith('*')}
def pos(s):return [float(x)*SCALE for x in s.split()]
def pc(v):return np.array(v)[...,[0,2,1]]*np.array([1,1,-1])
def color_for(s):
    name=s.lower()
    if 'glass' in name or 'forcefield' in name:return [.32,.56,.67,.45]
    if 'redshade' in name:return [.68,.16,.12,1]
    if 'light_' in name:return [.92,.76,.48,1]
    if 'floor' in name:return [.31,.35,.39,1]
    if 'vent' in name:return [.27,.32,.37,1]
    if 'blue' in name:return [.28,.43,.53,1]
    if 'trim' in name:return [.47,.46,.42,1]
    return [.46,.52,.56,1]
# Exclude dependency textures, third-party plant geometry, transparent
# decals/flares/sky and game-specific shaders. Reuse only map geometry.
def allowed(shader):
    s,f,c=shaders[shader]
    return (not s.startswith('models/') and 'common/' not in s and s!='noshader'
      and not any(x in s for x in ['skybox','decal_','sfx_sprite','fog','flare','black_01','shared_colors/black','forcefield','sign_01','light_01']))
def patch_face(v,w,h,steps=5):
    # Piecewise quadratic Bezier, original source control vertices.
    assert w>=3 and h>=3 and w*h==len(v) and w%2==1 and h%2==1
    pts=[];idx=[]
    grid=v.reshape(h,w,-1)
    for y in range(0,h-2,2):
        for x in range(0,w-2,2):
            p=grid[y:y+3,x:x+3];off=len(pts)
            for j in range(steps+1):
                t=j/steps;bt=np.array([(1-t)**2,2*t*(1-t),t*t])
                for i in range(steps+1):
                    u=i/steps;bu=np.array([(1-u)**2,2*u*(1-u),u*u])
                    pts.append(np.einsum('i,j,ijc->c',bt,bu,p))
            for j in range(steps):
                for i in range(steps):
                    k=off+j*(steps+1)+i
                    idx.extend([k,k+steps+1,k+1,k+1,k+steps+1,k+steps+2])
    return np.array(pts,np.float32),np.array(idx,np.uint32).reshape(-1,3)
def face_geom(f):
    shader,typ,start,n,mi,mn,light=map(int,f[[0,2,3,4,5,6,7]])
    if not allowed(shader):return
    assert 0<=start and start+n<=len(vertex)
    v=vertex[start:start+n]
    arr=np.concatenate([v['xyz'],v['normal'],v['uv'],v['lm'],v['color']/255],axis=1).astype(np.float32)
    if typ==2:arr,tri=patch_face(arr,int(f[24]),int(f[25]))
    else:
        assert typ in (1,3) and mn%3==0 and mi>=0 and mi+mn<=len(indices)
        tri=indices[mi:mi+mn].astype(np.uint32).reshape(-1,3)
        if len(tri)==0:return
        assert tri.max()<n
    arr[:,:3]*=SCALE
    nrm=arr[:,3:6];nrm/=np.maximum(1e-8,np.linalg.norm(nrm,axis=1,keepdims=True))
    p=arr[:,:3];cross=np.cross(p[tri[:,1]]-p[tri[:,0]],p[tri[:,2]]-p[tri[:,0]])
    good=np.linalg.norm(cross,axis=1)>1e-8
    tri=tri[good];cross=cross[good]
    if len(tri)==0:return
    flip=np.einsum('ij,ij->i',cross,nrm[tri].mean(axis=1))<0
    tri[flip]=tri[flip][:,[0,2,1]]
    # Color lightmap only, even slots; odd slots are deluxe directions.
    # Store both original UV sets, and an offline per-vertex preview bake.
    if 0<=light<16 and light%2==0:
        img=lm[light];uv=np.clip(arr[:,8:10],0,1)
        xy=(uv*np.array([img.shape[1]-1,img.shape[0]-1])).astype(int)
        arr[:,10:13]=np.clip(img[xy[:,1],xy[:,0]]*.85+.15,.12,1)
    else:arr[:,10:13]=np.clip(arr[:,10:13],.18,1)
    arr[:,13]=1
    return shader,light,arr,tri

# GLB writer: keep original shader families per primitive; no game shaders.
def export(name,groups,origin):
    blob=bytearray();views=[];acc=[];prims=[];materials=[];triangle_count=0
    def attr(array,typ,component,with_bounds=False,target=34962):
        nonlocal blob
        while len(blob)%4:blob.append(0)
        offset=len(blob);data=np.ascontiguousarray(array).tobytes();blob.extend(data)
        views.append({'buffer':0,'byteOffset':offset,'byteLength':len(data),'target':target})
        a={'bufferView':len(views)-1,'componentType':component,'count':len(array),'type':typ}
        if with_bounds:a.update(min=array.min(axis=0).tolist(),max=array.max(axis=0).tolist())
        acc.append(a);return len(acc)-1
    lo=np.full(3,np.inf);hi=-lo
    for (shader,light),parts in sorted(groups.items()):
        vs=[];ids=[];offset=0
        for arr,tri in parts:
            vs.append(arr);ids.append(tri+offset);offset+=len(arr)
        v=np.concatenate(vs);tri=np.concatenate(ids)
        p=(pc(v[:,:3]-origin)).astype('<f4');normal=pc(v[:,3:6]).astype('<f4')
        lo=np.minimum(lo,v[:,:3].min(axis=0)-origin);hi=np.maximum(hi,v[:,:3].max(axis=0)-origin)
        attrs={'POSITION':attr(p,'VEC3',5126,True),'NORMAL':attr(normal,'VEC3',5126),'TEXCOORD_0':attr(v[:,6:8].astype('<f4'),'VEC2',5126),'TEXCOORD_1':attr(v[:,8:10].astype('<f4'),'VEC2',5126),'COLOR_0':attr(v[:,10:14].astype('<f4'),'VEC4',5126)}
        ix=attr(tri.astype('<u4').reshape(-1),'SCALAR',5125,target=34963)
        s=shaders[shader][0];color=color_for(s)
        mat={'name':s.rsplit('/',1)[-1]+f'_lm{light}','pbrMetallicRoughness':{'baseColorFactor':color,'metallicFactor':.25,'roughnessFactor':.8},'doubleSided':True}
        if color[3]<1:mat['alphaMode']='BLEND'
        materials.append(mat)
        prims.append({'attributes':attrs,'indices':ix,'material':len(materials)-1,'mode':4,'extras':{'sourceShader':s,'sourceLightmap':light,'sourceTextureExcluded':True}})
        triangle_count+=len(tri)
    if not prims:return None
    doc={'asset':{'version':'2.0','generator':'UW Tremor IBSP46 offline converter'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':name,'mesh':0}],'meshes':[{'primitives':prims}],'materials':materials,'accessors':acc,'bufferViews':views,'buffers':[{'byteLength':len(blob)}]}
    js=json.dumps(doc,separators=(',',':'),allow_nan=False).encode();js+=b' '*((-len(js))%4)
    while len(blob)%4:blob.append(0)
    data=struct.pack('<4sII',b'glTF',2,28+len(js)+len(blob))+struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(blob),b'BIN\0')+blob
    f=PUB/(name+'.glb');f.write_bytes(data)
    return {'id':name,'uri':'/models/world-v4/space/usstremor-v1/'+f.name,'originENH':origin.tolist(),'boundsENH':{'min':lo.tolist(),'max':hi.tolist()},'triangles':triangle_count,'primitives':len(prims),'bytes':len(data),'sha256':hashbytes(data)}

static=defaultdict(lambda:defaultdict(list));static_face_ids=defaultdict(list);dynamic=[];source_face_counts=Counter();source_model_counts=Counter()
for m,model in enumerate(models):
    entity=ent_by_model.get(m,{})
    if m and entity.get('classname') not in ['func_door','func_train','func_button']:continue
    if m:
        origin=np.zeros(3) if entity.get('origin') else (np.array(model[:3])+np.array(model[3:6]))/2*SCALE
        group=defaultdict(list)
    for i in range(model[6],model[6]+model[7]):
        f=faces[i];geo=face_geom(f)
        if geo is None:continue
        shader,light,arr,tri=geo
        source_face_counts[int(f[2])]+=1;source_model_counts[m]+=1
        if m:group[(shader,light)].append((arr,tri))
        else:
            # 64m horizontal and 16m vertical cells, preserving entire face.
            # Bounds can cross cell boundaries: keep neighbor dependency.
            c=arr[:,:3].mean(axis=0);key=tuple(np.floor(c/[64,64,16]).astype(int))
            static[key][(shader,light)].append((arr,tri));static_face_ids[key].append(i)
    if m:
        name=f'model-{m:02d}'
        result=export(name,group,origin)
        dynamic.append({'model':m,'entityClass':entity['classname'],'asset':result,'sourceModelBounds':{'min':[v*SCALE for v in model[:3]],'max':[v*SCALE for v in model[3:6]]},'placementENH':pos(entity['origin']) if 'origin' in entity else origin.tolist(),'stateBindingCandidate':f'weiyang/tremor/model{m}','sourceMove':{k:entity[k] for k in ['angle','speed','lip','group','target','targetname'] if k in entity},'active':False})
chunks=[]
for k,g in sorted(static.items()):
    result=export('cell-'+'-'.join(str(i) for i in k),g,np.array(k)*[64.,64.,16.])
    if result:chunks.append({**result,'cell':[int(v) for v in k],'sourceFaceIds':static_face_ids[k]})
# Solid brush planes and brush/model associations are entirely independent
# of visualization; player-clip remains present. No broad visual AABB support.
collision_models=[]
for m,model in enumerate(models):
    if m and m not in [x['model'] for x in dynamic]:continue
    selected=[]
    for bi in range(model[8],model[8]+model[9]):
        start,count,shader=map(int,brushes[bi]);contents=shaders[shader][2]
        if not contents&(1|0x10000):continue
        pi=sides[start:start+count,0]
        assert len(pi)==count and (pi>=0).all() and (pi<len(planes)).all()
        selected.append({'brush':bi,'contents':contents,'planes':pi.tolist()})
    collision_models.append({'model':m,'brushes':selected})
planes_out=planes.astype(float);planes_out[:,3]*=SCALE
collision={'kind':'source-bsp-convex-halfspaces','space':'ENH source datum, metre; inside dot(n,p)<=d','scale':SCALE,'planes':planes_out.tolist(),'models':collision_models,'notMounted':True}
dump(SRC/'collision.json',collision)
locations=[{'label':e['message'],'sourceENH':pos(e['origin'])} for e in entities if e.get('classname')=='target_location']
lift=[{'id':e['targetname'],'next':e.get('target'),'sourceENH':pos(e['origin'])} for e in entities if e.get('classname')=='path_corner']
# Test actual source collision by ray/convex intersection at source map markers.
# No map marker grants authority; support may be clipped or above/below marker.
world=collision_models[0]['brushes']
def ground(at):
    p=np.array(at);direction=np.array([0.,0.,-1.]);best=math.inf
    for br in world:
        q=planes_out[br['planes']];a=q[:,:3]@direction;v=q[:,3]-q[:,:3]@p
        zero=np.abs(a)<1e-8
        if np.any(zero&(v<-.00001)):continue
        lower=max(0,float(np.max(v[a< -1e-8]/a[a< -1e-8])) if np.any(a< -1e-8) else 0)
        upper=float(np.min(v[a>1e-8]/a[a>1e-8])) if np.any(a>1e-8) else math.inf
        if lower<=upper and upper>=0 and lower>1e-5:best=min(best,lower)
    return None if not np.isfinite(best) else float(p[2]-best)
for e in locations:e['sourceSolidBelow']=ground(e['sourceENH'])
dump(SRC/'index.json',{'source':'Masmblr/USS Tremor v1.1','sourceRevision':REV,'releaseDpkSha256':hashbytes(PKG.read_bytes()),'bspSha256':hashbytes(b),'sourceScale':SCALE,'scaleStatus':'candidate; confirm against UW capsule and old station anchors','license':'CC-BY-4.0 (author-listed BSP and lightmaps)','dependenciesExcluded':deps,'sourceFaceCount':len(faces),'convertedFaceTypes':dict(source_face_counts),'staticChunks':chunks,'dynamicModels':dynamic,'sourceLocations':locations,'sourceCargoLiftPath':lift,'collision':'collision.json','lightmapPolicy':'all 16 original authored images, UV1 preserved, per-vertex preview color only; original shader/textures not imported; odd maps are deluxe directional data','state':'offline source section library; never a new world, no gameplay or accepted entry'})
shutil.copy2(CACHE/'usstremor/LICENSE',SRC/'LICENSE.txt')
(SRC/'NOTICE.md').write_text('USS Tremor by Matthias “Masmblr” Peters, release v1.1, source '+REV+'. https://github.com/Masmblr/map-usstremor_src.dpkdir — BSP and named lightmaps licensed CC BY 4.0. Adapted geometry coordinates, quadratic tessellation, cell partition and replacement material preview; no original enemies, scripts, sound, fonts, or dependency textures. Plant/model surfaces excluded. See upstream README credit list; source author attribution retained. The geometry is an offline candidate, not an original level deployed in this game.\n',encoding='utf-8')
print(json.dumps({'chunks':len(chunks),'dynamicModels':len(dynamic),'dynamicVisible':sum(d['asset'] is not None for d in dynamic),'triangles':sum(c['triangles'] for c in chunks)+sum(d['asset']['triangles'] for d in dynamic if d['asset']),'brushes':sum(len(c['brushes']) for c in collision_models),'locations':locations,'faces':dict(source_face_counts)},indent=2))
