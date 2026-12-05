"""R4/R5 final offline selection and protected legacy interface inventory.
Do not import this as a runtime manifest. No permissions granted."""
from pathlib import Path
import json,hashlib,itertools,math
import numpy as np
from shapely.geometry import Polygon,box
from shapely.affinity import affine_transform
ROOT=Path(__file__).resolve().parents[3]
S=ROOT/'assets-source/world-v4/underground';PUB=ROOT/'public'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def dump(p,d):p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n',encoding='utf8')
def ref(p):assert p.is_file(),p;return dict(path=p.relative_to(ROOT).as_posix(),bytes=p.stat().st_size,sha256=sha(p))
def pub(u):return PUB/u.lstrip('/')
def polygon(b,t):
    r=np.array(t['rotation']);o=np.array(t['translation'])
    assert np.allclose(r.T@r,np.eye(3),atol=1e-7) and np.isclose(np.linalg.det(r),1)
    return affine_transform(box(*[b['min'][0],b['min'][1],b['max'][0],b['max'][1]]),[r[0,0],r[0,1],r[1,0],r[1,1],o[0],o[1]]),(b['min'][2]+o[2],b['max'][2]+o[2])
def main():
    groups=[];records=[];assets={};support={};dynamic=[];global_bounds=[];seen=set();preview=[]
    for g in ('mine','river','city','palace'):
        d=S/'scale-r2'/(g+'-r5');m=read(d/'assembly.json');r=read(d/'review-index.json')
        ad=S/'r4/legacy-bridge'/g/'adapter.json';a=read(ad);assert a['authority']=='unbound' and a['openTrialRayAudit']['failed']==0
        assert all(x['accepted'] for x in a['oldSideSourceSamples']) and a['closedOriginalRays']==9
        assert a['registryCandidate']['withinUnsignedCm65535'] and not a['placementScreen'][-1]['conflicts']
        assert len(m['chunks'])==r['reachableChunks'] and not r['oversizeChunks']
        ids={x['chunkId'] for x in m['chunks']};assert not seen&ids;seen|=ids
        assert set(x['chunkId'] for x in r['records'])==ids
        for c in m['chunks']:
            p,h=polygon(c['bounds'],a['localToWorld']);global_bounds.append((g,c['chunkId'],p,h))
        for q in r['resources']:
            f=pub(q['uri']);assert f.stat().st_size==q['bytes'] and sha(f)==q['sha256']
            if q['uri'] in assets:assert assets[q['uri']]==q
            assets[q['uri']]=q
        for q in r['records']:
            records.append(dict(group=g,**q))
        dynamic+=r['dynamicCandidates']
        # Independently referenced mouth and corridor packs are NOT selected
        # together with the closed current receiving chunk.
        alt=[a['replacement']['newPack']]+[x['pack'] for x in a['segments']]
        altfiles=[]
        for name in alt:
            p=PUB/'models/world-v4/underground/native-fusion'/name
            man=p/(name+'.chunk.json');v=read(man)
            for asset in v['assets']:
                for lod in asset['visual']['lods']:assert pub(lod['uri']).is_file()
                assert pub(asset['collision']['uri']).is_file()
            altfiles.append(dict(pack=name,manifest=ref(man),support=ref(p/'placement-support.json'),recipe=ref(S/'native-fusion'/name/'recipe.json')))
        assert a['replacement']['chunkId'] in ids
        groups.append(dict(group=g,assembly=ref(d/'assembly.json'),index=ref(d/'review-index.json'),audit=ref(d/'audit.json'),chunks=len(ids),edges=len(r['edges']),recast=sum(e['kind'].startswith('r5-recast') for e in r['edges']),candidateBounds=m['bounds'],legacyAdapter=ref(ad),conditionalAlternativePacks=altfiles,registryCandidate=a['registryCandidate'],oldClosedWall=ref(ad.parent/'old-wall-closed-review.glb'),cutWallInspection=ref(ad.parent/'old-wall-cut-review.glb'),mountPolicy='DENY: alternative mouth replaces one selected closed chunk only after G2; preserve original story, gate, shaft, star stones and domain rights'))
    cross=[];tested=0
    for a,b in itertools.combinations(global_bounds,2):
        if a[0]==b[0]:continue
        tested+=1
        vertical=min(a[3][1],b[3][1])-max(a[3][0],b[3][0])
        if vertical<=.001:continue
        area=a[2].intersection(b[2]).area
        if area>.01:cross.append(dict(a=a[1],b=b[1],area=area,heightOverlap=vertical))
    assert not cross,cross
    # Explicit source binding and immutable proof receipts; locked inspection
    # has no navigation edge. Donor support is already placed and unbound.
    donor=S/'r4/donor-adapter/index.json';d=read(donor);assert len(d['homes'])==2
    donorSupport=[ref(donor.parent/(h['id']+'.json')) for h in d['homes']]
    ramps=[]
    for p in sorted((S/'r4/ramps').glob('*/assembly.json')):
        r=read(p);assert r['audit']['failed']==0
        for c in r['chunks']:assert sha(pub(c['uri']))==c['sha256']
        ramps.append(dict(assembly=ref(p),chunks=len(r['chunks']),audit=r['audit'],supportMode=r['supportMode'],support=[ref(p.parent/c['support']) for c in r['chunks']]))
    for p in sorted((S/'r5/previews').glob('*/comparison.json')):
        r=read(p);assert sha(p.parent/'comparison.png')==r['comparisonSha256']
        assert r['before']['cameraEyeLocal']==r['after']['cameraEyeLocal'] and r['before']['cameraTargetLocal']==r['after']['cameraTargetLocal']
        for stage,part in [('r4','before'),('r5','after')]:assert sha(p.parent/(stage+'.png'))==r[part]['sha256']
        preview.append(ref(p))
    bakes=[]
    for p in sorted((S/'native-lighting').glob('r5-*/*-bake.json')):
        r=read(p);dest=PUB/'models/world-v4/underground/native-lighting'/p.parent.name
        tex=dest/r['texture'];assert sha(tex)==r['sha256']
        uv=[x for x in dest.glob('*.glb') if sha(x)==r['uv2Sha256']];assert len(uv)==1,(p,uv)
        bakes.append(dict(receipt=ref(p),texture=ref(tex),uv2=ref(uv[0]),sourceAssetId=r['sourceAssetId'],scope='only matched UV2 asset, no unbaked HLOD binding'))
    rail=S/'scale-r2/mine-r3-reviewed/rail-graph.json';r=read(rail);assert r['connectedTiles']==583 and r['duplicateTiles']==0 and r['unmatchedPorts']==0
    out=dict(schema='uw.c.r4r5.offline-review-v1',candidateOnly=True,authority='unbound',mountAllowed=False,groups=groups,uniqueSelectedChunks=len(seen),records=records,resources=sorted(assets.values(),key=lambda x:x['uri']),dynamicCandidates=dynamic,legacySurvey=ref(S/'r4/legacy-survey.json'),legacySideSurvey=ref(S/'r4/legacy-side-survey.json'),railGraph=ref(rail),donorAdapter=ref(donor),donorSupport=donorSupport,analyticRampAlternatives=ramps,previews=preview,bakes=bakes,optimization=[ref(S/'r5/optimization'/f) for f in ('catalog.json','inherited.json','meshopt-catalog.json')],crossRegionBroadPhase=dict(testedChunkPairs=tested,positiveAreaAndHeightConflicts=cross,scope='rigid transformed selected chunk planar polygons and height intervals; NOT internal room overlap or live host proof'),gates=['retain old world and all four zodiac stones and gate rights','candidate side-wall cuts not installed; verify original cut source identity and collision changes','no new reward, return lift, ferry, pump, core, star stone, domain or server state','old checkpoint world coordinates remain fixed; review wire-origin migration','preserve dynamic locked door and original transport ownership; do not expose crystal or guarded core via side wing','old crystal-to-mine2 descent unchanged; no duplicate shafts','R6/R7 G2 plus real two-player walk, PC/mobile performance required'])
    dump(S/'r5/delivery-index.json',out)
    print('FINAL_SELECTION',len(seen),'chunks',len(assets),'unique resources',len(dynamic),'dynamic candidates',tested,'cross-region pairs',len(cross),'conflicts',len(preview),'preview pairs',len(bakes),'matched bakes')
if __name__=='__main__':main()
