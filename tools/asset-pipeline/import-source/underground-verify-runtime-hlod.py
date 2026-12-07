"""Verify actual selected P01 HLOD source identities; emit companion JSON to stdout.
No regeneration, no authority, no mesh/sidecar substitution at build time."""
from pathlib import Path
import json, hashlib, math, sys
root=Path(__file__).resolve().parents[3]
def read(p):return json.loads((root/p).read_text(encoding='utf-8'))
def sha(p):return hashlib.sha256((root/p).read_bytes()).hexdigest()
def canon(x):return json.dumps(x,sort_keys=True,separators=(',',':'))
def file(uri):return 'public/'+uri.lstrip('/')
base='assets-source/world-v4/underground/'
path='public/models/world-v4/underground/runtime/c-p01-closed.registry.json'
f=read(base+'c6-pre/registry-candidate.json');g=f['regions'][0];r=read(path)
assert sha(g['source']['path'])==g['source']['sha256']
source=read(g['source']['path'])
t=g['assemblyToWorld'];rot=t['rotation'];angle=math.atan2(rot[1][0],rot[0][0]);outer=[0,0,math.sin(angle/2),math.cos(angle/2)]
def world(p):return [sum(a*b for a,b in zip(row,p))+x for row,x in zip(rot,t['translation'])]
def qmul(a,b):
 x,y,z,w=a;X,Y,Z,W=b
 return [w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z]
def near(a,b):return max(abs(x-y) for x,y in zip(a,b))<1e-7
groups=[];rejected=[];used=set()
for row in read(base+'hlod/catalog.json')['groups']:
 placements=[p for p in source['placements'] if p['pack']==row['scene'] and any(c['chunkId']==p['chunkId'] for c in r['chunks'])]
 if len(placements)!=1:continue
 p=placements[0];c=next(c for c in r['chunks'] if c['chunkId']==p['chunkId'])
 try:
  m=read('public/models/world-v4/underground/native-fusion/'+row['scene']+'/'+row['scene']+'.chunk.json')
  old={x['instanceId']:x for x in m['instances']};assets={a['assetId']:a for a in m['assets']}
  assert sha(file(row['uri']))==row['sha256']
  deps=[];insts=[];members=[]
  for iid in row['replaces']:
   i=old[iid];a=assets[i['assetId']];lod=a['visual']['lods'][0];h=sha(file(lod['uri']))
   matches=[x for x in c['instances'] if x['instanceId'].endswith('.'+iid) and x['assetId']==i['assetId']]
   assert len(matches)==1,'placement identity'
   x=matches[0];now=r['sharedAssets'][x['assetId']];nl=next(l for l in now['visual']['lods'] if l['level']==0)
   assert a['kind'] in ('fixed-static','repeated-static') and now['kind']==a['kind'] and not now.get('stateBinding') and not now.get('anchors') and not x.get('stateBinding')
   assert nl['uri']==lod['uri'] and nl['sha256']==h,'visual source changed'
   st=i['transform'];wt=x['transform'];offset=p['offsetENH']
   assert near(world([a+b for a,b in zip(st['position'],offset)]),wt['position']),'position'
   qr=qmul(outer,st['rotation']);assert near(qr,wt['rotation']) or near([-v for v in qr],wt['rotation']),'rotation'
   assert near([st['scale'][0],st['scale'][2],st['scale'][1]],wt['scale']),'scale'
   assert x['instanceId'] not in used
   deps.append(h);insts.append(i);members.append(dict(instanceId=x['instanceId'],assetId=x['assetId'],sourceSha256=h,transform=wt))
  digest=hashlib.sha256(canon([sha('tools/asset-pipeline/import-source/underground-hlod.py'),deps,insts]).encode()).hexdigest()
  assert digest==row['dependencyHash'],'offline recipe fingerprint changed'
  # Preserve real GLB image dependency identities from its JSON chunk.
  b=(root/file(row['uri'])).read_bytes();n=int.from_bytes(b[12:16],'little');j=json.loads(b[20:20+n])
  images=[]
  for im in j.get('images',[]):
   image=(root/file(row['uri'])).parent/im['uri'];rel=image.resolve().relative_to(root/'public').as_posix()
   images.append({'uri':'/'+rel,'sha256':sha('public/'+rel),'bytes':image.stat().st_size})
  group=dict(id=c['chunkId']+'/'+row['region'],chunkId=c['chunkId'],domainId=c['domainId'],uri=row['uri'],sha256=row['sha256'],bytes=row['bytes'],dependencyHash=digest,transform={'position':world(p['offsetENH']),'rotation':outer,'scale':[1,1,1]},members=members,images=images,primitivesBefore=row['primitivesBefore'],primitivesAfter=row['primitivesAfter'],triangles=row['triangles'])
  groups.append(group);used.update(x['instanceId'] for x in members)
 except (AssertionError,KeyError,StopIteration,ValueError) as e:rejected.append({'scene':row['scene'],'region':row['region'],'reason':str(e)})
out={'schemaVersion':1,'candidateOnly':True,'authority':'none','selectionId':'c-p01-closed','registrySha256':sha(path),'groups':groups,'rejected':rejected}
def measure_group(group):
 import importlib.util
 import numpy as np
 from scipy.spatial import cKDTree
 spec=importlib.util.spec_from_file_location('existing_hlod',Path(__file__).with_name('underground-hlod.py'))
 H=importlib.util.module_from_spec(spec);spec.loader.exec_module(H)
 row=next(x for x in read(base+'hlod/catalog.json')['groups'] if group['id'].endswith('/'+x['region']) and x['sha256']==group['sha256'])
 m=read('public/models/world-v4/underground/native-fusion/'+row['scene']+'/'+row['scene']+'.chunk.json')
 old={x['instanceId']:x for x in m['instances']};assets={a['assetId']:a for a in m['assets']}
 near=[]
 for iid in row['replaces']:
  i=old[iid];a=assets[i['assetId']];_,j,b=H.source(a);mat=H.transform(i['transform'])
  for node in j['nodes']:
   if 'mesh' not in node:continue
   for p in j['meshes'][node['mesh']]['primitives']:
    near.append(H.arr(j,b,p['attributes']['POSITION'])@mat[:3,:3].T+mat[:3,3])
 j,b=H.parse(root/file(row['uri']));far=[H.arr(j,b,p['attributes']['POSITION']) for p in j['meshes'][0]['primitives']]
 a=np.concatenate(near);b=np.concatenate(far);assert len(a)==len(b)
 err=max(float(cKDTree(a).query(b)[0].max()),float(cKDTree(b).query(a)[0].max()))
 assert err<.0001
 group['worldErrorM']=err;group['vertexCount']=len(a)

 return group
if '--summary' in sys.argv:print(json.dumps({'groups':[{k:g[k] for k in ('id','bytes','primitivesBefore','primitivesAfter','triangles')}|{'members':len(g['members'])} for g in groups],'rejected':rejected}))
elif '--select-p01' in sys.argv:
 review='public/models/world-v4/underground/runtime/c-p01-closed.hlod-review.json'
 receipt=read(base+'c6-pre/c-hlod-p01-group-pixel-receipt.json')
 assert sha(review)==receipt['reviewSha256']
 reviewed=read(review)
 assert len(reviewed['groups'])==len(receipt['rows'])==13
 rows={x['id']:x for x in receipt['rows']};assert len(rows)==13
 selected=[]
 for group in reviewed['groups']:
  row=rows[group['id']]
  assert row['members']==len(group['members']) and row['primitivesBefore']==group['primitivesBefore'] and row['primitivesAfter']==group['primitivesAfter']
  passed=row['restoredExact'] and row['maxLargeDiffFraction']<.005 and row['maxMeanChannelDelta']<.5 and sum(row['beforeDraws'])>sum(row['afterDraws'])
  assert passed==row['pass']
  if passed:selected.append(group)
 assert len(selected)==12
 data=(json.dumps({**reviewed,'groups':selected,'pixelReceiptSha256':sha(base+'c6-pre/c-hlod-p01-group-pixel-receipt.json'),'heldGroups':[x['id'] for x in receipt['rows'] if not x['pass']]},separators=(',',':'))+'\n').encode()
 dest=root/'public/models/world-v4/underground/runtime/c-p01-closed.hlod-verified.json';dest.write_bytes(data)
 print(json.dumps({'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),'groups':len(selected)}))
elif '--compile-p01' in sys.argv:
 assert len(groups)==13 and not rejected
 for group in groups:measure_group(group)
 dest=root/'public/models/world-v4/underground/runtime/c-p01-closed.hlod-review.json'
 # This is a derived companion build product, not a source mutation or
 # selection of the older accepted registry. Existing first pin stays.
 data=(json.dumps(out,separators=(',',':'))+'\n').encode()
 dest.write_bytes(data)
 print(json.dumps({'sha256':hashlib.sha256(data).hexdigest(),'bytes':len(data),'groups':len(groups),'members':sum(len(g['members']) for g in groups),'maxErrorM':max(g['worldErrorM'] for g in groups),'primitivesBefore':sum(g['primitivesBefore'] for g in groups),'primitivesAfter':sum(g['primitivesAfter'] for g in groups)}))
elif '--group' in sys.argv:
 group=next(g for g in groups if g['id']==sys.argv[sys.argv.index('--group')+1])
 if '--measure' in sys.argv:measure_group(group)
 print(json.dumps(group,separators=(',',':')))
else:print(json.dumps(out,separators=(',',':')))
