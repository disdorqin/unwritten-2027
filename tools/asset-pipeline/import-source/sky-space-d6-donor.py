"""C6-B02: immutable D donor receipt; no binary duplication or R5 substitution."""
from pathlib import Path
import subprocess,json,hashlib
ROOT=Path(__file__).resolve().parents[3]
PIN='347130b692850a2eddbf96604f6b12193d0b8faf'
C='d10b57491'
BASE='assets-source/world-v4/sky/three-source-v1'
OUT=ROOT/'assets-source/world-v4/review-d6-pre';OUT.mkdir(exist_ok=True)
def git(commit,path):return subprocess.check_output(['git','show',commit+':'+path],cwd=ROOT)
def digest(raw):return hashlib.sha256(raw).hexdigest()
def pinned(path):
    raw=git(PIN,path);work=(ROOT/path).read_bytes();assert git('HEAD',path)==raw,('tracked fixed donor changed',path)
    assert work==raw or (Path(path).suffix in ['.json','.svg','.md','.txt'] and work.replace(b'\r\n',b'\n')==raw),('fixed donor changed',path)
    return {'path':path,'sha256':digest(raw),'bytes':len(raw),'gitRef':PIN,'checkoutLineEndings':'exact' if work==raw else 'CRLF; hash canonical git blob'}
def read(path):return json.loads(git(PIN,path))
c=json.loads(git(C,'assets-source/world-v4/underground/c6-pre/registry-candidate.json'))['donor'];assert c['sourceCommit']==PIN
protos={x['assetId']:x for x in read(BASE+'/prototypes.json')['assets']};stats=read(BASE+'/asset-stats.json')
homes=[];assets={};ids=set()
for lot in [220,246]:
    base=f'{BASE}/house-{lot}';assembly=read(base+'/assembly.json');support=read(base+'/support.json')
    deps={x['assetId'] for x in assembly['components']};ids|=deps
    files=[pinned(base+'/'+n) for n in ['assembly.json','support.json','building.json','dwelling.json','openings.json','plan.svg']]
    doors=[]
    for d in support['dynamicDoors']:
        key=d['assetId'].split('.')[-1];path=base+'/'+key+'.json';r=read(path)
        inst=next(i for i in assembly['components'] if i['instanceId']==d['instanceId'])
        assert inst['transform']['position']==r['hinge'] and inst['stateBinding']==d['stateBinding']
        doors.append({'definition':d,'fixedDoorSpec':r,'closedPlacement':inst,'file':pinned(path),'stateAuthority':'unbound; default closed; C checks swept clearance independently'})
    ca=next(x for x in c['homes'] if x['id']==assembly['id'])
    csrc=json.loads(git(C,ca['source']['path']));assert csrc['sourceSupportSha256']==files[1]['sha256']
    homes.append({'id':assembly['id'],'sourceOrigin':assembly['sourceOrigin'],'components':assembly['components'],'files':files,'support':support,'doors':doors,'CAlreadyPlacedSupport':{'source':ca['source'],'sidecar':ca['sidecar'],'assetId':ca['assetId'],'floors':ca['floors'],'blockers':ca['blockers'],'outerTransformOnly':ca['outerTransformOnly'],'warning':'C city local render XYZ already placed; do not apply house transform again'}})
expected={x['assetId']:x for x in c['assets']};assert ids==set(expected) and len(ids)==15
for id in sorted(ids):
    a=protos[id];ce=expected[id];assert a=={k:v for k,v in ce.items() if k!='pinnedLods'},id
    rec=[]
    for i,lod in enumerate(a['visual']['lods']):
        r=pinned('public'+lod['uri']);assert r['sha256']==stats[id]['sha256'][i]==ce['pinnedLods'][i]['sha256'];assert r['bytes']==stats[id]['lodBytes'][i]==ce['pinnedLods'][i]['bytes']
        rec.append({**lod,**r})
    assets[id]={'definition':a,'lods':rec,'localSupport':pinned(a['collision']['uri'])}
    assert set(a['dependencies'])<=ids
notices=[pinned(BASE+'/notices/'+n) for n in ['town-MIT.txt','ircss-MIT.txt','ircss-houses-MIT.txt','ircss-parts-MIT.txt','vki-CC0.txt']]
out={'candidateOnly':True,'mountAllowed':False,'sourceCommit':PIN,'CReference':C,'sourceRevisions':read(BASE+'/prototypes.json')['sourceRevisions'],'sourceNotice':pinned(BASE+'/README.md'),'notices':notices,'assets':assets,'homes':homes,'frame':'positions ENH metres, original render quaternion and scale XYZ; convert once for AB. Source support local ENH. C preplaced S receives outer transform only.','upgradePolicy':'R5 corrected D-specific house mothers are not part of this donor. C fixed stairs and 90-degree door remain original; no automatic upgrade.','counts':{'assets':len(ids),'lods':sum(len(a['lods']) for a in assets.values()),'doors':sum(len(h['doors']) for h in homes),'CPlacedFloors':sum(h['CAlreadyPlacedSupport']['floors'] for h in homes),'CPlacedBlockers':sum(h['CAlreadyPlacedSupport']['blockers'] for h in homes)}}
(OUT/'c6-b02-fixed-donor.json').write_text(json.dumps(out,ensure_ascii=False,indent=2,sort_keys=True)+'\n',encoding='utf8')
print('PASS exact donor / C pinned definitions / working tree bytes',out['counts'],flush=True)
