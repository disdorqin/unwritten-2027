"""Read-only obstruction isolation, never a selected geometry change."""
from pathlib import Path
p=Path(__file__).with_name('verify-house-interiors-r4.py')
exec(compile(p.read_text(encoding='utf8').split('result=[]')[0],str(p),'exec'))
C=ROOT/'.evidence/v4-sources/r5-stair-alignment'
for home in [h for h in D['dwellings'] if h['id'] in ['house-25','house-220']]:
    id=home['id'];sup=read(C/id/'support.json')
    body=trimesh.load(C/id/'static.glb',force='scene',process=False,skip_materials=True).to_mesh()
    pieces={}
    for c in home['components'][1:]:
        angle=None
        if c.get('stateBinding'):angle=read(S/id/(c['instanceId'].split(id+'-')[1]+'.json'))['openYaw']
        pieces[c['instanceId']]=placed(c,angle)
    portal=next(x for x in sup['portals'] if x['kind']=='Entrance')
    t=np.array(portal['b'][:2])-portal['a'][:2];t/=np.linalg.norm(t);inward=np.array([-t[1],t[0]])
    if np.dot(inward,np.mean(np.array(sup['floors'][0]['outline'])[:,:2],0))<0:inward=-inward
    entry=np.array([*(inward*.75),0]);step=np.mean(sup['stairs'][0]['treads'][0]['polygon'],0)
    def run(keys):
        m=trimesh.util.concatenate([body,*[pieces[k] for k in keys]])
        ray_cache.clear();g=floorgraph(m,sup['floors'][0])
        en=near(g,entry,.60);bot=near(g,step,1.8)
        E={int(g['labels'][i]) for i,_ in en};B={int(g['labels'][i]) for i,_ in bot}
        print(id,len(keys),'entry',E,'stair',B,'connected',bool(E&B),flush=True)
        return bool(E&B)
    allkeys=list(pieces)
    if run(allkeys):continue
    for kind in ['prop','door','window']:
        keys=[k for k in allkeys if kind not in k]
        if run(keys):
            print('diagnostic removal category',id,kind,flush=True)
            # Find exact per-piece blocker. This does not authorize omission.
            for k in allkeys:
                if kind in k and '-f1-' not in k:
                    if run([v for v in allkeys if v!=k]):print('single blocking piece',k,flush=True)
            break
    else:run([])
