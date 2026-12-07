"""Compile review-only exact static alternatives from the frozen R2/R3 catalogue.
No source geometry, registry, state binding or existing candidate pins changed."""
from pathlib import Path
import hashlib, importlib.util, json, math, sys
import numpy as np
from scipy.spatial import cKDTree
spec=importlib.util.spec_from_file_location('existing_hlod',Path(__file__).with_name('underground-hlod.py'))
H=importlib.util.module_from_spec(spec);spec.loader.exec_module(H)
root=H.ROOT; base=H.SRC/'c6-pre'; runtime=H.PUBLIC/'runtime'
def sha(p):return H.sha(p.read_bytes())
def near(a,b):return len(a)==len(b) and max(abs(x-y) for x,y in zip(a,b))<1e-7
def qmul(a,b):
 x,y,z,w=a;X,Y,Z,W=b
 return [w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z]
def compile_review(legacy=False):
 registry_path=runtime/'c-full-closed-r2.registry.json'
 registry=H.read(registry_path); chunks={c['chunkId']:c for c in registry['chunks']}
 envelope=H.read(runtime/'c-full-closed-r2.envelope.json')
 assert sha(registry_path)==envelope['registrySha256']
 catalogue=H.SRC/('hlod/catalog.json' if legacy else 'scale-r2/optimization/catalog.json')
 prior=H.read(runtime/'c-p01-closed.hlod-review.json') if legacy else {'groups':[]}
 held_ids={g['id'] for g in prior['groups']}
 excluded=[]
 groups=[]; rejected=[]; absent=[]; used=set()
 placements=[]
 for region in H.read(base/'registry-candidate.json')['regions']:
  source=root/region['source']['path'];assert sha(source)==region['source']['sha256']
  placements.extend((p,region['assemblyToWorld']) for p in H.read(source)['placements'] if p['chunkId'] in chunks)
 for row in H.read(catalogue)['groups']:
  matches=[(p,t) for p,t in placements if p['pack']==row['scene']]
  if not matches:absent.append(row['scene']+'/'+row['region']);continue
  for p,t in matches:
   c=chunks[p['chunkId']];id=c['chunkId']+'/'+row['region']
   if id in held_ids:excluded.append(id);continue
   try:
    offset=p.get('offsetENH',p.get('localOffset') if legacy else None)
    assert offset is not None,'unsupported placement frame'
    assert not c.get('roomId') and not c.get('layerId'),'scoped chunk'
    rot=t['rotation'];angle=math.atan2(rot[1][0],rot[0][0]);outer=[0,0,math.sin(angle/2),math.cos(angle/2)]
    def world(pos):return [sum(a*b for a,b in zip(rr,pos))+x for rr,x in zip(rot,t['translation'])]
    old=H.read(H.IN/row['scene']/(row['scene']+'.chunk.json'))
    insts={i['instanceId']:i for i in old['instances']};assets={a['assetId']:a for a in old['assets']}
    deps=[]; originals=[]; members=[]; vertices=[]
    for iid in row['replaces']:
     i=insts[iid];a=assets[i['assetId']];l=a['visual']['lods'][0];h=sha(H.path_for(l['uri']))
     hit=[x for x in c['instances'] if x['instanceId'].endswith('.'+iid) and x['assetId']==i['assetId']]
     assert len(hit)==1,'member identity'
     x=hit[0];now=registry['sharedAssets'][x['assetId']];nl=next(l for l in now['visual']['lods'] if l['level']==0)
     assert a['kind'] in ('fixed-static','repeated-static') and now['kind']==a['kind'] and not now.get('stateBinding') and not now.get('anchors') and not x.get('stateBinding') and not x.get('roomId') and not x.get('layerId'),'dynamic/scoped member'
     assert nl['uri']==l['uri'] and nl['sha256']==h,'changed visual source'
     st=i['transform'];wt=x['transform'];qr=qmul(outer,st['rotation'])
     assert near(world([v+w for v,w in zip(st['position'],offset)]),wt['position']),'position'
     assert near(qr,wt['rotation']) or near([-v for v in qr],wt['rotation']),'rotation'
     assert near([st['scale'][0],st['scale'][2],st['scale'][1]],wt['scale']),'scale'
     assert x['instanceId'] not in used,'overlapping member'
     deps.append(h);originals.append(i);members.append(dict(instanceId=x['instanceId'],assetId=x['assetId'],sourceSha256=h,transform=wt))
     _,j,b=H.source(a);mat=H.transform(st)
     for node in j['nodes']:
      if 'mesh' in node:
       for prim in j['meshes'][node['mesh']]['primitives']:
        vertices.append(H.arr(j,b,prim['attributes']['POSITION'])@mat[:3,:3].T+mat[:3,3])
    recipe=[sha(Path(H.__file__))]+([] if legacy else [sha(Path(__file__).with_name('underground-scale-hlod.py'))])+[deps,originals]
    fingerprint=H.sha(H.canon(recipe).encode())
    assert fingerprint==row['dependencyHash'],'offline fingerprint'
    file=H.path_for(row['uri']);assert sha(file)==row['sha256'] and file.stat().st_size==row['bytes'],'parent identity'
    j,b=H.parse(file);far=np.concatenate([H.arr(j,b,p['attributes']['POSITION']) for p in j['meshes'][0]['primitives']]);source=np.concatenate(vertices)
    assert len(far)==len(source),'vertex count'
    error=max(float(cKDTree(far).query(source)[0].max()),float(cKDTree(source).query(far)[0].max()))
    assert error<.0001,'world error'
    images=[]
    for im in j.get('images',[]):
     f=(file.parent/im['uri']).resolve();uri='/'+f.relative_to(root/'public').as_posix()
     images.append(dict(uri=uri,sha256=sha(f),bytes=f.stat().st_size))
    groups.append(dict(id=id,chunkId=c['chunkId'],domainId=c['domainId'],uri=row['uri'],sha256=row['sha256'],bytes=row['bytes'],dependencyHash=fingerprint,transform=dict(position=world(offset),rotation=outer,scale=[1,1,1]),members=members,images=images,primitivesBefore=row['primitivesBefore'],primitivesAfter=row['primitivesAfter'],triangles=row['triangles'],worldErrorM=error,vertexCount=len(source)))
    used.update(x['instanceId'] for x in members)
   except (AssertionError,KeyError,ValueError,StopIteration) as e:rejected.append(dict(id=id,reason=str(e)))
 result=dict(schemaVersion=1,candidateOnly=True,authority='none',selectionId=envelope['selectionId'],registrySha256=envelope['registrySha256'],catalogueSha256=sha(catalogue),groups=groups,rejected=rejected,absent=absent)
 if legacy:result['excludedP01']=excluded
 return result
def select_verified(out,review_hash,legacy=False):
 rows={};combined={};receipt_hashes=[]
 spans=('0-'+str(len(set(g['chunkId'] for g in out['groups']))),) if legacy else ('0-16','16-32')
 for span in spans:
  file=base/('c-'+('legacy' if legacy else 'scale')+'-hlod-pixel-receipt-'+span+'.json');receipt=H.read(file)
  assert receipt['reviewSha256']==review_hash and receipt['after']==0 and receipt['chunks']==int(span.split('-')[1])-int(span.split('-')[0]) and 'SwiftShader' in receipt['renderer']
  assert [receipt['start'],receipt['end']]==[int(x) for x in span.split('-')]
  receipt_hashes.append(sha(file))
  for row in receipt['rows']:
   assert row[0] not in rows;rows[row[0]]=row
  for row in receipt['combined']:
   assert row[0] not in combined;combined[row[0]]=row
 groups=out['groups'];assert set(rows)=={g['id'] for g in groups}
 def gate(before,after,large,mean,restored):
  return restored and before>after and large<.005 and mean<.5
 for row in rows.values():
  assert not row[1] or gate(*row[2:7]) and row[7] is None
 for row in combined.values():
  assert not row[1] or gate(*row[3:8])
  assert set(row[2])=={g['id'] for g in groups if g['chunkId']==row[0] and rows[g['id']][1]}
 selected=[g for g in groups if rows[g['id']][1] and combined.get(g['chunkId'],[None,False])[1]]
 return {**out,'groups':selected,'reviewSha256':review_hash,'pixelReceiptSha256':receipt_hashes,'heldGroups':[g['id'] for g in groups if g not in selected],'pixelGate':'individual and combined chunk render; SwiftShader; original source V/S retained'}
if __name__=='__main__':
 legacy='--legacy' in sys.argv;out=compile_review(legacy);data=(json.dumps(out,separators=(',',':'))+'\n').encode()
 prefix='c-full-closed-r2.'+('legacy-hlod' if legacy else 'scale-hlod')
 if '--emit' in sys.argv:(runtime/(prefix+'-review.json')).write_bytes(data)
 if '--select' in sys.argv:
  assert sha(runtime/(prefix+'-review.json'))==H.sha(data)
  out=select_verified(out,H.sha(data),legacy);data=(json.dumps(out,separators=(',',':'))+'\n').encode()
  (runtime/(prefix+'-verified.json')).write_bytes(data)
 groups=out['groups']
 print(json.dumps(dict(groups=len(groups),chunks=len(set(g['chunkId'] for g in groups)),members=sum(len(g['members']) for g in groups),before=sum(g['primitivesBefore'] for g in groups),after=sum(g['primitivesAfter'] for g in groups),maxErrorM=max((g['worldErrorM'] for g in groups),default=0),bytes=len(data),sha256=H.sha(data),rejected=out['rejected'],absent=len(out['absent']))))
