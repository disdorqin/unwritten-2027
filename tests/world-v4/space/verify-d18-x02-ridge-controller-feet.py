"""Recheck actual accepted AB foot sequence on the new X02 source meshes."""
from pathlib import Path
import hashlib,json,math
import numpy as np
f=Path(__file__).with_name('verify-d18-x02-ridge-walkway.py')
exec(compile(f.read_text(encoding='utf8').split('# Expected deck height')[0],str(f),'exec'))
fp=B/'d18-x02-ridge-controller-feet.json';rp=B/'d18-x02-ridge-controller-receipt.json';paths=read(fp);receipt=read(rp)['controller']
assert receipt['zeroResidual'] and receipt['positiveRouteMisses']==0 and receipt['steepBelowDeck']>0
total=heads=sweeps=0;maxErr=maxStep=0.;failures=[]
for name,values in paths.items():
    p=np.array(values);N=len(p);assert N==next(r['frames'] for r in receipt['legs'] if r['name']==name)+1
    total+=N;maxStep=max(maxStep,float(abs(np.diff(p[:,2])).max()))
    q=np.concatenate([p+[e,n,.08] for e,n in offs[:5]])
    z=np.full(len(q),np.inf)
    for id,m,s in meshes:
        if s:z=np.minimum(z,ray(m,q,np.tile([0.,0.,-1.],(len(q),1)),.6))
    error=abs((q[:,2]-z).reshape(5,-1).max(0)-p[:,2]);assert np.isfinite(error).all()
    maxErr=max(maxErr,float(error.max()))
    if error.max()>.035:failures.append({'leg':name,'kind':'support','count':int((error>.035).sum()),'max':float(error.max()),'first':p[np.flatnonzero(error>.035)[0]].tolist()})
    q=np.concatenate([p+[e,n,.045] for e,n in offs]);heads+=len(q)
    for id,m,s in meshes:
        z=ray(m,q,np.tile([0.,0.,1.],(len(q),1)),1.755)
        if np.isfinite(z).any():failures.append({'leg':name,'kind':'head','mesh':id,'count':int(np.isfinite(z).sum()),'first':q[np.flatnonzero(np.isfinite(z))[0]].tolist()})
    O=[];V=[];L=[]
    for a,b in zip(p,p[1:]):
        delta=b-a;l=np.linalg.norm(delta);assert 0<l<.46
        for e,n in offs:
            for h0 in [.25,.95,1.65]:O.append(a+[e,n,h0]);V.append(delta/l);L.append(l)
    O,V,L=np.array(O),np.array(V),np.array(L);sweeps+=len(O)
    for id,m,s in meshes:
        z=ray(m,O,V,L)
        if np.isfinite(z).any():failures.append({'leg':name,'kind':'sweep','mesh':id,'count':int(np.isfinite(z).sum()),'first':O[np.flatnonzero(np.isfinite(z))[0]].tolist()})
result={'site':site,'feetSha256':sha(fp),'controllerReceiptSha256':sha(rp),'status':'PASS' if not failures else 'HOLD','poses':total,'fiveProbeChecks':total*5,'headChecks':heads,'sweepChecks':sweeps,'maxSupportResidualM':maxErr,'maxVerticalStepM':maxStep,'failures':failures,'candidateOnly':True,'mountAllowed':False,'scope':'actual accepted walkway foot samples and full selected original and added source meshes; native and indoor separately verified, no production host'}
print('D18_X02_FEET '+json.dumps(result,separators=(',',':')),flush=True)
assert not failures,failures
