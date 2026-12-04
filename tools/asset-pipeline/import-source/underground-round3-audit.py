"""Real mesh tests for locked shaft, vault and two-stair city wall loop."""
from pathlib import Path
import importlib.util,math,collections
import numpy as np
import trimesh
spec=importlib.util.spec_from_file_location('r3',Path(__file__).with_name('underground-round3.py'))
R=importlib.util.module_from_spec(spec);spec.loader.exec_module(R)
F,B,C=R.F,R.B,R.F.C
def full_mesh(name):
    m=C.read(F.OUT/name/(name+'.chunk.json'));r=C.read(F.SRC/name/'recipe.json')
    meshes=[];assets={a['assetId']:a for a in m['assets']}
    for inst in m['instances']:
        a=assets[inst['assetId']]
        if '.shell.' in a['assetId']:meshes.append(trimesh.load(B.ROOT/'public'/a['visual']['lods'][0]['uri'].lstrip('/'),force='scene',process=False).to_mesh())
    for rec in r['native']:
        p=F.transformed_mesh(assets[rec['assetId']],rec)
        if p is not None:meshes.append(p)
    return trimesh.util.concatenate(meshes)
def rays(mesh,orig,dirs):
    o=np.array(orig);d=np.array(dirs);dist=np.full(len(o),np.inf)
    pts,ids,_=mesh.ray.intersects_location(o,d,multiple_hits=True)
    for p,i in zip(pts,ids):
        t=np.dot(p-o[i],d[i])
        if t>=0:dist[i]=min(dist[i],t)
    return dist
def main():
    station=full_mesh('return-cage-station')
    pts=[[x,0.1,-n] for x in np.linspace(6.5,11.5,11) for n in np.linspace(9.5,14.5,11)]
    d=rays(station,pts,[[0,-1,0]]*len(pts));assert np.all(d>.5),'shaft accidentally has floor'
    origin=[[x,h,-8.4] for x in np.linspace(7.6,10.4,15) for h in (.35,.9,1.65)]
    d=rays(station,origin,[[0,0,-1]]*len(origin));assert np.all(d<.7),'landing gate not physically closed'
    C.dump(F.SRC/'return-cage-station/special-audit.json',dict(voidRays=len(pts),closedGateRays=len(origin),failed=0,noCageSupport=True))
    vault=full_mesh('guard-vault-ring')
    origin=[[x,h,-35] for x in np.linspace(.8,35.2,87) for h in (.35,.95,1.65,4.8)]
    d=rays(vault,origin,[[0,0,-1]]*len(origin));assert np.all(d<1.31),'vault barrier leak'
    C.dump(F.SRC/'guard-vault-ring/special-audit.json',dict(closedBarrierRays=len(origin),failed=0,lockedCore=True))
    m=R.city_wall();comb=F.clone_collision(m);p=[[15,.75,0],[15,9,0],[4.1,9,0],[4.1,10.35,0]]+m.extra['stairs'][0]['treads']+[[4.1,17.6,3],[25.9,17.6,3]]+m.extra['stairs'][1]['treads'][::-1]+[[25.9,10.35,0],[25.9,9,0],[15,9,0],[15,.75,0]]
    comb.routes=[dict(id='complete-two-stair-wall-return',points=p)]
    count=B.validate(comb)
    mesh=full_mesh('warrior-wall-loop')
    o=[];dirs=[];tags=[]
    for st in m.extra['stairs']:
        for e,n,h in st['treads']:
            for dx in (-.27,0,.27):
                v=F.pc([e+dx,n,h]);o.extend([v+[0,.08,0],v+[0,.03,0]]);dirs.extend([[0,-1,0],[0,1,0]]);tags.extend(['support','headroom'])
    d=rays(mesh,o,dirs)
    bad=[(i,t,float(v)) for i,(v,t) in enumerate(zip(d,tags)) if (abs(v-.08)>.025 if t=='support' else v<1.77)]
    assert not bad,bad
    C.dump(F.SRC/'warrior-wall-loop/special-audit.json',dict(completeReturnSamples=count,stairRays=len(d),failed=0,route=comb.routes[0]))
    print('special geometry gate, void, complete stair return',121,45,348,count,len(d),flush=True)
if __name__=='__main__':main()
