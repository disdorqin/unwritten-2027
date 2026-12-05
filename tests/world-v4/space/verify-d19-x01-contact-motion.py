"""Continuous X01 hover/contact motion with actual gear components.
Combine the previously proved nominal telescoping sweep with the
0.10m vertical approach/lift. No dynamic pressure/load or host latch."""
from pathlib import Path
p=Path(__file__).with_name('survey-d19-gear-motion.py')
exec(compile(p.read_text(encoding='utf8').split('out=[]\nfor role in roles:')[0],str(p),'exec'))
role='expedition';site='candidate-x01';d=next(d for d in sites if d['candidateDomain']==site)
g=next(x for x in read(B/'d19-gear-motion-survey.json')['rows'] if x['role']==role)
r=next(x for x in read(B/'d19-kit-candidate-x01.json')['rows'] if x['role']==role)
c=next(x for x in read(B/'d19-stowed-hull-corridors-receipt.json')['rows'] if x['role']==role and x['site']==site)
root=np.array(r['gearPlacementENH']);pad=np.array(d['candidateLandingENH']);assert g['certified'] and r['rampCertified']
hover=.10;corridor=read(B/'d19-approach-candidate-x01.json');scene=[]
for id,pp in R['placements'].items():
    if pp['package']!=d['package']:continue
    a=R['assetDefinitions'][pp['assetId']];u=a['visual']['lods'][0]['uri'];v,f=load(u,corridor['resourceHashes'][u]);v=transform(v,pp['compiledTransform'])
    if np.any(v.max(0)[:2]<[60,59]) or np.any(v.min(0)[:2]>[68,68]):continue
    t=v[f];scene.append((id,t,t.min(1),t.max(1)))
counts=contacts=0;checks=0
for l in g['legs']:
    for j,b in enumerate(l['swept']):
        lo=np.array(b['min'])+root;hi=np.array(b['max'])+root+[0,0,hover]
        assert lo[2]>=pad[2]-1e-8
        for id,t,mn,mx in scene:
            sel=np.all(mx>=lo-1e-6,1)&np.all(mn<=hi+1e-6,1);q=t[sel];checks+=len(q)
            hit=box_hit(q,lo,hi)
            if hit.any():
                assert j==0 and id.endswith(':landing-pad') and abs(lo[2]-pad[2])<1e-6,(id,l['foot'],j)
                assert not box_hit(q,lo+[0,0,.002],hi).any()
                contacts+=int(hit.sum())
        counts+=1
assert counts==16 and contacts>0 and c['lowColumnClearanceM']>=.25
# Negative actual mesh: below nominal contact by 1cm necessarily intersects
# the pad, and must not be treated as legal contact.
neg=0
for l in g['legs']:
    b=l['deployed'][0];lo=np.array(b['min'])+root-[0,0,.01];hi=np.array(b['max'])+root-[0,0,.01]
    assert lo[2]<pad[2]-.009
    for id,t,_,_ in scene:
        if id.endswith(':landing-pad'):neg+=int(box_hit(t,lo,hi).sum())
assert neg>0
print('D19_X01_CONTACT '+json.dumps({'site':site,'role':role,'hoverM':hover,'exactNominalRootENH':root.tolist(),'nominalPadENH':pad.tolist(),'continuousGearComponentEnvelopes':counts,'actualTriangleChecks':checks,'allowedNominalPadContacts':contacts,'belowNominalContactNegativeTriangles':neg,'stowedHullClearanceM':c['lowColumnClearanceM'],'sourceDigest':corridor['sourceDigest'],'meshHash':corridor['meshHash'],'gearSha256':g['sha256'],'candidateOnly':True,'mountAllowed':False,'scope':'fixed exact local pose, actual stowed/extended gear + 0.10m lift and contact. No support force, live authority or load dynamics'}))
