import argparse,hashlib,json,struct,numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt
from pathlib import Path
parser=argparse.ArgumentParser(description='Bake the exact original crater ground color chain and split proven ground triangles from their existing V. Never edit source geometry or S.')
parser.add_argument('ground_source',type=Path);parser.add_argument('--root',type=Path,default=Path.cwd());args=parser.parse_args();root=args.root.resolve();public=root/'public';dest=public/'models/world-v4/legacy/original-crater-ground-detail-r1';dest.mkdir(parents=True,exist_ok=True)
s=json.loads(args.ground_source.read_text());assert s['meshName']=='meteor-crater-walk-mesh';a=s['attrs']
p=np.asarray(a['position'],dtype=np.float64).reshape(-1,3);n=np.asarray(a['normal']).reshape(-1,3);c=np.asarray(a['color']).reshape(-1,3)
st=np.asarray(a['aCraterStrata']);ge=np.asarray(a['aCraterGeology']).reshape(-1,3);wf=np.asarray(a['aCraterWorkface']).reshape(-1,3);mw=np.asarray(a['aCraterMoundWear'])
v=np.column_stack([p,c,st,np.clip(n[:,1],0,1),ge,wf[:,0],wf[:,2],mw])
tri=np.asarray(s['indices']).reshape(-1,3);loc=np.asarray(s['local']).reshape(-1,3)
# Texture coordinates are (east,north) in original local ENH, actual source triangle interpolation.
N=2048;MIN=-64.;MAX=64.;SCALE=N/(MAX-MIN)
uv=(loc[:,:2]-MIN)*SCALE
out=np.zeros((N,N,3),np.float32);known=np.zeros((N,N),bool)
def smooth(lo,hi,x):
 t=np.clip((x-lo)/(hi-lo),0,1);return t*t*(3-2*t)
def mix(base,target,t):
 return base+(target-base)*t[:,None]
def shade(f):
 x,y,z=f[:,0],f[:,1],f[:,2];rgb=f[:,3:6]*f[:,6:7];up=f[:,7]
 gx,gy,gz=f[:,8],f[:,9],f[:,10];wx,wz,wear=f[:,11],f[:,12],f[:,13]
 R=np.hypot(x,z);grain=np.sin(np.floor(x*9)*12.9898+np.floor(z*9)*78.233)*43758.5453;grain-=np.floor(grain)
 chunk=np.sin(np.floor(x*1.8)*39.346+np.floor(z*1.8)*11.135)*13758.5453;chunk-=np.floor(chunk)
 edge=1-smooth(51,55,R);rgb=mix(rgb,np.array([.115,.086,.064]),gz*.68);rgb=mix(rgb,np.array([.215,.171,.124]),gx*.82)
 rgb*= (1+edge*(.10*(grain-.5)+.08*(chunk-.5)))[:,None]
 steep=1-smooth(.38,.82,up);wall=smooth(20,24,R)*edge*(1-gx)
 dip=y+.11*x+.075*z+.38*np.sin(x*.29+z*.17);lamina=smooth(.61,.84,.5+.5*np.sin(dip*3.15))
 stone=np.array([.105,.094,.084])+(np.array([.285,.227,.171])-np.array([.105,.094,.084]))*(lamina*.64+chunk*.28)[:,None]
 rgb=mix(rgb,stone,wall*(.48+.45*steep))
 snowhold=smooth(.61,.93,up)*(.25+.75*smooth(.27,.74,chunk))
 rgb=mix(rgb,np.array([.52,.60,.68])*(.90+.10*grain)[:,None],wall*snowhold*.46)
 packed=(np.array([.15,.118,.085])+(np.array([.24,.195,.135])-np.array([.15,.118,.085]))*chunk[:,None])*(.91+.16*grain)[:,None]
 rut=1-smooth(.10,.24,np.abs(np.abs(gy)-.54))
 haul=(np.array([.16,.135,.111])+(np.array([.28,.245,.204])-np.array([.16,.135,.111]))*chunk[:,None])*((.90+.16*grain)*(1-.22*rut))[:,None]
 rgb=mix(rgb,haul,gx*.82);rgb=mix(rgb,packed,wx*.73);rgb=mix(rgb,np.array([.12,.115,.11])*(.9+.2*grain)[:,None],wz*.32)
 foot=(np.array([.17,.13,.095])+(np.array([.31,.25,.18])-np.array([.17,.13,.095]))*chunk[:,None])*(.93+.14*grain)[:,None]
 rgb=mix(rgb,foot,wear*.70)
 rgb=np.clip(rgb,0,1);return np.where(rgb<=.0031308,12.92*rgb,1.055*np.power(rgb,1/2.4)-.055)
for it,ids in enumerate(tri):
 t=uv[ids];x0=max(0,int(np.floor(t[:,0].min())));x1=min(N-1,int(np.ceil(t[:,0].max())));y0=max(0,int(np.floor(t[:,1].min())));y1=min(N-1,int(np.ceil(t[:,1].max())))
 a0,b0=t[1]-t[0],t[2]-t[0];det=a0[0]*b0[1]-a0[1]*b0[0]
 if abs(det)<1e-10:continue
 yy,xx=np.mgrid[y0:y1+1,x0:x1+1];dx=xx+.5-t[0,0];dy=yy+.5-t[0,1]
 u=(dx*b0[1]-dy*b0[0])/det;w=(a0[0]*dy-a0[1]*dx)/det
 take=(u>=-1e-7)&(w>=-1e-7)&(u+w<=1+1e-7)
 if not take.any():continue
 u=u[take,None];w=w[take,None];f=v[ids[0]]+(v[ids[1]]-v[ids[0]])*u+(v[ids[2]]-v[ids[0]])*w
 out[yy[take],xx[take]]=shade(f);known[yy[take],xx[take]]=True
 if it%20000==0:print('raster',it,flush=True)
# Extend only UV filtering border (not rendered geometry) to eliminate edge black/mip bleeding.
coverage=int(known.sum());near=distance_transform_edt(~known,return_distances=False,return_indices=True);out[~known]=out[tuple(near[:,~known])]
dst=dest/'ground-detail.png';Image.fromarray(np.rint(out*255).astype(np.uint8),'RGB').save(dst,optimize=True)
print('BAKE',coverage,'of',N*N,'pixels',dst.stat().st_size,flush=True)
# Exact donor byte checks and exact triangle ownership on LOD0 only.
# Preserve both original vertex/index identity and the old materials for every
# non-ground triangle; no support owner or simplified LOD substitute.
def sha(b):return hashlib.sha256(b).hexdigest()
def pin(p):
 b=p.read_bytes();return {'uri':'/'+p.relative_to(public).as_posix(),'sha256':sha(b),'bytes':len(b)}
def decode(p):
 b=p.read_bytes();n,t=struct.unpack_from('<II',b,12);assert t==0x4e4f534a
 j=json.loads(b[20:20+n]);bn,bt=struct.unpack_from('<II',b,20+n);assert bt==0x004e4942
 return j,bytearray(b[28+n:28+n+bn])
def accessor(j,b,i):
 a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];dt={5126:'<f4',5121:'u1',5120:'i1',5125:'<u4',5123:'<u2'}[a['componentType']];k={'VEC3':3,'VEC2':2,'SCALAR':1,'VEC4':4}[a['type']];o=v.get('byteOffset',0)+a.get('byteOffset',0);it=np.dtype(dt).itemsize
 return np.ndarray((a['count'],k),dt,buffer=b,offset=o,strides=(v.get('byteStride',k*it),it)).copy()
def append(j,b,a,component,type_,target):
 while len(b)%4:b.append(0)
 o=len(b);raw=a.tobytes();b.extend(raw)
 j['bufferViews'].append({'buffer':0,'byteOffset':o,'byteLength':len(raw),'target':target})
 j['accessors'].append({'bufferView':len(j['bufferViews'])-1,'componentType':component,'count':len(a),'type':type_})
 return len(j['accessors'])-1
def write_glb(p,j,b):
 while len(b)%4:b.append(0)
 j['buffers'][0]['byteLength']=len(b)
 text=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode()
 text+=b' '*((-len(text))%4)
 p.write_bytes(struct.pack('<III',0x46546c67,2,12+8+len(text)+8+len(b))+struct.pack('<II',len(text),0x4e4f534a)+text+struct.pack('<II',len(b),0x004e4942)+b)
groundKeys=np.rint(loc*1e4).astype(np.int64)
groundTriangles={tuple(sorted(map(tuple,groundKeys[t]))) for t in tri}
registry=json.loads((public/'models/world-v4/legacy/original-crater-workshop-split-r3/manifest.json').read_text())
rows=[]
for row in registry['cells']:
 cell=row['chunkId'].rsplit('/',1)[-1]
 if cell not in {'0:-1','0:0','-1:-1','-1:0'}:continue
 old=row['asset']['visual']['lods'][0];oldPath=public/old['uri'].lstrip('/')
 # public-relative URI includes models/; no external/network lookup.
 assert oldPath.stat().st_size==old['byteLength'] and sha(oldPath.read_bytes())==old['sha256']
 j,b=decode(oldPath);assert len(j['meshes'])==1 and len(j['meshes'][0]['primitives'])==1
 pr=j['meshes'][0]['primitives'][0];attrs=pr['attributes'];pos=accessor(j,b,attrs['POSITION']);indices=accessor(j,b,pr['indices']).reshape(-1,3)
 keys=np.rint(pos*1e4).astype(np.int64)
 mask=np.array([tuple(sorted(map(tuple,keys[t]))) in groundTriangles for t in indices],dtype=bool)
 assert mask.sum()>18000 and (~mask).sum()>1000
 # The new primitive partitions the old exact triangle IDs, with the same
 # positions/normals. Preserve the original color attribute for all props.
 uv=((pos[:,:2]-MIN)/(MAX-MIN)).astype('<f4')
 uvAcc=append(j,b,uv,5126,'VEC2',34962)
 originalIdx=append(j,b,indices[~mask].reshape(-1).astype('<u4'),5125,'SCALAR',34963)
 groundIdx=append(j,b,indices[mask].reshape(-1).astype('<u4'),5125,'SCALAR',34963)
 assert len(indices[mask])+len(indices[~mask])==len(indices)
 j['images']=[{'uri':'ground-detail.png'}];j['samplers']=[{'magFilter':9729,'minFilter':9987,'wrapS':33071,'wrapT':33071}];j['textures']=[{'source':0,'sampler':0}]
 j['materials'].append({'name':'original-crater-ground-fragment-detail','pbrMetallicRoughness':{'baseColorFactor':[1,1,1,1],'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':1},'doubleSided':False})
 j['meshes'][0]['primitives']=[{**pr,'indices':originalIdx},{'attributes':{'POSITION':attrs['POSITION'],'NORMAL':attrs['NORMAL'],'TEXCOORD_0':uvAcc},'indices':groundIdx,'material':len(j['materials'])-1,'mode':4}]
 newPath=dest/('detail-'+cell.replace(':','.')+'.lod0.glb');write_glb(newPath,j,b)
 rows.append({'chunkId':row['chunkId'],'assetId':row['assetId'],'original':{'uri':old['uri'],'sha256':old['sha256'],'bytes':old['byteLength']},'visual':pin(newPath),'originalTriangles':int(len(indices)),'groundTriangles':int(mask.sum()),'propTriangles':int((~mask).sum())})
 print('DERIVED',cell,int(mask.sum()),len(indices),newPath.stat().st_size,flush=True)
assert len(rows)==4
manifest={'schemaVersion':1,'authority':'none','candidateOnly':True,'sourceShaderGitBlob':'522a2aa4979867d644bb205104e013ffb567d77a','sourceGroundTriangles':len(tri),'texture':pin(dst),'textureResolution':N,'coveragePixels':coverage,'cells':rows}
p=dest/'manifest.json';p.write_text(json.dumps(manifest,separators=(',',':'))+'\n',encoding='utf8')
print('MANIFEST',json.dumps(pin(p)),flush=True)
