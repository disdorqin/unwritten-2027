"""Identify exact source triangle and normal at every previously rejected foot.
Read-only diagnostic: no new mesh, no relaxation or production grant."""
from pathlib import Path
p=Path(__file__).with_name('verify-d19-x01-cockpit-ground.py')
exec(compile(p.read_text(encoding='utf8').split('total=heads=sweeps=0;maxStep=maxError=0.')[0],str(p),'exec'))
for id in ['port-expedition-cabin-10','port-expedition-cabin-11','port-expedition-cabin-14']:
    pp=R['placements'][id];a=R['assetDefinitions'][pp['assetId']];m=next(m for mid,m in meshes if mid==id)
    print('SOURCE',id,json.dumps({'asset':pp['assetId'],'transform':pp['compiledTransform'],'collision':a['collision'],'meshBounds':m.bounds.tolist(),'faces':len(m.faces)}))
paths=read(B/'d19-x01-full-walk-revised-feet.json')
receipt=read(B/'d19-x01-full-walk-hold-receipt.json')
for f in receipt['actualGeometry']['failures']:
    key=f['leg']
    if f['kind']=='five-probe support':
        for i in f['samples']:
            foot=np.array(paths[key][i]);hits=[]
            for x,y in [(0,0),(-.27,0),(.27,0),(0,-.27),(0,.27)]:
                o=foot+[x,y,.08]
                for id,m in meshes:
                    if np.any(o[:2]<m.bounds[0,:2]) or np.any(o[:2]>m.bounds[1,:2]):continue
                    xyz,_,tid=m.ray.intersects_location([o],[[0,0,-1]],multiple_hits=True)
                    for pt,t in zip(xyz,tid):
                        if foot[2]+.035<pt[2]<=o[2]+1e-8:hits.append((id,int(t),pt.tolist(),m.face_normals[t].tolist(),m.triangles[t].tolist()))
            print('FOOT_DETAIL',key,i,json.dumps(hits))
    elif f['kind']=='head':
        o=np.array(f['first']);m=next(m for id,m in meshes if id==f['mesh'])
        xyz,_,tid=m.ray.intersects_location([o],[[0,0,1]],multiple_hits=True)
        print('HEAD_TRI',key,json.dumps([(int(t),pt.tolist(),m.face_normals[t].tolist(),m.triangles[t].tolist()) for pt,t in zip(xyz,tid) if o[2]-.001<=pt[2]<=o[2]+1.755]))
