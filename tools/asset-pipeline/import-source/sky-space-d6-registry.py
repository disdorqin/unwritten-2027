"""D6-pre: deterministic review envelope from frozen R5 selection.
Data compiler only. No public loader/core, authority, production registry, or GLB writes.
Reuses exact source sidecars; unsupported ones remain blocked, never approximated.
"""
from pathlib import Path,PurePosixPath
import json,hashlib,subprocess,math,collections,copy,struct
import numpy as np
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4';OUT=B/'review-d6-pre';OUT.mkdir(exist_ok=True)
R5='72c6da97a4bc27b8606938c5c5bdbe334e08c1ad';AB='1f451eec5'
def git(ref,path):return subprocess.check_output(['git','show',ref+':'+path],cwd=ROOT)
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(raw):return hashlib.sha256(raw).hexdigest()
def pathstr(p):return p.relative_to(ROOT).as_posix()
def dump(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2,sort_keys=True,allow_nan=False)+'\n',encoding='utf8',newline='\n')
def canonical(d):return json.dumps(d,sort_keys=True,separators=(',',':'),ensure_ascii=False,allow_nan=False).encode()
def resolve(uri):
    assert isinstance(uri,str) and uri and '\\' not in uri and ':' not in uri and '%' not in uri and '?' not in uri and '#' not in uri,uri
    path=PurePosixPath(uri)
    assert '..' not in path.parts,uri
    if uri.startswith('/models/'):p=ROOT/'public'/uri[1:]
    elif uri.startswith('assets-source/'):p=ROOT/uri
    else:raise ValueError('unknown resource root '+uri)
    assert p.resolve().is_relative_to(ROOT.resolve()) and p.is_file(),uri
    return p
def record(uri,expected=None):
    p=resolve(uri);raw=p.read_bytes();r={'uri':uri,'path':pathstr(p),'sha256':sha(raw),'bytes':len(raw)}
    if expected:assert r['sha256']==expected['sha256'] and r['bytes']==expected['bytes'],('resource hash',uri)
    return r
def asquat(q):
    x,y,z,w=q;v=np.array([x,-z,y,w],float);assert abs(np.linalg.norm(v)-1)<.001
    return (v/np.linalg.norm(v)).tolist()
def quatmul(a,b):
    x,y,z,w=a;X,Y,Z,W=b
    return [w*X+x*W+y*Z-z*Y,w*Y-x*Z+y*W+z*X,w*Z+x*Y-y*X+z*W,w*W-x*X-y*Y-z*Z]
def rotation(q):
    x,y,z,w=q
    return np.array([[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]])
def yaw(a):return [0,0,math.sin(a/2),math.cos(a/2)]
def transform(t,frame):
    q=asquat(t['rotation']);s=[t['scale'][0],t['scale'][2],t['scale'][1]]
    R=rotation(yaw(frame['yawRadians']))
    return {'position':(R@np.array(t['position'])+frame['translationENH']).tolist(),'rotation':quatmul(yaw(frame['yawRadians']),q),'scale':s}
def bounds(a,t):
    from itertools import product
    vs=np.array(list(product(*zip(a['visual']['bounds']['min'],a['visual']['bounds']['max']))));R=rotation(t['rotation'])
    p=(vs*np.asarray(t['scale']))@R.T+np.array(t['position']);return p.min(0),p.max(0)
def refs(d):
    if isinstance(d,dict):
        for v in d.values():yield from refs(v)
    elif isinstance(d,list):
        for v in d:yield from refs(v)
    elif isinstance(d,str) and (d.startswith('assets-source/') or d.startswith('/models/')):yield d
selp=B/'review-d-r3/selection.json';integp=B/'review-d-r3/integrity.json'
S=read(selp);I=read(integp);assert S==json.loads(git(R5,pathstr(selp))) and I==json.loads(git(R5,pathstr(integp)))
res={}
for table in ['visualFiles','supportFiles','externalTextureFiles']:
    for u,r in sorted(I[table].items()):res[u]=record(u,r)
# External dependencies as explicitly referenced by GLB JSON, not filename guesses.
for u in sorted(I['visualFiles']):
    p=resolve(u)
    with p.open('rb') as f:
        magic,ver,size,n,tag=struct.unpack('<4sIII4s',f.read(20));assert magic==b'glTF' and ver==2 and size==res[u]['bytes'] and tag==b'JSON'
        d=json.loads(f.read(n))
    external=[]
    for r in d.get('images',[])+d.get('buffers',[]):
        v=r.get('uri','')
        if not v or v.startswith('data:'):continue
        assert not v.startswith('/') and ':' not in v and '\\' not in v and '%' not in v,v
        dep=(p.parent/v).resolve();assert dep.is_relative_to((ROOT/'public').resolve())
        k='/'+dep.relative_to(ROOT/'public').as_posix();assert k in res,k;external.append(k)
    res[u]['externalDependencies']=sorted(set(external))
frames=read(B/'space/weiyang-expedition-r3/r4-joint-frames.json')
identity={'translationENH':[0,0,0],'yawRadians':0}
planetOld=['alien-red-landing','alien-red-quarry','alien-garden-dome','alien-garden-isles','alien-signal-relay','alien-signal-observatory']
frameMap={};packages={};defs={};placements={};chunks=[];dynamic=[];sidecars={};partitions=collections.defaultdict(list)
localNames=collections.Counter()
for pkg,entries in sorted(S['packages'].items()):
    for e in entries:
        c=read(ROOT/e['path'])
        for i in c['instances']:
            if e['includedInstances']=='all' or i['instanceId'] in e['includedInstances']:localNames[i['instanceId']]+=1
aliases={}
for pkg,entries in sorted(S['packages'].items()):
    folder=B/pkg;idx=read(folder/'index.json')
    frame=frames['service'] if pkg in ['space/weiyang-service-r2','space/weiyang-expedition-r3'] else frames['tremor'] if pkg=='space/weiyang-tremor-r2' else identity
    frameMap[pkg]={'sourcePosition':'ENH metres','sourceRotationScale':'render XYZ quaternion and scale','compiledRotationScale':'ENH quaternion and scale','outerAssemblyTransform':{'translationENH':frame['translationENH'],'yawRadians':frame['yawRadians']},'candidateDomain':idx['domainId'],'legacyReferenceOnly':'sky' if pkg.startswith('sky/') else 'weiyang-hub' if pkg.startswith('space/weiyang-') else planetOld[int(pkg.split('/')[1][1:3])-1] if pkg.startswith('alien/x') else None,'approved':False}
    keys=[]
    for e in entries:
        p=ROOT/e['path'];assert sha(p.read_bytes())==e['sha256'],e['path'];c=read(p);key=c['chunkId'];assert key not in [x['chunkId'] for x in chunks]
        ids={i['instanceId'] for i in c['instances']}
        requested=ids if e['includedInstances']=='all' else set(e['includedInstances']);assert requested<=ids
        items=[i for i in c['instances'] if i['instanceId'] in requested];assert items
        table={a['assetId']:a for a in c['assets']};needed={i['assetId'] for i in items}
        while True:
            extra={dep for id in needed for dep in table[id]['dependencies']}-needed
            if not extra:break
            assert extra<=table.keys();needed|=extra
        for id in sorted(needed):
            a=table[id]
            if id in defs:assert defs[id]==a,('conflicting shared definition',id)
            else:defs[id]=a
        out=[];lo=[];hi=[]
        for i in items:
            sourceId=i['instanceId'];id=pkg+':'+sourceId if localNames[sourceId]>1 else sourceId;assert id not in placements
            alias=pkg+':'+sourceId;assert alias not in aliases;aliases[alias]=id
            t=transform(i['transform'],frame);p0,p1=bounds(table[i['assetId']],t);lo.append(np.minimum(p0,t['position']));hi.append(np.maximum(p1,t['position']))
            j={k:v for k,v in i.items() if k!='stateBinding'};j['instanceId']=id;j['transform']=t;out.append(j)
            placements[id]={'package':pkg,'sourceChunk':key,'sourceInstanceId':sourceId,'sourceTransform':i['transform'],'compiledTransform':t,'assetId':i['assetId']}
            if 'stateBinding' in i or table[i['assetId']]['kind']=='dynamic-interactive':
                dynamic.append({'instanceId':id,'assetId':i['assetId'],'package':pkg,'sourceInstanceId':sourceId,'originalCandidateBinding':i.get('stateBinding'),'approvedBinding':None,'defaultTransform':t,'enabled':False})
        chunk={'schemaVersion':1,'chunkId':key,'domainId':c['domainId'],'bounds':{'min':np.min(lo,0).tolist(),'max':np.max(hi,0).tolist()},'assets':[table[id] for id in sorted(needed)],'instances':sorted(out,key=lambda x:x['instanceId'])}
        chunks.append(chunk);keys.append(key);partitions[c['domainId']].append(key)
    packages[pkg]={'index':pathstr(folder/'index.json'),'indexSha256':sha((folder/'index.json').read_bytes()),'chunks':sorted(keys),'frame':frameMap[pkg],'metadataPolicy':'use existing index for routes/openLeafPoses/portals, never register permissions'}
assert len(chunks)==704 and len(placements)==2529 and len(defs)==806 and len(packages)==22
# Explicit, source-authored boxes only. No visual bounds are used as physics.
VISUAL={'visual-only parent fallback','visual-only orbit proxy','visual-only ground mark; terrain owns support','visual flush decorative road edging; original terrain is support','visual overlay only; no added support','visual surface overlay; terrain owns support','visual underside rock/roots only','visual-only transparent cloud sheet; no collision or support','visual-only distant cockpit proxy','visual-only station exterior candidate','visual-only water','exterior roof overlay; original roof owns obstacles and floor'}
BOUNDS={'conservative trunk-foot envelope','excluded-visual-footprint','conservative-instrument-box','conservative-furniture-box','conservative-occupied-object'}
BOXES={'solid pressure bulkhead':'obstacles','solid sliding leaf':'boxes','solid independently sliding leaf':'boxes','solid glazing obstacle':'boxes','independent actual gate leaf local pivot at origin':'boxes','marking overlay and actual edge light obstacle boxes':'boxes','actual decorative street light and base obstacles':'boxes','ground overlay and seating':'boxes','real obstacles on independent main terrain':'boxes','actual solid decorative bridge approach gateway':'boxes','solid covered service equipment':'boxes'}
def makeboxes(boxes):
    ans=[]
    for b in boxes:
        if abs(b.get('yawRadians',0))>1e-10:return None
        c=np.array(b['centerENH']);s=np.array(b['sizeENH']);assert np.all(s>0)
        ans.append({'min':(c-s/2).tolist(),'max':(c+s/2).tolist()})
    return ans
# Raw sidecar refs may reference additional original source resources outside
# the selected V set; verify each actual repo path, list unresolved explicitly.
missing=[]
for id,a in sorted(defs.items()):
    u=a['collision']['uri'];raw=read(resolve(u));kind=raw.get('kind','door-or-source-record')
    deps=[]
    for r in sorted(set(refs(raw))):
        if r==u:continue
        try:
            if r not in res:res[r]=record(r)
            deps.append(r)
        except (AssertionError,ValueError):
            missing.append({'assetId':id,'uri':r})
    category='exact-provider-required' if a['collision']['supportRequired'] else 'obstacle-provider-required'
    v2=None;bb=None
    if kind in VISUAL and not a['collision']['supportRequired']:bb=[];category='explicit-visual-only'
    elif kind in BOUNDS and not a['collision']['supportRequired']:bb=[raw['boundsENH']];category='declared-conservative-blocker'
    elif kind=='box' and not a['collision']['supportRequired']:bb=makeboxes([raw]);category='declared-box-blocker'
    elif kind in BOXES and not a['collision']['supportRequired']:bb=makeboxes(raw[BOXES[kind]]);category='declared-box-blocker' if bb is not None else 'oriented-box-provider-required'
    if kind=='exact-triangulated-heightfield':category='heightfield-provider-required'
    elif kind in ['source-bsp-cell','source-moving-bsp-model']:category='bsp-provider-required'
    elif kind=='dwelling-analytic-support-v1':category='dwelling-provider-required'
    elif 'hinged' in kind or 'closedYaw' in raw:category='dynamic-closed-provider-required'
    if a['kind']=='dynamic-interactive' and bb is not None:category='dynamic-closed-box-candidate'
    if bb is not None:
        assert not a['collision']['supportRequired']
        v2={'schemaVersion':2,'assetId':id,'source':u,'frame':{'space':'instance-local','axes':'ENH'},'floors':[],'colliders':bb}
        p=OUT/'collision-v2'/(id+'.json');dump(p,v2);v2record=record(pathstr(p));res[v2record['uri']]=v2record
    else:v2record=None
    sidecars[id]={'source':res[u],'kind':kind,'category':category,'requiredSupport':a['collision']['supportRequired'],'sourceFrame':raw.get('frame','asset-local ENH or source mesh/BSP frame; see exact sidecar'),'sourceReferences':deps,'v2Candidate':v2record,'supportReady':False,'mountAllowed':False}
# preserve shared raw definition; substitute only explicitly converted v2 URI
# in the candidate payload. Dynamic stateBinding is never approved.
compiledDefs={}
for id,a in sorted(defs.items()):
    a=copy.deepcopy(a);v=sidecars[id]['v2Candidate']
    if v:a['collision']['uri']=v['uri']
    compiledDefs[id]=a
for c in chunks:c['assets']=[compiledDefs[a['assetId']] for a in c['assets']]
# Parent coverage alternatives remain separate; no movement from parent.
parents=[]
for pkg in sorted(packages):
    if pkg.endswith('-parent-r3'):
        d=read(B/pkg/'index.json');source='alien/'+d['sourceLandingArea'].split('/')[-1] if isinstance(d['sourceLandingArea'],str) else None
        prefix=pkg.split('/')[1][:3];child=next(x for x in packages if x.startswith('alien/'+prefix+'-') and not x.endswith('-parent-r3'))
        parents.append({'parent':packages[pkg]['chunks'][0],'children':packages[child]['chunks'],'sourceCoverage':d['nearCoverageChildren'],'heightGridSha256':d['heightGridSha256'],'collision':False,'hideOnlyWhenChildrenReady':True})
        assert len(parents[-1]['children'])==64
# All original domains retained; no proposed wire migrations.
old=git(AB,'src/presence/world-domain-registry.ts')
abpaths=['src/shared/world-v4/schema.ts','src/shared/world-v4/validate.ts','src/shared/world-v4/coordinates.ts','src/client/engine/world/domain-loader.ts','src/client/engine/physics/collision-sidecar.ts','src/client/engine/physics/support.ts','src/client/engine/assets/registry.ts','tools/asset-pipeline/export-legacy/compile-legacy-world.mjs','src/presence/world-domain-registry.ts']
summary={'chunks':len(chunks),'instances':len(placements),'assets':len(defs),'packages':len(packages),'qualifiedPlacementIds':sum(n for n in localNames.values() if n>1),'duplicateLocalNames':sum(n>1 for n in localNames.values()),'sharedAssetReferences':sum(len(c['assets']) for c in chunks)-len(defs),'convertedV2Assets':sum(s['v2Candidate'] is not None for s in sidecars.values()),'dynamicPlacements':len(dynamic),'supportCategories':dict(collections.Counter(s['category'] for s in sidecars.values())),'unresolvedSourceRefs':missing}
env={'candidateOnly':True,'mountAllowed':False,'sourceSelection':{'commit':R5,'selection':pathstr(selp),'selectionSha256':sha(selp.read_bytes()),'integrity':pathstr(integp),'integritySha256':sha(integp.read_bytes())},'referenceAB':subprocess.check_output(['git','rev-parse',AB],cwd=ROOT,text=True).strip(),'pinnedAB':{p:sha(git(AB,p)) for p in abpaths},'registryPayload':{'schemaVersion':1,'domainId':'d6-pre-review-only','chunks':sorted(chunks,key=lambda c:c['chunkId'])},'assetDefinitions':compiledDefs,'packages':packages,'domainPartitions':dict(partitions),'placements':placements,'placementAliases':aliases,'sidecarIndex':sidecars,'resourceIndex':res,'dynamic':sorted(dynamic,key=lambda d:d['instanceId']),'parentAlternatives':parents,'oldAuthority':{'registrySource':'src/presence/world-domain-registry.ts','sha256':sha(old),'unchanged':True,'noCandidateDomainRegistration':True,'oldSkyAndHubAndSixLandingDomainsRetained':True},'stats':summary,'exclusions':S['exclusions'],'stateVariants':S['stateVariants'],'blockers':['B01 exact terrain/polygon/mesh/BSP providers and dynamic S','B02 independent S-only donor registration','B03 legacy compiler rejects repeated assetId and root URI; candidate envelope is not production registry','B04 original wire origin and bounds review; no migration','room/floor/parent/portal working set not implemented in pinned AB','R6 action/state authority approval absent']}
dump(OUT/'registry-candidate.json',env)
print('PASS D6 candidate compiler',summary,flush=True)
