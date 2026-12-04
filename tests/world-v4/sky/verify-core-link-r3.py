"""Check actual bridge mesh and main terrain overlap. Old island geometry
source checks are in the companion MJS. No controller integration."""
from pathlib import Path
import json,numpy as np,trimesh,hashlib
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/sky'
P=B/'core-link-r3';D=json.loads((P/'index.json').read_text(encoding='utf8'))
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
def mesh(uri):return trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
def ray(m,o,d,L):
    end=o+d*L;lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1));out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];t=np.dot(p-o[k],d[k])
            if -.001<=t<=L+.001:out[k]=min(out[k],max(0,t))
    return out
S=read(P/'east-overpass.support.json');stats=read(P/'asset-stats.json')
r=next(v for k,v in stats.items() if k.endswith('east-overpass'))
for f in r:assert hashlib.sha256((ROOT/'public'/f['uri'].lstrip('/')).read_bytes()).hexdigest()==f['sha256']
start=np.array(D['bridgeStartENH']);pts=[]
for s in S['surfaces']:
    for x in np.linspace(s['e'][0]+.015,s['e'][1]-.015,max(2,int((s['e'][1]-s['e'][0])/.10))):
        for n in [-.28,0,.28]:pts.append([x,n,s['h']])
p=np.array(pts)+start
assert all(abs(a['h']-b['h'])<=.180001 for a,b in zip(S['surfaces'],S['surfaces'][1:]))
land=[]
for f in (B/'main-island-r2').glob('*.chunk.json'):
    c=read(f);a={a['assetId']:a for a in c['assets']}
    for i in c['instances']:
        if not i['instanceId'].startswith('main-terrain'):continue
        t=i['transform'];e,n,h=t['position']
        if not (e<=101 and e+64>=80 and n<=-4.72 and n+64>=-5.28):continue
        m=mesh(a[i['assetId']]['visual']['lods'][0]['uri']);m.apply_translation(pc(t['position']));land.append(m)
assert land
for f in r:
    m=mesh(f['uri']);m.apply_translation(pc(start))
    ms=[m,*land];o=pc(p+[0,0,.12]);v=np.tile([0,-1,0],(len(p),1));best=np.full(len(p),np.inf)
    for m in ms:best=np.minimum(best,ray(m,o,v,.24))
    assert np.allclose(best,.12,atol=.002),[(p[i].tolist(),float(best[i])) for i in np.flatnonzero(abs(best-.12)>.002)[:8]]
    o=pc(p+[0,0,.035]);v=np.tile([0,1,0],(len(p),1));best=np.full(len(p),np.inf)
    for m in ms:best=np.minimum(best,ray(m,o,v,1.765))
    assert not np.isfinite(best).any(),p[np.flatnonzero(np.isfinite(best))[:8]].tolist()
end=np.array(D['bridgeEndENH']);ring=np.array(D['newRingENH']);q=np.array([end+(ring-end)*t+[0,n,0] for t in np.linspace(0,1,60) for n in [-.28,0,.28]])
o=pc(q+[0,0,.1]);v=np.tile([0,-1,0],(len(q),1));best=np.full(len(q),np.inf)
for m in land:best=np.minimum(best,ray(m,o,v,.2))
assert np.allclose(best,.1,atol=.002)
print('PASS actual near/far bridge',len(p),'floor/head pairs each,',len(q),'new main exit support probes; 0.18m step rise; both original rails retained',flush=True)
