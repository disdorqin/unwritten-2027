"""Verify committed six revised donors against actual fixed furniture triangles.
Conservative triangle XY projection with exact Z interval; every half-degree
interval is enclosed by endpoint convex hull plus arc sagitta. No new asset.
"""
import importlib,json,math,io
import trimesh
import numpy as np
from shapely.geometry import Polygon,MultiPoint
from shapely.ops import unary_union
from shapely.affinity import rotate
m=importlib.import_module('diagnose-c-fixed-donor-leaves-r6')
from pathlib import Path
B=m.ROOT/'assets-source/world-v4/review-d6-pre'
manifest=json.loads((B/'df2-fixed-donor-doors.json').read_text(encoding='utf8'))
assert manifest['sourceCommit']==m.D and manifest['mountAllowed']==False
rows=[];sources={}
for home in m.reg['donor']['homes']:
    furniture=[]
    for c in home['components']:
        if '-prop' not in c['instanceId']:continue
        v,f=m.mesh(c);t=v[f]
        uri=m.assets[c['assetId']]['visual']['lods'][0]['uri']
        sources['public'+uri]=m.hashes['public'+uri]
        furniture.append((c['instanceId'],t))
    for d in manifest['doors']:
        if not d['id'].startswith('c-annex-'+home['id']+'-'):continue
        for a in [d['V'],d['fixedJamb']['V']]:
            raw=(m.ROOT/('public'+a['uri'])).read_bytes()
            assert m.sha(raw)==a['sha256'] and len(raw)==a['bytes']
            sources['public'+a['uri']]=a['sha256']
        r=json.loads((B/d['receipt']).read_text(encoding='utf8'))
        assert not r['originalBoxHits'] and not r['continuousBodyEnvelopeHits'] and not r['sampledHingeIntersections']
        assert r['closedRayPassed']==r['openRayPassed']==r['rayCount']==60
        p=np.array(d['closedTransform']['position']);R=m.rot(d['closedTransform']['rotation'])
        leaf=trimesh.load(io.BytesIO((m.ROOT/('public'+d['V']['uri'])).read_bytes()),file_type='glb',force='scene',process=False,skip_materials=True).to_mesh()
        local=m.enh(leaf.vertices)
        lo=np.minimum(d['S']['min'],local.min(0));hi=np.maximum(d['S']['max'],local.max(0))
        jamb=trimesh.load(io.BytesIO((m.ROOT/('public'+d['fixedJamb']['V']['uri'])).read_bytes()),file_type='glb',force='scene',process=False,skip_materials=True).to_mesh()
        jv=m.enh(jamb.vertices)@R.T+p
        jambHull=MultiPoint(jv[:,:2]).convex_hull
        jambLow,jambHigh=jv[:,2].min(),jv[:,2].max()
        corners=np.array([[lo[0],lo[1]],[hi[0],lo[1]],[hi[0],hi[1]],[lo[0],hi[1]]])
        base=Polygon(corners@R[:2,:2].T+p[:2]);radius=max(np.linalg.norm(corners,axis=1))
        sag=radius*(1-math.cos(math.radians(.25)))+1e-6
        sign=np.sign(d['openDeltaRadians'])
        spans=[rotate(base,sign*k*.5,origin=tuple(p[:2])) for k in range(181)]
        swept=unary_union([unary_union([a,b]).convex_hull.buffer(sag) for a,b in zip(spans,spans[1:])])
        counts=0;hits=[];nearest=None
        for id,t in furniture:
            zmin=t[:,:,2].min(1);zmax=t[:,:,2].max(1)
            near=t[(zmax>=p[2]+lo[2])&(zmin<=p[2]+hi[2])]
            for tri in near:
                poly=MultiPoint(tri[:,:2]).convex_hull
                dist=swept.distance(poly)
                nearest=dist if nearest is None else min(nearest,dist)
                counts+=1
                if swept.intersects(poly):hits.append(id)
                if tri[:,2].min()<=jambHigh and tri[:,2].max()>=jambLow and jambHull.intersects(poly):hits.append(id+':fixed-jamb')
        rows.append(dict(id=d['id'],furnitureComponents=len(furniture),heightOverlappingTriangles=counts,intervals=180,minimumProjectedClearanceM=nearest,furnitureOverlaps=sorted(set(hits)),closedRays=60,openRays=60,existingContinuousWallIntervals=180,fullLeafIncludingHardwareBoundsENH=[lo.tolist(),hi.tolist()]))
        print('DOOR',d['id'],counts,nearest,sorted(set(hits)),flush=True)
originalSources={}
for entry in m.receipt['verifiedFiles']:
    path=entry['path'];raw=m.blob(m.D,path)
    assert m.sha(raw)==entry['sha256'],path
    originalSources[path]=entry['sha256']
cRef='7ab3f6ce5cb2f3e89cee2ac1923dcb7e8f38b6b6';cPath=m.B+'f1-donor-retest.json';ind=m.read(cRef,cPath)
assert len(ind['doors'])==6 and all(x['closedBlocked']==x['openClear']==60 and not x['collisionAngles'] for x in ind['doors'])
for x in ind['doors']:
    d=next(d for d in manifest['doors'] if d['id']==x['id']);assert x['leafSha256']==d['V']['sha256'] and x['jambSha256']==d['fixedJamb']['V']['sha256']
out=dict(revision=manifest['revision'],originalSources=originalSources,independentC={'commit':cRef,'path':cPath,'sha256':m.sha(m.blob(cRef,cPath))},sourceCommit=m.D,placementCommit=m.C,manifestSha256=m.sha((B/'df2-fixed-donor-doors.json').read_bytes()),sources=sources,rows=rows,candidateOnly=True,mountAllowed=False,scope='Full-angle conservative leaf blocker vs actual furniture triangles; hinge/wall and endpoint rays retained from prior real committed revision. No host or dynamic multi-leaf admission.')
print('D02_SWEEP '+json.dumps(out,separators=(',',':'),allow_nan=False))
assert len(rows)==6 and all(not x['furnitureOverlaps'] for x in rows)
