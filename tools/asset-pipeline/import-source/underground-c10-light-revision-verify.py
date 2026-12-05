"""Verify C10 real context bake bytes without Blender or rewriting resources."""
import hashlib,json,struct
from pathlib import Path
from PIL import Image
ROOT=Path(__file__).resolve().parents[3]
def sha(p): return hashlib.sha256(p.read_bytes()).hexdigest()
def glb(p):
 b=p.read_bytes(); assert b[:4]==b'glTF' and struct.unpack_from('<I',b,8)[0]==len(b)
 n,t=struct.unpack_from('<II',b,12); assert t==0x4e4f534a
 j=json.loads(b[20:20+n]); l,t=struct.unpack_from('<II',b,20+n);assert t==0x004e4942
 return j,b[28+n:28+n+l]
out=[]
for name in ['f1-west-warehouse-rooms-lit-r2','f1-upper-wall-loop-lit-r2']:
 p=next((ROOT/'assets-source/world-v4/underground/native-lighting'/name).glob('*context-bake.json'))
 d=json.loads(p.read_text(encoding='utf-8')); assert d['candidateOnly'] and not d['mountAllowed']
 for k,v in d['sourceDeps'].items():
  f=ROOT/k; assert sha(f)==v['sha256'] and f.stat().st_size==v['bytes'],k
 for v in d['previews']:
  f=ROOT/v['path'];assert sha(f)==v['sha256'] and f.stat().st_size==v['bytes'];Image.open(f).verify()
 orig,uv,tex=[ROOT/('public'+d[k]) for k in ['sourceUri','uv2Uri','textureUri']]
 assert sha(orig)==d['sourceSha256'] and sha(uv)==d['uv2Sha256'] and sha(tex)==d['textureSha256']
 j,b=glb(orig);jj,bb=glb(uv);assert bb[:d['geometryBufferBytes']]==b[:d['geometryBufferBytes']]
 assert jj['accessors'][:len(j['accessors'])]==j['accessors']
 assert jj['bufferViews'][:len(j['bufferViews'])]==j['bufferViews']
 count=0
 for m in jj['meshes']:
  for prim in m['primitives']:
   ac=jj['accessors'][prim['attributes']['TEXCOORD_1']]; view=jj['bufferViews'][ac['bufferView']]
   assert ac['type']=='VEC2' and ac['componentType']==5126
   off=view.get('byteOffset',0)+ac.get('byteOffset',0)
   for i in range(ac['count']):
    x,y=struct.unpack_from('<ff',bb,off+i*view.get('byteStride',8));assert 0<=x<=1 and 0<=y<=1
   count+=ac['count']
 im=Image.open(tex);assert im.size==(512,512) and im.mode=='RGB';im.verify()
 assert sha(ROOT/d['priorOverlayPreview'])==d['priorOverlaySha256']
 assert d['revisionMetrics']['darkFraction']<d['priorMetrics']['darkFraction']*.5
 assert d['revisionMetrics']['brightFraction']<.005
 assert d['revisionMetrics']['mean']>2*d['priorMetrics']['mean']
 out.append(dict(priorMetrics=d['priorMetrics'],revisionMetrics=d['revisionMetrics'],fixtures=len(d['fixturePlacements']),pack=name,receipt=str(p.relative_to(ROOT)).replace('\\','/'),receiptSha256=sha(p),dependencyCount=len(d['sourceDeps']),uv2Vertices=count,uv2Bytes=uv.stat().st_size,lightmapBytes=tex.stat().st_size,islands=d['islands'],nonzeroFraction=d['nonzeroIslandFraction'],imageMeanBefore=d['previewImageMeanBefore'],imageMeanAfter=d['previewImageMeanAfter'],baseMeshes=d['actualBaseMeshes'],overlayMeshes=d['actualOverlayMeshes'],visualStatus='OFFLINE_LIGHT_IMPROVED_RUNTIME_HOLD',verified=True))
print(json.dumps(dict(candidateOnly=True,mountAllowed=False,results=out),ensure_ascii=False))
