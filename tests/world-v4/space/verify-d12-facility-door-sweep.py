"""Original six facility door sweeps using exact moving boxes and real
source geometry. Continuous conservative angular envelope (not just pose
samples). A positive overlap remains HOLD, even at hinge hardware.
"""
from pathlib import Path
import hashlib,json,math,sys,itertools
import numpy as np,trimesh
from shapely.geometry import Polygon,LineString,box
from shapely.affinity import rotate,translate
from shapely.ops import unary_union
p=Path(__file__).with_name('verify-d12-selected-landings.py')
exec(compile(p.read_text(encoding='utf8').split("for d in act['candidateLandings']:")[0],str(p),'exec'))
D=ROOT/'assets-source/world-v4/space/d12-facility-aperture-v1'
import argparse
parser=argparse.ArgumentParser();parser.add_argument('sites',nargs='*');parser.add_argument('--shift',type=float,default=0.);parser.add_argument('--hinge-offset',type=float,default=0.);parser.add_argument('--with-hinge',action='store_true');args=parser.parse_args()
assert 0<=args.shift<=.25 and 0<=args.hinge_offset<=.15
H=ROOT/'assets-source/world-v4/space/d12-facility-hinge-v2'
hingeParts=None
if args.with_hinge:
    assert args.shift==.18 and args.hinge_offset==.1
    variant=read(H/'variant.json');assert variant['candidateOnly'] and not variant['mountAllowed']
    assert sha(ROOT/variant['parts'])==variant['partsSha256']
    hingeParts=read(ROOT/variant['parts'])
    for a,key in zip(variant['assets'],['fixed','moving']):
        f=ROOT/('public'+a['uri']);s=ROOT/a['sidecar']
        assert sha(f)==a['sha256'] and sha(s)==a['sidecarSha256']
        m=trimesh.load(f,force='mesh',process=False);parts=hingeParts[key]
        assert len(m.faces)==len(parts)*12
        assert read(s)['colliders']==[{k:p[k] for k in ['min','max']} for p in parts]
        # Each source component is 12 authored triangles. Check actual
        # visual coordinates and closed topology, not just metadata.
        for i,p in enumerate(parts):
            q=trimesh.Trimesh(vertices=enh(m.vertices),faces=m.faces[i*12:(i+1)*12],process=True)
            q.remove_unreferenced_vertices()
            assert len(q.vertices)==8 and q.is_watertight and q.is_winding_consistent
            assert np.max(abs(q.bounds-np.array([p['min'],p['max']])))<2e-7
            assert abs(abs(q.volume)-np.prod(q.bounds[1]-q.bounds[0]))<1e-8
proof=read(D/'source-proof.json');by={r['assetId']:r for r in proof['rows']}
# Independently replay every exact extracted volume against source GLB.
for row in proof['rows']:
    f=ROOT/('public'+row['sourceUri']);assert sha(f)==row['sourceSha256']
    m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh();m.merge_vertices(merge_tex=True,merge_norm=True)
    components=m.split(only_watertight=False);assert len(components)==row['solidComponents']
    bounds=sorted([(tuple(enh(c.vertices).min(0)),tuple(enh(c.vertices).max(0))) for c in components])
    side=read(ROOT/row['candidateSidecar'])
    assert bounds==sorted([(tuple(x['min']),tuple(x['max'])) for x in side['colliders']+row['floorComponents']])
def clip(poly,z,above):
    out=[]
    for a,b in zip(poly,np.roll(poly,-1,axis=0)):
        aa=a[2]>=z if above else a[2]<=z;bb=b[2]>=z if above else b[2]<=z
        if aa:out.append(a)
        if aa!=bb:out.append(a+(b-a)*(z-a[2])/(b[2]-a[2]))
    return np.asarray(out)
def project(T,low,high):
    polys=[]
    for t in T[(T[:,:,2].max(1)>=low)&(T[:,:,2].min(1)<=high)]:
        q=clip(t,low,True)
        if len(q)<2:continue
        q=clip(q,high,False)
        if len(q)<2:continue
        p=Polygon(q[:,:2]) if len(q)>=3 else None
        if p is not None and p.is_valid and p.area>1e-12:polys.append(p)
        else:polys.append(LineString(q[:,:2]).buffer(1e-7))
    return unary_union(polys)
for d in act['candidateLandings']:
    site=d['candidateDomain']
    if args.sites and site not in args.sites:continue
    idx=read(ROOT/'assets-source/world-v4'/d['package']/'index.json')
    key=next(k for k in idx['openLeafPoses'] if k.startswith('facility-'))
    leaf=next(p for p in R['placements'].values() if p['package']==d['package'] and p['sourceInstanceId']==key)
    t=leaf['compiledTransform'];assert t['rotation']==[0,0,0,1] and t['scale']==[1,1,1]
    origin=np.array(t['position']);pivot=(-1.2-args.hinge_offset,0.)
    po=idx['openLeafPoses'][key];assert np.linalg.norm(np.array(po['position'])-origin-[-1.2,-1.2,0])<1e-8
    assert np.allclose(po['rotation'],[0,-math.sqrt(.5),0,math.sqrt(.5)])
    leafBoxes=read(ROOT/by[leaf['assetId']]['candidateSidecar'])['colliders'];sourceHashes={};fixed=[];triangles=[]
    if hingeParts:leafBoxes=leafBoxes+hingeParts['moving']
    # Full circle broadphase includes revised pivot and shift. Do not
    # retain the old bounding extent for the longer revised sweep.
    allXY=[(e,n) for x in leafBoxes for e in [x['min'][0],x['max'][0]] for n in [x['min'][1],x['max'][1]]]
    radiusMax=max(math.dist(p,pivot) for p in allXY)+.01
    sweepMin=np.array([pivot[0]-radiusMax,-args.shift-radiusMax,.069])
    sweepMax=np.array([pivot[0]+radiusMax,-args.shift+radiusMax,2.34])
    # 2.41m rotating radius; include all selected authored geometry touching
    # the full swept horizontal circle and vertical interval.
    for id,p in R['placements'].items():
        if p['package']!=d['package'] or p['sourceInstanceId']==key:continue
        a=R['assetDefinitions'][p['assetId']];t=p['compiledTransform'];uri=a['visual']['lods'][0]['uri']
        corners=place(np.array(list(itertools.product(*zip(a['visual']['bounds']['min'],a['visual']['bounds']['max'])))),t)-origin
        if np.any(corners.max(0)<sweepMin) or np.any(corners.min(0)>sweepMax):continue
        f=ROOT/('public'+uri);assert sha(f)==R['resourceIndex'][uri]['sha256'];sourceHashes[uri]=sha(f)
        row=by.get(p['assetId'])
        if row and t['rotation']==[0,0,0,1] and t['scale']==[1,1,1]:
            s=read(ROOT/row['candidateSidecar'])
            for j,x in enumerate(s['colliders']+row['floorComponents']):
                a,b=np.array(x['min'])+np.array(t['position'])-origin,np.array(x['max'])+np.array(t['position'])-origin
                fixed.append((id+':'+str(j),box(a[0],a[1],b[0],b[1]),a[2],b[2]))
        else:
            m=trimesh.load(f,force='scene',process=False,skip_materials=True).to_mesh()
            T=place(enh(m.vertices),t)[m.faces]-origin
            mask=np.all(T.max(1)>=sweepMin,axis=1)&np.all(T.min(1)<=sweepMax,axis=1)
            if mask.any():triangles.append((id,T[mask]))
    attached=0
    if hingeParts:
        added=[]
        for x in hingeParts['fixed']:
            a,b=np.array(x['min']),np.array(x['max']);poly=box(a[0],a[1],b[0],b[1])
            # A bracket attaches only to its corresponding original hinge
            # hardware (exact boxes 5/6); no other overlap is excused.
            for id,p,l,h in fixed:
                overlap=max(0,min(h,b[2])-max(l,a[2]))*poly.intersection(p).area
                if overlap>1e-10:
                    expected=5 if '-0-' in x['name'] else 6
                    assert x['name'].startswith('mount-') and id.endswith('entry-frame:'+str(expected)),(site,x['name'],id,overlap)
                    attached+=1
            for id,T in triangles:
                overlap=poly.intersection(project(T,a[2],b[2])).area
                assert overlap<1e-10,(site,x['name'],id,overlap)
            added.append(('new:'+x['name'],poly,a[2],b[2]))
        assert attached==4,(site,attached)
        fixed+=added
    rows=[];checks=0;maxArea=0.;maxEnvelope=0.;contacts=0;envelopeContacts=0;minGap=math.inf;worst=None
    for k,x in enumerate(leafBoxes):
        a,b=np.array(x['min']),np.array(x['max']);poly=box(a[0],a[1],b[0],b[1])
        radius=max(math.dist(p,pivot) for p in poly.exterior.coords);halfStep=math.radians(.1)/2
        # Midpoint envelope for every adjacent 0.1deg interval. All points
        # stay within r*halfStep of midpoint at all times in the interval.
        pad=(radius*halfStep+1e-8)*1.01 # compensate polygonal round-buffer approximation
        obstacles=[(id,p) for id,p,l,h in fixed if h>a[2]+1e-8 and l<b[2]-1e-8]
        obstacles.extend((id,project(T,a[2],b[2])) for id,T in triangles)
        obstacles=[(id,p) for id,p in obstacles if not p.is_empty]
        for angle in np.linspace(0,-90,901):
            moving=translate(rotate(poly,float(angle),origin=pivot),yoff=-args.shift)
            for id,p in obstacles:
                checks+=1
                gap=moving.distance(p);minGap=min(minGap,gap)
                area=moving.intersection(p).area
                if area>1e-10:
                    contacts+=1
                    if area>maxArea:maxArea=area;worst={'component':k,'obstacle':id,'angleDeg':float(angle),'areaM2':float(area)}
        for angle in np.linspace(-.05,-89.95,900):
            moving=translate(rotate(poly,float(angle),origin=pivot),yoff=-args.shift).buffer(pad,quad_segs=16)
            for id,p in obstacles:
                checks+=1;area=moving.intersection(p).area
                if area>1e-10:envelopeContacts+=1;maxEnvelope=max(maxEnvelope,area)
        rows.append({'component':k,'radiusM':radius,'continuousPaddingM':pad,'obstacles':len(obstacles)})
    out={'site':site,'shiftM':args.shift,'hingeOffsetM':args.hinge_offset,'newHingeIncluded':bool(hingeParts),'fixedAttachments':attached,'status':'PASS' if not contacts and not envelopeContacts and minGap>0 else 'HOLD','poseChecks':checks,'discreteContacts':contacts,'continuousEnvelopeContacts':envelopeContacts,'maxOverlapM2':maxArea,'maxEnvelopeOverlapM2':maxEnvelope,'minimumGapM':minGap,'worst':worst,'components':rows,'sourceHashes':sourceHashes,'fixedBoxes':len(fixed),'sourceTriangleMeshes':len(triangles),'candidateOnly':True,'mountAllowed':False,'scope':'continuous conservative angular envelope on exact box components and source triangle slices; no hinge exemption; no live occupancy/host'}
    print('D12_SWEEP '+json.dumps(out,separators=(',',':')),flush=True)
