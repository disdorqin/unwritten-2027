"""Actual D10 selected stationary station envelope and vertical column.
Keep original sealed geometry and new approved-only variants in a
conservative union; no production authority or concurrent fleet flight."""
from pathlib import Path
p=Path(__file__).with_name('survey-d19-expedition-berth.py')
exec(compile(p.read_text(encoding='utf8').split('rows=[test_pose')[0],str(p),'exec'))
proof=read(B/'d19-expedition-berth-route-receipt.json')
meta=read(ROOT/'assets-source/world-v4/space/d19-expedition-berth/variant.json')
a=read(ROOT/meta['sidecar']);dv,df=load(meta['uri'],meta['sha256'])
berthProof=read(B/'d19-expedition-berth-survey.json')
actual=boxes.copy()
for ed in berthProof['variant']['sourceComponentTransforms']:
    t=dv[df[ed['sourceFaceIndices']]];actual[ed['component']]=(t.min((0,1)),t.max((0,1)))
assert not test_pose(-30,actual)['hits']
stationCenter=np.array([256.,256.,0.]);actualShip=components+gear+[('folded-ramp',ramp_at(-30),rf)]
shipv=np.concatenate([v for _,v,_ in actualShip]);radius=float(np.linalg.norm(shipv,axis=1).max())
# Preserve actual D10 selected source identities. Station fleet positions
# elsewhere in the separate battle pack are not silently co-mounted.
pkgs={'space/weiyang-service-r2','space/weiyang-tremor-r2','space/weiyang-expedition-r3'}
own={id for id,_,_ in components}|{'port-dock-expedition'}
joint=read(B/'d07-canonical-joint-v2.json')
pv=read(ROOT/'assets-source/world-v4/space/d07-pressure-leaves/variant.json')
newAssets={x['assetId']:(x['uri'],x['sha256']) for x in joint['assets']}
newAssets.update({x['assetId']:(x['uri'],x['source']['sha256']) for x in pv['assetRevisions']})
newAssets[hv['newLeafAssetId']]=(hv['sourceLeaf']['uri'],hv['sourceLeaf']['sha256'])
newAssets[hv['mountAsset']['assetId']]=(hv['mountAsset']['uri'],hv['mountAsset']['sha256'])
static=[];hashes={};allCount=0
def record(id,u,h,t):
    global allCount
    vv,ff=load(u,h);hashes[u]=h
    vv=transform(vv,t);static.append((id,vv.min(0),vv.max(0),len(ff)))
    allCount+=1
for id,p in R['placements'].items():
    if p['package'] not in pkgs or id in own:continue
    a=R['assetDefinitions'][p['assetId']];u=a['visual']['lods'][0]['uri'];record(id,u,R['resourceIndex'][u]['sha256'],p['compiledTransform'])
    # Retain both old and revised geometry in an overconservative union,
    # except the selected expedition's own moving parts.
    if id in changes and changes[id]['action']=='replace':
        ch=changes[id];u,h=newAssets[ch['assetId']];record(id+':variant',u,h,ch['transform'])
for id,ch in changes.items():
    if ch['action']=='add' and id not in own:
        u,h=newAssets[ch['assetId']];record(id+':variant',u,h,ch['transform'])
static.append(('revised-expedition-dock',dv.min(0)+origin,dv.max(0)+origin,len(df)))
hashes[meta['uri']]=meta['sha256']
def bound(rows):
    lo=np.min([x[1] for x in rows],axis=0);hi=np.max([x[2] for x in rows],axis=0)
    corners=np.array(list(itertools.product(*zip(lo,hi))))
    return lo,hi,float(np.linalg.norm(corners-stationCenter,axis=1).max())
lo,hi,outer=bound(static)
# Exact fixed-yaw departure column, and a 1m-enlarged hull margin for the
# unconstrained overlap above the station's highest actual solid.
exitH=math.ceil(outer+radius+50)
mn=shipv.min(0)+origin;mx=shipv.max(0)+origin+[0,0,exitH]
hits=[id for id,a,b,_ in static if id!='revised-expedition-dock' and np.all(b>=mn)&np.all(a<=mx)]
assert not hits,hits
assert np.linalg.norm(origin+[0,0,exitH]-stationCenter)>outer+radius+1
print('D19_STATION_ENVELOPE '+json.dumps({'stationCenterENH':stationCenter.tolist(),'berthENH':origin.tolist(),'actualStationBoundsENH':{'min':lo.tolist(),'max':hi.tolist()},'actualStationOuterRadiusM':outer,'movingHullRadiusM':radius,'fixedColumnHeightM':exitH,'otherStaticColumnHits':hits,'selectedSourcePlacementsChecked':allCount,'staticUnionRows':len(static),'sourceHashes':hashes,'oldAndNewStaticUnionConservative':True,'originalLegacyHostEnvelopeStillSeparate':True,'candidateOnly':True,'mountAllowed':False,'scope':'actual D selected fixed station solids and exact revised deck; no old ring, dynamic occupancy, production capture or station placement change'}))
