"""Read-only clearance check for a fixed high transfer deck; no output mutation."""
from pathlib import Path
import numpy as np
p=Path(__file__).with_name('verify-hangar-lift-r3.py')
exec(compile(p.read_text(encoding='utf8').split("low=np.array(D['car']['lowENH'])")[0],str(p),'exec'))
off=np.array([[e,n,0] for e,n in [(0,0),(-.28,0),(.28,0),(0,-.28),(0,.28),(-.198,-.198),(.198,-.198),(-.198,.198),(.198,.198)]])
def clear(q):
    p=(q[:,None,:]+off).reshape(-1,3)
    o=pc(p+[0,0,.035]);d=np.tile([0,1,0],(len(o),1));z=rays(source,o,d,1.765)
    ok=(~np.isfinite(z)).reshape(len(q),-1).all(1)
    for k,_ in solid((p[:,None,:]+np.array([[0,0,h] for h in [.04,.25,.55,1.,1.45,1.8]])).reshape(-1,3)):ok[k//(len(off)*6)]=False
    return ok
# In this geometry H=.75 clears the measured low railing, but ceiling
# below H=1.0 disallows a conventional tall overpass.
C=[]
for x in [82.125,82.25,82.5,82.625,82.75]:
  for n in [5.25,5.5,5.75,6.0,6.25,6.5,7.0]:
    for direction in [-1,1]:
      end=n+direction*1.8
      if not 2.95<=end<=6.6:continue
      pts=np.array([[x,n+direction*1.8*t,.75*t] for t in np.linspace(0,1,41)])
      if not clear(pts).all():continue
      # A diagonal may not be traversable; test orthogonal legs.
      route=np.array([[x,end,.75],[80.5,end,.75],[80.5,2.5,.75]])
      q=np.concatenate([np.linspace(a,b,max(2,int(np.linalg.norm(a-b)/.055))) for a,b in zip(route,route[1:])])
      if clear(q).all():
          C.append([pts[0].tolist(),*route.tolist()])
          print('CLEAR_CANDIDATE',C[-1],flush=True)
print('clear alternatives',len(C),flush=True)
