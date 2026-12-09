"""Actual service/expedition room selection sidecar, no loader or permissions.
Every selected instance has exactly one room/port/shared group. S is
separate, mandatory; V exterior and interiors have distinct dependencies."""
from sky_space_r2_common import *
R=BASE/'review-d-r3';OUT=BASE/'review-d-r5'
S=load(R/'selection.json');integrity=load(R/'integrity.json')
A={};I={}
for pkg in ['space/weiyang-service-r2','space/weiyang-expedition-r3']:
    for r in S['packages'][pkg]:
        p=ROOT/r['path'];assert sha(p)==r['sha256'];c=load(p)
        for a in c['assets']:A[a['assetId']]=a
        for i in c['instances']:
            assert i['instanceId'] not in I;I[i['instanceId']]=i
assigned=set();groups={}
def group(id,items,portal=None,prewarm=(),role='interior'):
    ids=set(items);assert ids and not ids&assigned,(id,ids&assigned)
    assert ids<=I.keys(),(id,ids-I.keys());assigned.update(ids)
    assets={I[k]['assetId'] for k in ids}
    while True:
        extra={k for a in assets for k in A[a]['dependencies']}-assets
        if not extra:break
        assets|=extra
    near={A[a]['visual']['lods'][0]['uri'] for a in assets};far={A[a]['visual']['lods'][-1]['uri'] for a in assets};S={A[a]['collision']['uri'] for a in assets}
    groups[id]={'id':id,'role':role,'instances':sorted(ids),'V':sorted(assets),'S':sorted(S),'P':list(prewarm),'N':'unbound','portalLocalENH':portal,'nearUniqueGlbBytes':sum(integrity['visualFiles'][u]['bytes'] for u in near),'farUniqueGlbBytes':sum(integrity['visualFiles'][u]['bytes'] for u in far),'SBytes':sum(integrity['supportFiles'][u]['bytes'] for u in S),'frame':'service local ENH, same original rigid frame; apply exactly once'}
service=load(BASE/'space/weiyang-service-r2/index.json')
for r in service['rooms']:
    k=r['id'];group(k,r['instances'],r['entryENH'],[f'deck-{r["deckH"]:+}'])
for h in service['decks']:
    k=f'deck-{h:+}';rooms=[r['id'] for r in service['rooms'] if r['deckH']==h]
    names=[f'spine-{h}',f'landing-{h}']+[f'r5-close-sign-{r}' for r in rooms]
    if h in [-6,0]:names += [f'west-leaf-{h}-{s}' for s in [-1,1]]
    group(k,names,None,rooms+[f'stair-{h}' if h<6 else 'stair-0'],'always-required corridor shell within active deck')
for h in [-6,0]:group(f'stair-{h}',[f'stairs-{h}'],[24,0,h],[f'deck-{h:+}',f'deck-{h+6:+}'],'independent vertical support')
group('sealed-canonical-approach',['r4-west-vestibule--6','r4-lower-approach','r4-canonical-cap'],[-24,0,-6],['deck--6'],'fixed closed legacy boundary')
group('sealed-tremor-approach',[k for k in I if k.startswith('r4-tremor-') or k in ['r4-west-vestibule-0','r4-middle-first','r4-middle-elbow']],[-24,0,0],['deck-+0'],'fixed closed source boundary')
for k,h in [('communications-briefing',0),('panoramic-navigation',6),('expedition-outfit-airlock',-6)]:
    ids=[k,f'core-catwalk-{h}']
    if h==6:ids+=['observation-glass']
    if h==-6:ids+=['outfit-airlock-left','outfit-airlock-right']
    group(k,ids,[27,0,h],[f'deck-{h:+}']+(['port-common'] if h==-6 else []))
fleet=load(BASE/'space/fleet-r3/index.json')
for ship in fleet['ships']:
    k=ship['id'];prefix='port-'+k
    inside=[prefix+'-cabin-'+str(n) for n in range(18)]
    # Physical hatch/apron and leaf remain in the exterior dependency
    # group; interior shell, furniture, glazing use the room group.
    shell=[prefix+'-exterior',prefix+'-r4-engine-bank','port-dock-'+k]+inside[-3:]
    group('exterior-'+k,shell,None,['port-common','cabin-'+k],'visible exterior/dock and independent hatch support')
    group('cabin-'+k,inside[:-3],None,['exterior-'+k],'on actual cabin approach prewarm; not globally drawn in far exterior view')
remaining=set(I)-assigned
assert remaining and all(k in ['port-connector','dock-outer-airlock-left','dock-outer-airlock-right','port-dock-spine'] for k in remaining),remaining
group('port-common',remaining,[78,0,-6],['expedition-outfit-airlock']+['exterior-'+s['id'] for s in fleet['ships']],'always-required port corridor and pressure gates')
assert assigned==I.keys()
for g in groups.values():assert all(k in groups for k in g['P']),(g['id'],g['P'])
p=OUT/'room-residency.json';dump(p,{'status':'offline selected-instance partition; host integration pending; no room authority or cache implementation','selectionSha256':sha(R/'selection.json'),'frameSource':'space/weiyang-expedition-r3/r4-joint-frames.json','groups':list(groups.values()),'groupCount':len(groups),'partitionedInstances':len(assigned),'rule':'S is independent and must remain ready while V changes; P only candidates from actual adjacent routes. Never drop support or unlock a sealed cap. Gate permission stays original server. Same asset IDs deduplicate within current+predicted sets. No simultaneous whole-port interior preload assumed.'})
print('PASS actual room partition',len(groups),len(assigned),'instances;',[(g['id'],g['nearUniqueGlbBytes']) for g in groups.values() if g['id'].startswith(('cabin-','exterior-'))],flush=True)
