"""Read real moving hull and original berth geometry. Fixed attitude
vertical extraction exact triangle vs authored dock solid boxes.
No station remapping or flight capture. Preserve original dock."""
from pathlib import Path
p=Path(__file__).with_name('survey-d19-gear-motion.py')
exec(compile(p.read_text(encoding='utf8').split('out=[]\nfor role in roles:')[0],str(p),'exec'))
import itertools
role='expedition';offset,components,feet=ships[role]
origin=np.array(R['placements']['port-expedition-exterior']['compiledTransform']['position'])
g=next(x for x in read(B/'d19-gear-motion-survey.json')['rows'] if x['role']==role)
r=next(x for x in read(B/'d19-ramp-motion-survey.json')['rows'] if x['role']==role and x['site']=='candidate-x01')
landing=next(x for x in read(B/'d19-kit-candidate-x01.json')['rows'] if x['role']==role)
t=r['contractedTransform'];localRamp=rv*np.array(t['scale'])+np.array(t['position'])-np.array(landing['gearPlacementENH'])
pivot=np.array(r['pivotENH'])-np.array(landing['gearPlacementENH'])
# Exact source boxes from the pad generator (not whole-deck AABB).
boxes=[([0,-19,-.22],[30,2,.44]),([0,-14.1,-.22],[3.16,7.8,.44])]
for s in [-1,1]:
    boxes.extend([([s*14.15,1,-.22],[1.7,38,.44]),([s*1.56,-14.1,.55],[.12,7.8,1.1]),([s*13.35,1,.55],[.12,38,1.1]),([s*14.8,0,.6],[.25,40,1.2]),([s*14.1,-5,.035],[.18,9,.07])])
    for n in [-10,-5,0,5,10]:boxes.append(([s*14.5,n,.85],[.24,.24,.35]))
boxes=[(np.array(p)-np.array(s)/2,np.array(p)+np.array(s)/2) for p,s in boxes]
a=R['assetDefinitions'][R['placements']['port-dock-expedition']['assetId']]
u=a['visual']['lods'][0]['uri'];v,f=load(u,R['resourceIndex'][u]['sha256']);tri=v[f]
# All 264 actual source triangles covered by exactly the expected box surfaces.
assert len(tri)==12*len(boxes)
assigned=np.zeros(len(tri),bool);faceGroups=[]
for lo,hi in boxes:
    hit=np.all(tri.min(1)>=lo-1e-5,1)&np.all(tri.max(1)<=hi+1e-5,1)
    hit &= np.all((abs(tri-lo)<1e-5)|(abs(tri-hi)<1e-5),axis=(1,2))
    hit &= np.any((np.max(abs(tri-lo),axis=1)<1e-5)|(np.max(abs(tri-hi),axis=1)<1e-5),axis=1)
    assert hit.sum()==12,(lo,hi,int(hit.sum()));assert not np.any(assigned&hit);assigned|=hit;faceGroups.append(np.flatnonzero(hit).tolist())
assert assigned.all()
gear=[]
for l in g['legs']:
    for j,b in enumerate(l['stowed']):
        lo,hi=np.array(b['min']),np.array(b['max'])
        m=trimesh.creation.box(extents=hi-lo);m.apply_translation((lo+hi)/2);gear.append(('gear-'+str(l['foot'])+'-'+str(j),m.vertices,m.faces))
def ramp_at(deg):
    t=math.radians(deg);c,s=math.cos(t),math.sin(t);R0=np.array([[1,0,0],[0,c,-s],[0,s,c]])
    return (localRamp-pivot)@R0.T+pivot
def test_pose(deg,activeBoxes=boxes):
    moving=components+gear+[('ramp',ramp_at(deg),rf)]
    hits=[]
    # Entire upward sweep equivalent to the stationary solid swept downwards.
    for i,(lo,hi) in enumerate(activeBoxes):
        sweepLo=lo-[0,0,50]
        for id,v,f in moving:
            if np.any(v.max(0)<sweepLo-1e-6) or np.any(v.min(0)>hi+1e-6):continue
            h=box_hit(v[f],sweepLo,hi)
            if h.any():
                tt=v[f][h];hits.append({'part':id,'box':i,'triangles':int(h.sum()),'triangleBounds':[tt.min((0,1)).tolist(),tt.max((0,1)).tolist()],'boxBounds':[lo.tolist(),hi.tolist()]})
    v=np.concatenate([v for _,v,_ in moving])
    return {'angleDegrees':deg,'hits':hits,'radiusM':float(np.linalg.norm(v,axis=1).max()),'minLocalENH':v.min(0).tolist(),'maxLocalENH':v.max(0).tolist()}
rows=[test_pose(x) for x in [0,-15,-30,-45,-60,-75,-90]]
# Minimal fixed correction to three original components. 0.1mm seam
# gap (not a new supporting polygon); 20mm guard separation.
apron=next(v for id,v,f in components if id.endswith('cabin-15'))
end=float(apron[:,1].min());revised=[(lo.copy(),hi.copy()) for lo,hi in boxes]
for i in [1,3,13]:revised[i][1][1]=end-(.0001 if i==1 else .02)
variant=test_pose(-30,revised);assert not variant['hits'],variant
neg=test_pose(0,revised);assert any(x['part']=='ramp' for x in neg['hits'])
edits=[]
for i in [1,3,13]:
    lo,hi=boxes[i];a,b=revised[i];scale=(b-a)/(hi-lo);translation=a-lo*scale
    edits.append({'component':i,'sourceFaceIndices':faceGroups[i],'sourceBounds':bdata(lo,hi),'revisedBounds':bdata(a,b),'transformLocalENH':{'position':translation.tolist(),'rotation':[0,0,0,1],'scale':scale.tolist()}})
# Test entire selected moving envelope (including compressed kit) against
# other D station/fleet/Tremor placements, conservatively using their
# real decoded source triangle AABBs if the declared bounds overlap.
moving=components+gear+[('ramp',ramp_at(-30),rf)]
vertices=np.concatenate([v for _,v,_ in moving]);mn=vertices.min(0)+origin;mx=vertices.max(0)+origin+[0,0,50]
own={id for id,_,_ in components}|{'port-dock-expedition'}
staticCount=0;near=[];otherHits=[];knownChanges=changes
for id,p in R['placements'].items():
    if not p['package'].startswith('space/') or id in own:continue
    a=R['assetDefinitions'][p['assetId']];t=p['compiledTransform'];b=a['visual']['bounds']
    # Original closed selection; candidate changes near the seam are
    # outside this local port rectangle. Check actual transforms.
    corners=transform(np.array(list(itertools.product(*zip(b['min'],b['max'])))),t)
    staticCount+=1
    if np.any(corners.max(0)<mn) or np.any(corners.min(0)>mx):continue
    u0=a['visual']['lods'][0]['uri'];vv,ff=load(u0,R['resourceIndex'][u0]['sha256']);vv=transform(vv,t);tr=vv[ff]
    hit=box_hit(tr,mn,mx);near.append({'id':id,'triangles':len(tr),'intersectingHullBox':int(hit.sum())})
    if hit.any():otherHits.append(id)
assert not otherHits,otherHits
# Fold only in the certified free-air column, never at the dock.
# Convex hull of triangle endpoints plus an arc-sagitta enclosure for
# each one-degree interval; test all real adjacent source triangles.
p0=Path(__file__).with_name('survey-d19-ramp-motion.py')
from scipy.spatial import ConvexHull
src=p0.read_text(encoding='utf8');start=src.index('F=.06');exec(compile(src[start:src.index('\nfor d in sites:',start)],str(p0),'exec'))
arcRadius=float(np.linalg.norm((localRamp-pivot)[:,1:],axis=1).max())
sagitta=arcRadius*(1-math.cos(math.radians(.5)))+1e-7
obstacles=[]
for id,v,f in components+gear:
    tt=v[f];mn0=tt.min(1);mx0=tt.max(1);lo=np.minimum(localRamp.min(0),ramp_at(-30).min(0))-.1;hi=np.maximum(localRamp.max(0),ramp_at(-30).max(0))+.1
    sel=np.all(mx0>=lo,1)&np.all(mn0<=hi,1)
    if sel.any():obstacles.append((id,tt[sel],mn0[sel],mx0[sel]))
checks=contacts=0;bad=[]
for i in range(30):
    a,b=ramp_at(-i),ramp_at(-i-1)
    for j,f in enumerate(rf):
        poly=np.concatenate([a[f],b[f]])
        lo=poly.min(0)-sagitta;hi=poly.max(0)+sagitta
        for id,tt,mn0,mx0 in obstacles:
            sel=np.all(mx0>=lo,1)&np.all(mn0<=hi,1);t0=tt[sel]
            if not len(t0):continue
            checks+=len(t0)
            expanded=np.concatenate([poly+np.array([e,n,h])*sagitta for e in [-1,1] for n in [-1,1] for h in [-1,1]])
            hit=overlaps(expanded,t0)
            if hit.any():
                # Upper apron fixed seat, only the two outside top
                # post groups or the upper edge, never the cabin.
                # Restrict motion to the real seat neighborhood.
                hitT=t0[hit]
                nearSeat=(hi[1]<=pivot[1]+.05 and lo[1]>=pivot[1]-.05 and lo[2]>=pivot[2]-.01 and hi[2]<=pivot[2]+.1)
                edgeSeat=(hi[1]<=pivot[1]+.001 and np.min(hitT[:,:,1])>=pivot[1]-.001)
                if id.endswith('cabin-15') and (nearSeat or edgeSeat):contacts+=int(hit.sum())
                else:bad.append({'degree':i,'rampFace':j,'obstacle':id,'count':int(hit.sum()),'lo':lo.tolist(),'hi':hi.tolist()})
variant.update({'foldSweep':{'degrees':30,'intervals':30,'trianglePairChecks':checks,'intentionalApronSeatContacts':contacts,'unexpectedContacts':bad[:20],'unexpectedCount':len(bad),'arcSagittaM':sagitta,'certified':not bad,'requiresFreeAir':True}})
variant.update({'sourceComponentTransforms':edits,'actualApronMinN':end,'stationaryDeckSeamGapM':.0001,'stationaryGuardGapM':.02,'otherStaticPlacementsBroadphase':staticCount,'nearActualSourceChecks':near,'otherStaticIntersection':otherHits,'unfoldedRampRejected':True,'sourceDeckUnmodified':True})
print('D19_BERTH_SURVEY '+json.dumps({'role':role,'stationOriginENH':origin.tolist(),'deckSha256':R['resourceIndex'][u]['sha256'],'actualDockTriangles':len(tri),'exactDockBoxes':len(boxes),'verticalSweepM':50,'rows':rows,'variant':variant,'candidateOnly':True,'mountAllowed':False,'scope':'exact original dock boxes versus continuous moving source triangle vertical translation; other station geometry and attitude/pressure/motion not certified'}))
