"""Actual X04 mesh witness, original snow-wing path, default closed leaf
negative control, two LODs and physical return road. Offline only."""
from pathlib import Path
import numpy as np,trimesh,json,math,hashlib
p=Path(__file__).with_name('verify-planet-r2.py')
exec(compile(p.read_text(encoding='utf8').split('def verify(p):')[0],str(p),'exec'))
P=BASE/'x04-garden-pillar-sanctuary';D=read(P/'index.json');G=D['r4GlideCandidate'];F=read(P/'r5-glide-integrator.json')
q=np.array(F['path']);A={};I={}
for f in D['chunks']:
    c=read(P/f);A.update({a['assetId']:a for a in c['assets']});I.update({i['instanceId']:i for i in c['instances']})
assert F['touchdown']['touchdown']=='soft' and q[-1,2]==28.
# Read actual mesh at each LOD, use explicit test gate poses only.
def m(i,level,opened=False):
    t=dict(i);a=A[i['assetId']]
    if opened and i['instanceId'] in G['testOpenGatePoses']:t['transform']=G['testOpenGatePoses'][i['instanceId']]
    return transform(t,mesh(a['visual']['lods'][min(level,len(a['visual']['lods'])-1)]['uri']))
closed=np.full(3,np.inf)
o=pc([[e,281.4,48.75] for e in [274,275,276]]);v=np.tile(pc([0,-1,0]),(3,1));L=np.full(3,2.)
for k in G['defaultGatePoses']:
    closed=np.minimum(closed,ray(m(I[k],0),o,v,L))
assert np.isfinite(closed).all()
# Sample actual leaf motion against the fixed island body;
# hinge contact is excluded, nothing is removed from the mesh.
island=m(I['r5-glide-island'],0)
gateMotion=0
for name,sign in [('r5-glide-left',1),('r5-glide-right',-1)]:
    inst=I[name];a=A[inst['assetId']]
    leaf=mesh(a['visual']['lods'][0]['uri'])
    p0=np.array(inst['transform']['position'])
    v0=enh(np.vstack([leaf.vertices,leaf.triangles_center]))
    v0=v0[(v0[:,0]>.12)&(v0[:,2]>.02)&(v0[:,2]<1.095)]
    def at(ang):
        e,n,h=v0.T;return np.column_stack([e*np.cos(ang)-n*np.sin(ang),e*np.sin(ang)+n*np.cos(ang),h])+p0
    start=0 if sign==1 else math.pi
    angles=np.linspace(start,math.pi/2,91)
    for a0,b0 in zip(angles,angles[1:]):
        q0=at(a0);q1=at(b0);dd=q1-q0;L0=np.linalg.norm(dd,axis=1)
        z0=ray(island,pc(q0),pc(dd/np.maximum(L0[:,None],1e-9)),L0)
        bad=np.flatnonzero(np.isfinite(z0)&(z0>.001))
        assert not len(bad),(name,'gate sweep',q0[bad[:4]].tolist())
        gateMotion+=len(q0)
results=[]
for level in [0,1]:
    lo=pc(q).min(0)-[2.0,.3,3];hi=pc(q).max(0)+[2.0,2.1,3]
    near=[]
    for i in I.values():
        a=A[i['assetId']];j=dict(i)
        if i['instanceId'] in G['testOpenGatePoses']:j['transform']=G['testOpenGatePoses'][i['instanceId']]
        l,h=bounds(j,a)
        if np.any(l>hi) or np.any(h<lo):continue
        near.append((i['instanceId'],m(i,level,True)))
    # Continuous longitudinal sweep of sampled wing/torso clearance.
    O=[];V=[];L=[]
    for a,b in zip(q,q[1:]):
        d=b-a;dl=np.linalg.norm(d)
        for e,h in [(-1.2,1.05),(-.6,1.05),(0,1.05),(.6,1.05),(1.2,1.05),(-.28,.12),(.28,.12),(0,.12),(-.28,1.7),(.28,1.7)]:
            O.append(pc(a+[e,0,h]));V.append(pc(d/dl));L.append(dl)
    O,V,L=np.array(O),np.array(V),np.array(L)
    for id,s in near:
        hit=ray(s,O,V,L);ii=np.flatnonzero(np.isfinite(hit))
        assert not len(ii),(level,id,'flight sweep',enh(O[ii[:3]]).tolist())
    # Check actual floor from flight foot. The last step touches terrain,
    # and exact origin is a launch edge (deck support may exist there).
    o=pc(q+[0,0,.04]);v=np.tile([0,-1,0],(len(o),1));limit=np.full(len(o),40.)
    z=np.full(len(o),np.inf)
    for id,s in near:z=np.minimum(z,ray(s,o,v,limit))
    assert np.isfinite(z[0]) and abs(z[0]-.04)<.012
    assert np.isfinite(z[-1]) and abs(z[-1]-.04)<(.012 if level==0 else .025),(level,z[-1])
    assert np.all(z[1:-1]>.039),(level,np.argmin(z[1:-1]),float(z[1:-1].min()))
    # Actual touchdown-to-original-road return, including full body width.
    r=np.array([q[-1],[265,float(q[-1,1]),28],[265,170,28],[166,170,28]])
    pts=[]
    for a,b in zip(r,r[1:]):
        n=max(1,math.ceil(np.linalg.norm(b-a)/.4));side=np.array([-(b-a)[1],(b-a)[0],0])/np.linalg.norm(b-a)
        for t in np.linspace(0,1,n+1):
            for x in [-.28,0,.28]:pts.append(a+(b-a)*t+side*x)
    pts=np.array(pts);lo=pc(pts).min(0)-[.5,.3,.5];hi=pc(pts).max(0)+[.5,2,.5]
    floor=np.full(len(pts),np.inf);o=pc(pts+[0,0,.12]);v=np.tile([0,-1,0],(len(o),1))
    head=np.full(len(pts),np.inf)
    for i in I.values():
        a=A[i['assetId']];l,h=bounds(i,a)
        if np.any(l>hi) or np.any(h<lo):continue
        s=m(i,level,True)
        if a['collision']['supportRequired']:floor=np.minimum(floor,ray(s,o,v,np.full(len(o),.24)))
        head=np.minimum(head,ray(s,pc(pts+[0,0,.035]),-v,np.full(len(o),1.665)))
    assert np.allclose(floor,.12,atol=.025) and not np.isfinite(head).any(),(level,'return road',pts[np.flatnonzero(abs(floor-.12)>.025)[:5]].tolist(),pts[np.flatnonzero(np.isfinite(head))[:5]].tolist())
    results.append({'lod':level,'actualMeshes':len(near),'flightSweepRays':len(O),'verticalSurfaceSamples':len(q),'returnSupportHeadSamples':len(pts),'touchdownFloorDifferenceMetres':float(abs(z[-1]-.04))})
    print('PASS',results[-1],flush=True)
(P/'r5-glide-mesh-receipt.json').write_text(json.dumps({'results':results,'closedGateNegativeControl':True,'gateMotionVertexFaceCentreSamples':gateMotion,'gateMotionScope':'91 poses per leaf against actual fixed island body, non-hinge sample points; not simultaneous interlock or full swept-volume proof','spanMetres':2.4,'sampledBodyHeight':1.7,'route':'actual original snow-wing integrator; near/far static mesh clearance and touchdown return; test gate open only','authority':'unbound, closed default; not real flight/controller or full swept volume'},indent=2)+'\n',encoding='utf8')
