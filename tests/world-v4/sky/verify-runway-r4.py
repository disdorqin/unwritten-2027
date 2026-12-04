"""Read actual starport mesh for strip/support and a static swept box.
This is not an aircraft dynamics, gliding or authority test."""
from pathlib import Path
# Reuse the same mesh/bounds/ray code from civic verifier, without running its routes.
src=Path(__file__).with_name('verify-civic-r3.py')
exec(compile(src.read_text(encoding='utf8').split("for r in D['routes']:")[0],str(src),'exec'))
rect=D['r4Runway']['clearRectEN'];e0,n0,e1,n1=rect
q=np.array([[e,n,750.] for e in np.linspace(e0+.15,e1-.15,13) for n in np.linspace(n0,n1,83)])
lo=q.min(0)-[.2,.2,.3];hi=q.max(0)+[.2,.2,4]
selected=[i for i in I.values() if not(np.any(bounds(i)[0]>hi) or np.any(bounds(i)[1]<lo))]
for level in [0,1]:
    ms=[(i['instanceId'],mesh(i,level)) for i in selected]
    o=pc(q+[0,0,.20]);v=np.tile([0,-1,0],(len(q),1));z=np.full(len(o),np.inf)
    for id,m in ms:z=np.minimum(z,rays(m,o,v,.4))
    assert np.all(np.isfinite(z)) and np.max(abs(z-.20))<=.035
    o=pc(q+[0,0,.045]);v=np.tile([0,1,0],(len(q),1))
    for id,m in ms:assert not np.any(np.isfinite(rays(m,o,v,3.95))),id
    o=pc(np.array([[e,n0,h+750] for e in np.linspace(e0+.15,e1-.15,13) for h in [.25,1.5,3.5]]))
    v=np.tile([0,0,-1],(len(o),1))
    for id,m in ms:assert not np.any(np.isfinite(rays(m,o,v,n1-n0))),id
    print('PASS runway LOD',level,len(q),'floor and 4m headroom sample pairs;',len(o),'82m longitudinal sweeps;',len(ms),'meshes')
