"""Actual open front-door geometry at all placed street/port dwellings.
Retains real leaf in its donor open pose, not a removed doorway mesh."""
from pathlib import Path
import math,json,numpy as np,trimesh,itertools
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/sky'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
def yaw(q):return 2*math.atan2(q[1],q[3])
def qyaw(a):return [0,math.sin(a/2),0,math.cos(a/2)]
A={};I={};cache={}
for name in ['main-island-r2','residential-island-main-link-v2','civic-r3']:
    for f in (B/name).glob('*.chunk.json'):
        c=read(f);A.update({a['assetId']:a for a in c['assets']});I.update({i['instanceId']:i for i in c['instances']})
def mat(t):
    q=t['rotation'];m=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])
    m[:3,:3]@=np.diag(t['scale']);m[:3,3]=pc(t['position']);return m
def bounds(i):
    a=A[i['assetId']]['visual']['bounds'];q=np.array(list(itertools.product(*zip(a['min'],a['max']))))
    v=enh(trimesh.transform_points(pc(q),mat(i['transform'])));return v.min(0),v.max(0)
def mesh(i,pose=None):
    uri=A[i['assetId']]['visual']['lods'][0]['uri']
    if uri not in cache:cache[uri]=trimesh.load(ROOT/'public'/uri.lstrip('/'),force='scene',process=False,skip_materials=True).to_mesh()
    m=cache[uri].copy();m.apply_transform(mat(pose or i['transform']));return m
def ray(m,o,d,L):
    L=np.broadcast_to(L,(len(o),));end=o+d*L[:,None];lo,hi=m.bounds
    ii=np.flatnonzero(np.all(np.maximum(o,end)>=lo-.002,1)&np.all(np.minimum(o,end)<=hi+.002,1));out=np.full(len(o),np.inf)
    if len(ii):
        xyz,j,_=m.ray.intersects_location(o[ii],d[ii],multiple_hits=True)
        for p,k in zip(xyz,j):
            k=ii[k];t=np.dot(p-o[k],d[k])
            if -.001<=t<=L[k]+.001:out[k]=min(out[k],max(0,t))
    return out
main=read(B/'main-island-r2/index.json');annex=read(B/'residential-island-main-link-v2/index.json')
homes=[]
for h in main['newHouses']:
    route=next(r['pointsENH'] for r in main['routes'] if r['id']==h['id']+'-approach')
    homes.append((h['id'],h['master'],h['id']+'-',np.array(route),np.array(h['inwardEN'])))
for h in annex['houses']:
    e,n,z=h['entranceENH'];sign=np.sign(n-64)
    homes.append(('annex-'+h['id'],h['id'],'annex-',np.array([[e,64,z],[e,n,z]]),np.array([0,sign])))
success=[];failed=[]
for name,master,prefix,route,inward in homes:
    sup=read(B/'three-source-v1'/master/'support.json');doors=sup['dynamicDoors'];portal=next(p for p in sup['portals'] if p['kind']=='Entrance')
    frontdoors=[d for d in doors if d['level']==portal['level'] and d['opening']==portal['opening']]
    poses={}
    for door in frontdoors:
        leaf=I[prefix+door['instanceId']]
        q=read(B/'three-source-v1'/master/(door['instanceId'].split(master+'-')[1]+'.json'))
        poses[leaf['instanceId']]={**leaf['transform'],'rotation':qyaw(yaw(leaf['transform']['rotation'])+q['openYaw']-q['closedYaw'])}
    end=route[-1]+[*(inward*.75),0];route=np.vstack([route,end])
    points=[];sides=[]
    for k,(a,b) in enumerate(zip(route,route[1:])):
        v=b-a;L=np.linalg.norm(v[:2]);N=max(1,math.ceil(L/.12));side=np.array([-v[1],v[0],0])/max(L,1e-8)
        for j in range(N+1):
            if k and j==0:continue
            points.append(a+v*j/N);sides.append(side)
    pts=np.array(points);side=np.array(sides);p=np.concatenate([pts+side*s for s in [-.27,0,.27]])
    lo=p.min(0)-[.4,.4,.4];hi=p.max(0)+[.4,.4,2.0];ms=[]
    for i in I.values():
        a,b=bounds(i)
        if i['instanceId'] not in poses and (np.any(a>hi) or np.any(b<lo)):continue
        ms.append((i['instanceId'],mesh(i,poses.get(i['instanceId']))))
    o=pc(p+[0,0,.24]);v=np.tile([0,-1,0],(len(o),1));z=np.full(len(o),np.inf)
    for id,m in ms:z=np.minimum(z,ray(m,o,v,.48))
    bad=np.flatnonzero(~np.isfinite(z))
    if len(bad):failed.append((name,'floor',p[bad[0]].tolist()));continue
    foot=p.copy();foot[:,2]=o[:,1]-z
    o=pc(foot+[0,0,.035]);v=np.tile([0,1,0],(len(o),1));bad=None
    for id,m in ms:
        r=ray(m,o,v,1.665);ii=np.flatnonzero(np.isfinite(r))
        if len(ii):bad=(name,'head',id,foot[ii[0]].tolist());break
    if bad:failed.append(bad);continue
    # Closed leaf negative control: same actual aperture at mid torso.
    center=route[-2];lateral=np.array([-inward[1],inward[0],0])
    o=pc(np.array([center-[*(inward*.65),-.95]+lateral*t for t in [-.22,.22]]));v=np.tile(pc([*inward,0]),(len(o),1))
    hits=np.full(len(o),np.inf)
    for id in poses:hits=np.minimum(hits,ray(mesh(I[id],I[id]['transform']),o,v,1.3))
    assert np.isfinite(hits).all(),(name,'closed leaves')
    # Validate body movement both directions over each approach, with
    # exact support and actual open leaf.
    h=foot[:,2].reshape(3,-1);pts[:,2]=h[1];O=[];V=[];L=[]
    for j,(a,b) in enumerate(zip(pts,pts[1:])):
        dv=b-a;dl=np.linalg.norm(dv)
        if dl<1e-8:continue
        for x in [-.27,0,.27]:
            for y in [.25,.95,1.65]:
                for start,d in [(a,dv/dl),(b,-dv/dl)]:
                    O.append(pc(start+side[j]*x+[0,0,y]));V.append(pc(d));L.append(dl)
    O,V,L=np.array(O),np.array(V),np.array(L)
    for id,m in ms:
        r=ray(m,O,V,L);ii=np.flatnonzero(np.isfinite(r))
        if len(ii):bad=(name,'sweep',id,enh(O[ii[0]]).tolist());break
    if bad:failed.append(bad);continue
    success.append((name,len(p),len(O)))
    print('PASS',success[-1],flush=True)
print('RESULT',json.dumps({'passed':success,'failed':failed}),flush=True)
assert not failed,'one or more placed entrance poses are not verified'
