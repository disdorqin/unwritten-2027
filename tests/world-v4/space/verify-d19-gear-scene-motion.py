"""Continuous moving component envelope vs six real selected pad scenes.
Source gear survey already checks entire local sweep against closed ship.
Contact plane is allowed only at the stationary nominal deployed pad,
not an airborne or tolerance-expanded contact claim."""
from pathlib import Path
p=Path(__file__).with_name('survey-d19-gear-motion.py')
exec(compile(p.read_text(encoding='utf8').split('out=[]\nfor role in roles:')[0],str(p),'exec'))
survey=read(B/'d19-gear-motion-survey.json')
rows=[]
for d in sites:
    did=d['candidateDomain'];corridor=read(B/f'd19-approach-{did}.json');pad=np.array(d['candidateLandingENH'])
    proofs=read(B/f'd19-kit-{did}.json')['rows']
    if did=='candidate-x02':proofs=[r for r in proofs if r['rampCertified']]+read(B/'d19-kit-x02-rotated-receipt.json')['rows']
    scene=[]
    for id,p in R['placements'].items():
        if p['package']!=d['package']:continue
        a=R['assetDefinitions'][p['assetId']];uri=a['visual']['lods'][0]['uri']
        v,f=load(uri,corridor['resourceHashes'][uri]);v=transform(v,p['compiledTransform'])
        if np.any(v.max(0)[:2]<pad[:2]-[4,6]) or np.any(v.min(0)[:2]>pad[:2]+[4,6]):continue
        t=v[f];scene.append((id,t,t.min(1),t.max(1)))
    for r in proofs:
        role=r['role'];g=next(x for x in survey['rows'] if x['role']==role)
        assert g['certified'] and r['rampCertified']
        sign=np.array([-1,-1,1]) if r.get('yawRadians') else np.ones(3)
        root=np.array(r['gearPlacementENH']);checked=contacts=0;nearTri=0
        for leg in g['legs']:
            for j,b in enumerate(leg['swept']):
                a=np.array(b['min'])*sign+root;c=np.array(b['max'])*sign+root
                lo=np.minimum(a,c);hi=np.maximum(a,c)
                assert lo[2]>=pad[2]-.00001
                for id,t,mn,mx in scene:
                    mask=np.all(mx>=lo-.00001,1)&np.all(mn<=hi+.00001,1);q=t[mask]
                    nearTri+=len(q)
                    hits=box_hit(q,lo,hi)
                    if np.any(hits):
                        # A permitted contact is the exact pad top plane,
                        # the foot sole only. Nothing may penetrate above it.
                        assert j==0 and id.endswith(':landing-pad') and abs(lo[2]-pad[2])<.00001,(did,role,j,id)
                        assert not np.any(box_hit(q,lo+[0,0,.002],hi)),(did,role,id,'penetration')
                        contacts+=int(hits.sum())
                checked+=1
        assert checked==16 and contacts>0
        rows.append({'site':did,'role':role,'rotationENH':r.get('rotationENH',[0,0,0,1]),'fullSweepComponents':checked,'nominalPadContactTriangles':contacts,'nearActualTriangles':nearTri,'otherIntersections':0,'contactIsNominalPoseOnly':True,'gearSha256':g['sha256'],'sourceDigest':corridor['sourceDigest'],'meshHash':corridor['meshHash'],'candidateOnly':True,'mountAllowed':False})
assert len(rows)==24
print('D19_GEAR_SCENE '+json.dumps({'rows':rows,'totalSweptComponents':sum(r['fullSweepComponents'] for r in rows),'totalNearActualTriangles':sum(r['nearActualTriangles'] for r in rows),'candidateOnly':True,'mountAllowed':False,'scope':'actual gear continuous telescoping at exact stationary certified raised stance; source ship attachment and actual terrain/obstacle test; no animation driver, contact load or live ownership'}))
