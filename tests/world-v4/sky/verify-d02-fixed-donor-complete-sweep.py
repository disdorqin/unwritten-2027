"""Fixed donor v2 closure: committed real leaf/jamb meshes, not the D R5 master.
Continuous conservative sweep against source furniture/window AABBs. Output
portable local ENH S and provenance. Existing original wall/hinge proof retained.
No writes, no production authority.
"""
import importlib, json, io, math
import numpy as np
import trimesh
from shapely.geometry import Polygon, LineString, box
m=importlib.import_module('diagnose-c-fixed-donor-leaves-r6')
B='assets-source/world-v4/review-d6-pre/'
NEW='be299f9859a52ff6131b6b968cbe8ff3e5b03cb1'
CNEW='a2963b21e58ca833351014ad975e54e940698fb5'
def get(ref,path,expected=None):
    b=m.blob(ref,path);h=m.sha(b)
    if expected is not None:assert h==expected,(path,h,expected)
    return b,{'gitRef':ref,'path':path,'sha256':h,'bytes':len(b)}
def source(ref,path,expected=None):
    b,r=get(ref,path,expected);return json.loads(b),r
manifest,mref=source(NEW,B+'df2-fixed-donor-doors.json')
assert manifest['sourceCommit']==m.D and manifest['pinnedC']==m.C and not manifest['mountAllowed']
retest,cref=source(CNEW,'assets-source/world-v4/underground/c6-pre/f1-donor-retest.json')
assert retest['sourceD']==NEW and retest['originalD']==m.D
sources=[mref,cref]
for row in m.receipt['verifiedFiles']:
    _,r=get(m.D,row['path'],row['sha256']);sources.append(r)
for p in [m.B+'registry-candidate.json',m.B+'donor-fixed-receipt.json',m.B+'donor-leaf-sweep.json']:
    _,r=get(m.C,p);sources.append(r)
def actual(v):
    raw,ref=get(NEW,'public'+v['uri'],v['sha256']);assert len(raw)==v['bytes']
    sources.append(ref)
    scene=trimesh.load(io.BytesIO(raw),file_type='glb',force='scene',process=False,skip_materials=True)
    return scene,scene.to_mesh()
def local_scene_bounds(scene):
    out=[]
    for node in sorted(scene.graph.nodes_geometry):
        t,g=scene.graph[node];mesh=scene.geometry[g]
        v=m.enh(trimesh.transform_points(mesh.vertices,t))
        out.append({'part':node,'min':v.min(0).tolist(),'max':v.max(0).tolist()})
    return out
rows=[]
for home in m.reg['donor']['homes']:
    raw,ref=source(m.C,'public'+home['sidecar']);sources.append(ref)
    original=[(c,*m.mesh(c)) for c in home['components'] if c['instanceId'] not in m.doors and c!=home['components'][0]]
    # Only real placed furniture and window geometry, no inferred blockers.
    static=[(c['instanceId'],v.min(0),v.max(0)) for c,v,f in original]
    for door in manifest['doors']:
        if not door['id'].startswith('c-annex-'+home['id']+'-'):continue
        id=door['id'];old,rr=source(NEW,B+door['receipt']);sources.append(rr)
        c=next(x for x in retest['doors'] if x['id']==id)
        assert c['leafSha256']==door['V']['sha256'] and c['jambSha256']==door['fixedJamb']['V']['sha256']
        assert c['closedBlocked']==c['openClear']==c['rayCount']==60 and not c['collisionAngles']
        assert not old['originalBoxHits'] and not old['continuousBodyEnvelopeHits'] and not old['sampledHingeIntersections']
        ls,lm=actual(door['V']);js,jm=actual(door['fixedJamb']['V'])
        t=door['closedTransform'];p=np.array(t['position']);R=m.rot(t['rotation']);lv=m.enh(lm.vertices)
        bounds=local_scene_bounds(js);assert len(bounds)==9
        # Fixed hardware is a stationary set of measured non-walkable part
        # AABBs, separate from the moving leaf. The bearing's intentionally
        # overlapping pin/knuckle envelopes never become two motion owners.
        jambS={'schemaVersion':2,'assetId':door['fixedJamb']['assetId'],'source':'committed fixed jamb GLB component bounds; no support','frame':{'space':'instance-local','axes':'ENH'},'floors':[],'colliders':[{'min':b['min'],'max':b['max']} for b in bounds]}
        leafS={'schemaVersion':2,'assetId':door['assetId'],'source':'original envelope retained, actual solid leaf; closed by default','frame':{'space':'instance-local','axes':'ENH'},'floors':[],'colliders':[{'min':door['S']['min'],'max':door['S']['max']}]}
        # The solid leaf envelope excludes its small hinge knuckles. Keep
        # original panel blocker, add measured bounds of any outlying moving
        # hardware (never exempt them from player body checks).
        leafParts=local_scene_bounds(ls);outside=[]
        for b in leafParts:
            if (np.array(b['min'])<np.array(door['S']['min'])-1e-5).any() or (np.array(b['max'])>np.array(door['S']['max'])+1e-5).any():
                outside.append(b['part']);leafS['colliders'].append({'min':b['min'],'max':b['max']})
        assert outside and all('knuckle' in name or 'hinge' in name for name in outside),(id,outside)
        # 180 half-degree intervals, midpoint displacement expanded obstacle
        # bound: every moving vertex is <= 2*r*sin(0.125 degree) from its
        # midpoint position. If triangle-vs-expanded AABB SAT is clear the
        # entire continuous interval is clear against that real component.
        radius=float(np.linalg.norm(lv[:,:2],axis=1).max())
        eps=2*radius*math.sin(math.radians(.125))+1e-7
        sign=np.sign(door['openDeltaRadians']);hits=[];checks=0
        for i in range(180):
            a=math.radians(sign*(i+.5)*.5);Q=np.array([[math.cos(a),-math.sin(a),0],[math.sin(a),math.cos(a),0],[0,0,1]])
            v=lv@Q.T@R.T+p;tri=v[lm.faces]
            for oid,lo,hi in static:
                checks+=1
                if m.sat(tri,lo-np.array([eps,eps,1e-7]),hi+np.array([eps,eps,1e-7])):hits.append([i,oid])
        # Physical route envelope against each fixed hardware component,
        # all source furniture/window bounds, original wall/leaf proof.
        ends=old['bodyRoute']['endsENH'];cap=LineString([e[:2] for e in ends]).buffer(.28)
        def overlaps(lo,hi):
            return p[2]+1.7>lo[2] and p[2]+.05<hi[2] and cap.intersects(box(lo[0],lo[1],hi[0],hi[1]))
        obstacles=[oid for oid,lo,hi in static if overlaps(lo,hi)]
        for b in bounds:
            lo,hi=np.array(b['min']),np.array(b['max'])
            corners=np.array([[a,b,c] for a in [lo[0],hi[0]] for b in [lo[1],hi[1]] for c in [lo[2],hi[2]]])@R.T+p
            if overlaps(corners.min(0),corners.max(0)):obstacles.append('jamb:'+b['part'])
        rows.append({'id':id,'home':home['id'],'leafSha256':door['V']['sha256'],'jambSha256':door['fixedJamb']['V']['sha256'],'wallIntervalsExisting':180,'CIndependentAngles':c['sampledAngles'],'closedBlocked':c['closedBlocked'],'openClear':c['openClear'],'continuousFurnitureWindowChecks':checks,'sweepPaddingM':eps,'sweepHits':hits,'openRouteHardwareFurnitureHits':obstacles,'fixedJambPartBounds':bounds,'leafCollision':leafS,'fixedJambCollision':jambS,'closedTransform':t,'openDeltaRadians':door['openDeltaRadians'],'leafVisual':door['V'],'fixedJambVisual':door['fixedJamb']['V'],'fixedJambTransform':door['fixedJamb']['transform'],'replaces':door['replaces'],'originalReceipt':door['receipt']})
        print('D02_CHECK '+json.dumps({'id':id,'checks':checks,'hits':hits[:8],'routeHits':obstacles}),flush=True)
assert len(rows)==6
assert all(not r['sweepHits'] and not r['openRouteHardwareFurnitureHits'] for r in rows), 'conservative clearance unresolved'
dedup={(x['gitRef'],x['path']):x for x in sources}
result={'schema':'uw.d.df2.fixed-donor-closure.v2','candidateOnly':True,'mountAllowed':False,'sourceCommit':m.D,'pinnedC':m.C,'geometryCommit':NEW,'independentCCommit':CNEW,'independentCReceiptOriginalCommit':'7ab3f6ce5','previousRevision':manifest['revision'],'originalRetained':True,'revision':'df2-hinge-solid-v2-closure','frame':manifest['frame'],'licenseNotice':manifest['licenseNotice'],'sources':sorted(dedup.values(),key=lambda r:(r['gitRef'],r['path'])),'doors':rows,'scope':'Same verified twelve GLB bytes; new complete stationary hardware S and continuous conservative furniture/window clearance closure. No shell replacement, no live dynamics or occupancy authorization.'}
result['selectionDigest']=m.sha(json.dumps(result,sort_keys=True,separators=(',',':')).encode())
print('D02_CLOSURE '+json.dumps(result,separators=(',',':')))
