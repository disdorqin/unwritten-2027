"""R3 selection, shared state data and actual integrity inventory.
D-only offline selection contract, not an engine manifest installer."""
from sky_space_r2_common import *
import struct
B=BASE;R=B/'review-d-r3'
sky=['sky/main-island-r2','sky/residential-island-main-link-v2','sky/functional-islands-v1','sky/core-link-r3','sky/civic-r3']
station=['space/weiyang-tremor-r2','space/weiyang-service-r2','space/weiyang-expedition-r3']
planets=['alien/'+x.name for x in sorted((B/'alien').glob('x0*')) if (x/'height-grid.npy').is_file()]
parents=['alien/'+x.name for x in sorted((B/'alien').glob('x0*-parent-r3'))]
assert len(planets)==len(parents)==6
fleet='space/fleet-r3';orbit='alien/orbital-proxies-r3'
packages=sky+station+[fleet]+planets+parents+[orbit]
assets={};instances={};chunks=set();summary=[];included={};sky_assets=set();parent_assets=set()
# Same asset ID definitions must agree across all selected chunks.
# No unapproved alternative geometry or duplicate dock.
for name in packages:
    folder=B/name;d=load(folder/'index.json');assert d['chunks']
    count=0;seen=set();paths=[]
    for f in d['chunks']:
        p=folder/f;c=load(p);assert c['chunkId'] not in chunks,c['chunkId'];chunks.add(c['chunkId'])
        kept=[]
        for i in c['instances']:
            k=i['instanceId']
            if name==fleet and not k.startswith(('formation-','asteroid-','station-exterior')):continue
            ident=(i['domainId'],k);assert ident not in instances,ident
            instances[ident]=i;seen.add(i['assetId']);kept.append(k);count+=1
        if kept:
            paths.append({'path':p.relative_to(ROOT).as_posix(),'sha256':sha(p),'includedInstances':kept if name==fleet else 'all'})
            table={a['assetId']:a for a in c['assets']}
            ids={i['assetId'] for i in c['instances'] if i['instanceId'] in kept}
            while True:
                add={x for a in ids for x in table[a]['dependencies']}-ids
                if not add:break
                ids|=add
            for aid in ids:
                a=table[aid]
                if aid in assets:assert assets[aid]==a,(aid,name)
                assets[aid]=a
            if name in sky:sky_assets|=ids
            if name in parents+[orbit]:parent_assets|=ids
    included[name]=paths
    summary.append({'package':name,'sourceIndexSha256':sha(folder/'index.json'),'selectedChunks':len(paths),'selectedInstances':count,'directAssets':len(seen)})
# Actual bytes, source provenance, independent support URI and GLB header.
files={};support={};externalTextures={}
for aid,a in assets.items():
    assert a['source']['licenseId'] and a['source']['sourceRevision'],aid
    p=ROOT/a['collision']['uri'];assert p.is_file(),(aid,p)
    support[a['collision']['uri']]={'sha256':sha(p),'bytes':p.stat().st_size}
    for lod in a['visual']['lods']:
        uri=lod['uri'];p=PUBLIC/uri.lstrip('/');assert p.is_file(),(aid,p)
        if uri in files:continue
        with p.open('rb') as f:
            head=f.read(12)
            magic,version,length=struct.unpack('<4sII',head)
            assert magic==b'glTF' and version==2 and length==p.stat().st_size,(uri,magic,length)
            n,k=struct.unpack('<I4s',f.read(8));assert k==b'JSON'
            document=json.loads(f.read(n))
        for image in document.get('images',[]):
            imageUri=image.get('uri')
            if not imageUri or imageUri.startswith('data:'):continue
            # D uses external relative shared textures; resolve exactly once.
            assert ':' not in imageUri and not imageUri.startswith('/'),(uri,imageUri)
            tex=(p.parent/imageUri).resolve()
            assert tex.is_relative_to(PUBLIC.resolve()) and tex.is_file(),(uri,imageUri)
            key='/'+tex.relative_to(PUBLIC.resolve()).as_posix()
            externalTextures[key]={'sha256':sha(tex),'bytes':tex.stat().st_size}
        files[uri]={'sha256':sha(p),'bytes':length}
assert all(not assets[k]['collision']['supportRequired'] for k in parent_assets)
# Explicit presentation-only data for shared geometry. Existing original
# city default is physical empty, accepted event is the only authority.
# Never add a new state trigger, duplicate meshes, or replace collisions.
groups={}
for aid in sorted(sky_assets):
    a=assets[aid];fam=a['visual']['materialFamily']
    groups.setdefault(fam,[]).append(aid)
variants=[]
for fam,ids in groups.items():
    variants.append({'materialFamily':fam,'assetIds':ids,'ruin':{'colorMultiplierRGB':[.83,.86,.88],'warmLightFactor':0},'dream':{'colorMultiplierRGB':[1,1,.97],'warmLightFactor':1},'rules':'multiply original base color only; preserve textures/alpha; lights only existing semantic anchors; same geometry and collision in both states'})
state={'default':'ruin','activation':'accepted original sky dream event only; mapping to old dreamPresentation(bool) remains host-owned','sameGeometry':True,'sameCollision':True,'sameInstanceIds':True,'geometrySha256':hashlib.sha256(json.dumps({k:assets[k]['visual']['lods'] for k in sorted(sky_assets)},sort_keys=True).encode()).hexdigest(),'variants':variants,'noPermissionChange':True}
dump(B/'sky/state-variants-r3.json',state)
dump(R/'selection.json',{'baseline':'53992122f72afcbb0922f275f969bb5f4e229fbf','assetContractReadOnly':'d4eea5d496f38441581e8b7d57a69713932eae84','status':'offline review candidate only','packages':included,'exclusions':['sky/three-source-v1/street-p01 duplicate fixture','sky/residential-island-v1 superseded','old academy cutaway','space/hangar-lift-r3 rejected interface, do not mount','space/fleet-r3 original standalone dock/cabins (selected port-* in expansion wing instead)','visual parent not simultaneously drawn over fully ready child coverage'],'domainRules':{'sky':'select all five sky groups atomically; old core separate unchanged','station':'Tremor and service-wing frames remain distinct; no canonical link/registry permission','planet':'new candidate-xNN labels only; never replace old six domains','fleet':'only listed formation/asteroid/exterior instances; separate visual space','orbit':'visual-only unit radius models, shared presentation assets'},'stateVariants':'assets-source/world-v4/sky/state-variants-r3.json','parentPolicy':'parent visible until all required children ready; never collision or support','legacyAuthorityUnchanged':True})
dump(R/'integrity.json',{'groups':summary,'selectedUniqueAssets':len(assets),'selectedInstances':len(instances),'selectedChunkCount':sum(x['selectedChunks'] for x in summary),'uniqueGlbFiles':len(files),'uniqueGlbBytes':sum(x['bytes'] for x in files.values()),'uniqueSupportFiles':len(support),'visualFiles':files,'supportFiles':support,'externalTextureFiles':externalTextures,'uniqueExternalTextureBytes':sum(x['bytes'] for x in externalTextures.values()),'sourcePolicy':'source declarations retained; source license notices in original pack; no external fetch/AGPL copy','state':'hash/manifest selection check; not measured memory, GPU, FPS or runtime'})
print('PASS selection',len(packages),'packages',sum(x['selectedChunks'] for x in summary),'chunks',len(instances),'instances',len(assets),'unique assets',len(files),'GLBs',sum(x['bytes'] for x in files.values()),'bytes',flush=True)
print('shared sky state',len(sky_assets),'assets',len(groups),'material families, same geometry and support',flush=True)
