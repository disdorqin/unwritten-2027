"""Disk/geometry-side exact V/S/P/N budget for selected 22 D packages.
No new loader, cache, authority or GPU residency measurement."""
from sky_space_r2_common import *
import struct
R=BASE/'review-d-r3';OUT=BASE/'review-d-r5'
S=load(R/'selection.json');I=load(R/'integrity.json')
A={};cells={};filedata={};rawpackages={}
def read_glb(uri):
    if uri in filedata:return filedata[uri]
    p=PUBLIC/uri.lstrip('/');rec=I['visualFiles'][uri]
    assert p.stat().st_size==rec['bytes'] and sha(p)==rec['sha256']
    with p.open('rb') as f:
        h=f.read(20);magic,ver,total,n,tag=struct.unpack('<4sIII4s',h)
        assert magic==b'glTF' and ver==2 and total==rec['bytes'] and tag==b'JSON'
        d=json.loads(f.read(n))
    tris=0;prims=0;other=0;tex=set();embedded=set()
    for m in d.get('meshes',[]):
        for x in m['primitives']:
            prims+=1;k=x.get('mode',4);count=d['accessors'][x.get('indices',x['attributes']['POSITION'])]['count']
            if k==4:tris+=count//3
            elif k in [5,6]:tris+=max(0,count-2)
            else:other+=1
    for x in d.get('images',[]):
        if 'bufferView' in x:embedded.add(x['bufferView']);continue
        u=x.get('uri','')
        if not u or u.startswith('data:'):continue
        f=(p.parent/u).resolve();key='/'+f.relative_to(PUBLIC.resolve()).as_posix()
        assert key in I['externalTextureFiles'] and sha(f)==I['externalTextureFiles'][key]['sha256']
        tex.add(key)
    r={'bytes':rec['bytes'],'triangles':tris,'primitives':prims,'otherPrimitives':other,'externalTextures':sorted(tex),'embeddedTextureBytes':sum(d['bufferViews'][k]['byteLength'] for k in embedded)}
    filedata[uri]=r;return r
for pkg,entries in S['packages'].items():
    path=BASE/pkg
    rawpackages[pkg]=[]
    r=path/'residency.json'
    pmap={x['chunkId']:x.get('P',[]) for x in load(r)['cells']} if r.exists() else {}
    for e in entries:
        path=ROOT/e['path'];assert sha(path)==e['sha256'];d=load(path);key=d['chunkId'];assert key not in cells
        items=[i for i in d['instances'] if e['includedInstances']=='all' or i['instanceId'] in e['includedInstances']]
        table={a['assetId']:a for a in d['assets']};ids={i['assetId'] for i in items}
        while True:
            ext={x for id in ids for x in table[id]['dependencies']}-ids
            if not ext:break
            ids|=ext
        for id in ids:
            a=table[id]
            if id in A:assert a==A[id]
            A[id]=a
        cells[key]={'package':pkg,'domainId':d['domainId'],'instances':items,'V':ids,'S':{table[id]['collision']['uri'] for id in ids},'P':pmap.get(key,[]),'PSource':'existing pack residency' if key in pmap else 'unbound: no authored predicted table','N':'unbound'}
        rawpackages[pkg].append(key)
assert len(A)==I['selectedUniqueAssets']
def measure(ids,lod):
    uris={A[id]['visual']['lods'][0 if lod=='near' else -1]['uri'] for id in ids}
    data=[read_glb(u) for u in uris];tex={x for r in data for x in r['externalTextures']}
    return {'uniqueGlbCount':len(uris),'glbBytes':sum(r['bytes'] for r in data),'uniqueExternalTextures':len(tex),'externalTextureBytes':sum(I['externalTextureFiles'][x]['bytes'] for x in tex),'uniquePrototypeTriangles':sum(r['triangles'] for r in data),'uniquePrototypePrimitives':sum(r['primitives'] for r in data),'embeddedTextureBytesAlreadyInGLB':sum(r['embeddedTextureBytes'] for r in data)}
def support(ids):
    uris={A[id]['collision']['uri'] for id in ids}
    return {'files':len(uris),'bytes':sum(I['supportFiles'][u]['bytes'] for u in uris)}
def instances(items,lod):
    tris=prims=0
    for i in items:
        a=A[i['assetId']];uri=a['visual']['lods'][0 if lod=='near' else -1]['uri'];r=read_glb(uri)
        tris+=r['triangles'];prims+=r['primitives']
    return {'instanceTrianglesBeforeCulling':tris,'instancePrimitivesBeforeBatching':prims}
result=[];packstats=[]
for pkg,keys in rawpackages.items():
    ids=set().union(*(cells[k]['V'] for k in keys));items=[i for k in keys for i in cells[k]['instances']]
    packstats.append({'package':pkg,'chunks':len(keys),'instances':len(items),'uniqueAssets':len(ids),'near':{**measure(ids,'near'),**instances(items,'near')},'far':{**measure(ids,'far'),**instances(items,'far')},'support':support(ids),'role':'visual parent/proxy alternative; never simultaneously sum with ready children' if pkg.endswith('-parent-r3') or pkg.endswith('orbital-proxies-r3') else 'selected child/content'})
    for key in keys:
        c=cells[key];neighbors=[k for k in c['P'] if k in cells and cells[k]['domainId']==c['domainId']]
        pred=set(c['V'])
        for k in neighbors:pred|=cells[k]['V']
        result.append({'chunkId':key,'package':pkg,'V':len(c['V']),'S':len(c['S']),'P':neighbors,'PSource':c['PSource'],'N':c['N'],'currentNear':measure(c['V'],'near'),'currentFar':measure(c['V'],'far'),'currentSupport':support(c['V']),'predictedUnionNear':measure(pred,'near'),'predictedUnionFar':measure(pred,'far'),'predictedSupport':support(pred)})
# Verify all selected LOD files, including intermediate LODs, not just endpoints.
for a in A.values():
    for x in a['visual']['lods']:read_glb(x['uri'])
assert set(filedata)==set(I['visualFiles'])
whole={'uniqueGLBFiles':len(filedata),'uniqueGLBBytes':sum(r['bytes'] for r in filedata.values()),'uniqueExternalTextureBytes':I['uniqueExternalTextureBytes'],'uniqueIndependentSupportFiles':I['uniqueSupportFiles'],'supportBytes':sum(r['bytes'] for r in I['supportFiles'].values())}
assert whole['uniqueGLBBytes']==I['uniqueGlbBytes']
peak=lambda name: max(result,key=lambda r:r[name]['glbBytes']+r[name]['externalTextureBytes'])
maxima={}
for name in ['currentNear','currentFar','predictedUnionNear','predictedUnionFar']:
    x=peak(name);maxima[name]={'chunkId':x['chunkId'],'package':x['package'],**x[name]}
dump(OUT/'resource-budget.json',{'scope':'selected on-disk resources; exact GLB accessors and URI hash dedup; not actual GPU, decompressed memory, draw calls or runtime FPS','selectionSha256':sha(R/'selection.json'),'whole':whole,'cellMaxima':maxima,'packages':packstats,'cells':result,'rules':'V support dependencies use exact asset IDs; S sidecars separate; P only existing authored prediction, no inference across sealed domains; N unbound; parent alternatives excluded from additive current/next runtime claims'})
print('PASS budget',len(result),'selected cells',len(A),'assets',whole,flush=True)
for key,r in maxima.items():print(key,r['chunkId'],r['glbBytes'],r['externalTextureBytes'],flush=True)
