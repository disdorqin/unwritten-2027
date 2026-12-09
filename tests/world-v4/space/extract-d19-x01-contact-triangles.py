"""Extract exact source-local contact triangles for X01 corridor trim.
Output only, no asset mutation; original V/S and selection are unchanged.
A millimetre-scale bevel on an existing low threshold is step contact,
not a new steep terrain/ramp surface."""
from pathlib import Path
p=Path(__file__).with_name('verify-d19-x01-cockpit-ground.py')
exec(compile(p.read_text(encoding='utf8').split('total=heads=sweeps=0;maxStep=maxError=0.')[0],str(p),'exec'))
result={'schema':'uw.d19.x01-exact-contact-supplement.v1','candidateOnly':True,'mountAllowed':False,'rows':[]}
for id in ['port-expedition-cabin-10','port-expedition-cabin-11','port-expedition-cabin-14']:
    pp=R['placements'][id];a=R['assetDefinitions'][pp['assetId']]
    source=packet=read(B/'d10-stable-station-expedition.json')
    uri=a['visual']['lods'][0]['uri'];h=packet['near']['resourceHashes']['public'+uri]
    v,f=load(uri,h);m=trimesh.Trimesh(vertices=v,faces=f,process=False)
    t=m.triangles;normal=m.face_normals;low=t.min(1);high=t.max(1)
    # Only the existing low floor within the player corridor. Limit the
    # footprint around the original route including all angular probes.
    local=transform(v,pp['compiledTransform'])-stationOrigin+root
    world=local[f];lo=world.min(1);hi=world.max(1)
    corridor=(hi[:,0]>=63.4)&(lo[:,0]<=65.3)&(lo[:,2]>=root[2]+.035)&(hi[:,2]<=root[2]+.16)
    regular=np.abs(normal[:,2])>=np.cos(np.pi/6)
    bevel=(np.abs(normal[:,2])>=.8)&((high[:,1]-low[:,1])<=.003)&((high[:,2]-low[:,2])<=.002)
    witness=[1936,1937,1950,1951] if id.endswith(('10','11')) else [29054,29055]
    idx=np.array([i for i in witness if corridor[i] and (regular[i] or bevel[i])],dtype=int)
    special=idx[~regular[idx]]
    assert len(idx)>0
    result['rows'].append({'placementId':id,'assetId':pp['assetId'],'sourceUri':uri,'sourceSha256':h,'sourceSidecar':a['collision']['uri'],'sourceSidecarSha256':sha(ROOT/a['collision']['uri']),'faceIds':idx.tolist(),'microBevelFaceIds':special.tolist(),'trianglesLocalENH':t[idx].tolist()})
print('D19_CONTACT_SUPPLEMENT '+json.dumps(result,separators=(',',':')))
