"""Independent fixed-site infrastructure candidate. Never alters C17 terrain.
Derive real deck, piers and continuous edge guards from the frozen X02 grid.
The resulting geometry still requires independent GLB and controller checks."""
from pathlib import Path
import json,hashlib,math,itertools
import numpy as np,trimesh
p=Path(__file__).with_name('verify-d12-selected-landings.py')
exec(compile(p.read_text(encoding='utf8').split("for d in act['candidateLandings']:")[0],str(p),'exec'))
site='candidate-x02';d=next(x for x in act['candidateLandings'] if x['candidateDomain']==site)
src=ROOT/'assets-source/world-v4'/d['package'];idx=read(src/'index.json');gf=src/idx['heightGrid']['file'];assert sha(gf)==idx['heightGrid']['sha256'];g=np.load(gf).astype(float)
ring=next(r['route'] for r in read(B/'d18-ring-route-receipt.json')['rows'] if r['site']==site)
n=ring['startENH'][1];e=385.;w=.9;origin=np.array([382.,256.,31.])
def h(e,n):
    x,y=math.floor(e/2),math.floor(n/2);u=e/2-x;v=n/2-y
    a,b,c,d=g[x,y],g[x+1,y],g[x+1,y+1],g[x,y+1]
    return float(a+u*(b-a)+v*(c-b) if v<=u else a+v*(d-a)+u*(c-d))
def local(v):return (np.array(v)-origin).tolist()
parts=[];surfaces=[];blockers=[]
def solid(name,top,depth=.18,role='deck'):
    top=np.asarray(top,float);base=top.copy();base[:,2]-=depth
    v=np.concatenate([base,top]);parts.append({'name':name,'role':role,'vertices':list(map(local,v))})
    if role=='deck':
        assert abs(np.cross(top[1]-top[0],top[2]-top[0])[2])>0
        surfaces.append({'id':name,'vertices':list(map(local,top)),'triangles':[[0,1,2],[0,2,3]]})
    if role in ['guard','pier']:blockers.append({'min':local(v.min(0)),'max':local(v.max(0))})
def rect(a,b,c,d,z):
    return [[a,c,z(a,c)],[b,c,z(b,c)],[b,d,z(b,d)],[a,d,z(a,d)]]
y0=n+w;start=322.;crest=43.8
rise=lambda x,y:31.04+(start-y)*(crest-31.04)/(start-y0)
solid('north-incline',rect(e-w,e+w,y0,start,rise));solid('turn',rect(e-w,e+w,n-w,y0,lambda x,y:crest))
breaks=[(e+w,crest),(406.,crest),(432.,39.),(500.,19.3),(506.,18.48)]
def level(x):
    for (a,h0),(b,h1) in zip(breaks,breaks[1:]):
        if a-1e-8<=x<=b+1e-8:return h0+(x-a)*(h1-h0)/(b-a)
    raise ValueError(x)
for i,((a,h0),(b,h1)) in enumerate(zip(breaks,breaks[1:])):solid('east-deck-'+str(i),rect(a,b,n-w,n+w,lambda x,y:level(x)))
# Every pier contacts the original frozen chart, no terrain alteration.
# A pier intentionally overlaps the underside of its own deck.
def pier(name,x,y,top):
    half=.22;ground=min(h(x+dx,y+dy) for dx in [-half,half] for dy in [-half,half])-.12
    if top-ground>.24:solid(name,rect(x-half,x+half,y-half,y+half,lambda a,b:top-.10),top-.10-ground,'pier')
for i,y in enumerate(np.linspace(320.,y0+1.,12)):pier('north-pier-'+str(i),e,y,rise(e,y))
pier('turn-pier',e,n,crest)
for i,x in enumerate(np.linspace(e+w+1,504.,21)):pier('east-pier-'+str(i),x,n,level(x))
# Continuous slim rails, with source-matched conservative side blockers.
# Leave the near-ground approach and exit open; no guard crosses the turn.
def guard(name,a,b,c,d,z):
    solid(name,rect(a,b,c,d,lambda x,y:z(x,y)+1.10),1.05,'guard')
for side,x in [('west',e-w),('east',e+w-.09)]:
    end=n-w if side=='west' else y0
    for i,(a,b) in enumerate(zip(np.linspace(end,319.5,17)[:-1],np.linspace(end,319.5,17)[1:])):
        guard('north-guard-'+side+'-'+str(i),x,x+.09,a,b,lambda x,y:rise(x,max(y,y0)))
guard('turn-south',e-w,e+w,n-w,n-w+.09,lambda x,y:crest)
for side,y in [('south',n-w),('north',n+w-.09)]:
    cuts=sorted(set([e+w,406.,432.,498.]+list(np.linspace(e+w,498.,29))))
    for i,(a,b) in enumerate(zip(cuts,cuts[1:])):
        guard('east-guard-'+side+'-'+str(i),a,b,y,y+.09,lambda x,y:level(x))
# Verify geometric slopes and source terrain below every sampled deck point.
maxSlope=0.;minGap=math.inf;worst=None;checks=0
for s in surfaces:
    v=np.asarray(s['vertices'])+origin
    for tri in s['triangles']:
        a,b,c=v[tri];normal=np.cross(b-a,c-a);maxSlope=max(maxSlope,math.degrees(math.acos(abs(normal[2])/np.linalg.norm(normal))))
    # Sample all width as well as longitudinal direction. Seam permits
    # intended small foundation embed, never a terrain surface above deck.
    X,Y=np.meshgrid(np.linspace(v[:,0].min(),v[:,0].max(),max(2,math.ceil((v[:,0].max()-v[:,0].min())/.1)+1)),np.linspace(v[:,1].min(),v[:,1].max(),max(2,math.ceil((v[:,1].max()-v[:,1].min())/.1)+1)),indexing='ij')
    x,y=X.ravel(),Y.ravel();i,j=np.floor(x/2).astype(int),np.floor(y/2).astype(int);u=x/2-i;t=y/2-j
    a,b,c,d0=g[i,j],g[i+1,j],g[i+1,j+1],g[i,j+1];ground=a+np.where(t<=u,u*(b-a)+t*(c-b),t*(d0-a)+u*(c-d0))
    normal=np.cross(v[1]-v[0],v[2]-v[0]);z=v[0,2]-(normal[0]*(x-v[0,0])+normal[1]*(y-v[0,1]))/normal[2]
    gap=z-ground;k=int(np.argmin(gap));checks+=len(x)
    if gap[k]<minGap:minGap=float(gap[k]);worst=[float(q[k]) for q in [x,y,z,ground]]
assert maxSlope<18 and minGap>=.02,(minGap,worst,maxSlope)
# No interference with the original road centreline. Source static
# broadphase is conservative; geometry verification follows.
obstacles=[]
for id,p in R['placements'].items():
    if p['package']!=d['package'] or p['sourceInstanceId'].startswith('terrain-'):continue
    a=R['assetDefinitions'][p['assetId']]
    corners=place(np.array(list(itertools.product(*zip(a['visual']['bounds']['min'],a['visual']['bounds']['max'])))),p['compiledTransform'])
    obstacles.append((id,corners.min(0),corners.max(0)))
lo=np.array([a for _,a,b in obstacles]);hi=np.array([b for _,a,b in obstacles])
for part in parts:
    v=np.asarray(part['vertices'])+origin
    assert v[:,0].min()>=384.1-1e-8
    overlap=np.all(v.max(0)>=lo,axis=1)&np.all(v.min(0)<=hi,axis=1)
    assert not overlap.any(),(part['name'],[obstacles[i][0] for i in np.flatnonzero(overlap)])
route=[[382,338.95],[382,324],[385,324],[385,322],[385,n],[506,n],ring['startENH'][:2]]
result={'schema':'uw.d18.x02.ridge-walkway.design.v1','site':site,'originENH':origin.tolist(),'sourceDigest':ring['sourceDigest'],'meshHash':ring['meshHash'],'gridSha256':sha(gf),'ringStartENH':ring['startENH'],'waypointsEN':route,'parts':parts,'surfaces':surfaces,'blockers':blockers,'designSlopeDeg':maxSlope,'minDeckToGridM':minGap,'deckGridChecks':checks,'candidateOnly':True,'mountAllowed':False,'scope':'new fixed infrastructure candidate only, original POIs/chart/native selection untouched; no structural engineering guarantee'}
if '--meta' in sys.argv:
    print('D18_X02_DESIGN '+json.dumps({k:v for k,v in result.items() if k not in ['parts','surfaces','blockers']},separators=(',',':')))
elif '--parts' in sys.argv:
    a=int(sys.argv[sys.argv.index('--parts')+1]);b=int(sys.argv[sys.argv.index('--parts')+2])
    print('D18_X02_PARTS '+json.dumps(parts[a:b],separators=(',',':')))
elif '--surfaces' in sys.argv:
    print('D18_X02_SUPPORT '+json.dumps({'surfaces':surfaces,'blockers':blockers,'partCount':len(parts)},separators=(',',':')))
else:
    print('D18_X02_DESIGN '+json.dumps({k:v for k,v in result.items() if k not in ['parts','surfaces','blockers']},separators=(',',':')))
