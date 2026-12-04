"""Read-only source survey around selected lift. Uses exact original brush
and visual mesh query helpers from verifier. No output asset mutation."""
from pathlib import Path
import numpy as np
p=Path(__file__).with_name('verify-hangar-lift-r3.py')
exec(compile(p.read_text(encoding='utf8').split("low=np.array(D['car']['lowENH'])")[0],str(p),'exec'))
# For each fixed height candidate, print conservative source clearance
# including all nine offsets, with independently surveyed old support.
for h in [.75,1.0,1.2,1.4,1.6]:
    X=np.arange(79,84.01,.125);Y=np.arange(1.5,6.01,.125)
    q=np.array([[x,y,h] for y in Y for x in X])
    offsets=np.array([[e,n,0] for e in [-.28,0,.28] for n in [-.28,0,.28] if np.hypot(e,n)<=.4])
    t=(q[:,None,:]+offsets).reshape(-1,3)
    o=pc(t+[0,0,.035]);v=np.tile([0,1,0],(len(o),1));z=rays(source,o,v,1.765)
    ok=(~np.isfinite(z)).reshape(len(q),-1).all(1)
    blocked=solid((t[:,None,:]+np.array([[0,0,k] for k in [.04,.25,.55,1.,1.45,1.8]])).reshape(-1,3))
    for k,_ in blocked:ok[k//(len(offsets)*6)]=False
    o=pc(t+[0,0,.22]);v=np.tile([0,-1,0],(len(o),1));z=rays(source,o,v,.44)
    ground=(np.isfinite(z)&(abs(z-.22)<.035)).reshape(len(q),-1).all(1)
    print('H=',h,'E grid start=79 step=.125',flush=True)
    for j,y in enumerate(Y):
        print('%5.3f'%y,''.join('S' if a and b else '.' if a else '#' for a,b in zip(ok.reshape(len(Y),len(X))[j],ground.reshape(len(Y),len(X))[j])),flush=True)
