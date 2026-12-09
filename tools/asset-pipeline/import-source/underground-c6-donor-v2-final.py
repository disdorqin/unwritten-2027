"""Independent C review of D fixed donor V2. Exact committed GLBs, no writes to
D or original assets. Actual mesh/hinge and conservative continuous sweep."""
import importlib.util, json, io, math, subprocess
from pathlib import Path
import numpy as np, trimesh
from shapely.geometry import MultiPoint, Point
spec=importlib.util.spec_from_file_location('f1_donor',Path(__file__).with_name('underground-f1-donor-retest.py'))
F=importlib.util.module_from_spec(spec);spec.loader.exec_module(F)
Q=F.Q;ROOT=F.ROOT;BASE=F.BASE
D='76798e63c64b17f2f971f188543473f507b629c1'
PATH='assets-source/world-v4/review-d6-pre/'
closure=F.read(D,PATH+'d02-fixed-donor-closure-v2.json')
assert not closure['mountAllowed'] and closure['revision']=='df2-hinge-solid-v2-closure'
payload={k:v for k,v in closure.items() if k!='selectionDigest'}
assert Q.sha(json.dumps(payload,sort_keys=True,separators=(',',':')).encode())==closure['selectionDigest']
def batch(entries):
    keys=list(dict.fromkeys((x['gitRef'],x['path']) for x in entries))
    raw=subprocess.check_output(['git','cat-file','--batch'],cwd=ROOT,input=('\n'.join(r+':'+p for r,p in keys)+'\n').encode())
    off=0;out={}
    for k in keys:
        end=raw.index(b'\n',off);header=raw[off:end].split();assert header[1]==b'blob',k
        count=int(header[2]);out[k]=raw[end+1:end+1+count];off=end+2+count
    assert off==len(raw)
    return out
blobs=batch(closure['sources'])
for x in closure['sources']:
    b=blobs[x['gitRef'],x['path']]
    assert Q.sha(b)==x['sha256'] and len(b)==x['bytes'],x['path']
reg=Q.read(BASE/'registry-candidate.json');original=closure['sourceCommit'];geom=closure['geometryCommit']
assert Q.sha((BASE/'registry-candidate.json').read_bytes())==Q.sha(blobs[closure['pinnedC'],'assets-source/world-v4/underground/c6-pre/registry-candidate.json'])
manifest=json.loads(blobs[geom,PATH+'df2-fixed-donor-doors.json'])
assets={x['assetId']:x for x in reg['donor']['assets']}
def scene(ref,uri,expected=None):
    raw=blobs.get((ref,'public'+uri))
    if raw is None:raw=F.blob(ref,'public'+uri)
    if expected:assert Q.sha(raw)==expected['sha256'] and len(raw)==expected['bytes']
    return trimesh.load(io.BytesIO(raw),file_type='glb',force='scene',process=False,skip_materials=True)
def parts(s):
    out={}
    for node in sorted(s.graph.nodes_geometry):
        t,g=s.graph[node];m=s.geometry[g]
        v=Q.enh(trimesh.transform_points(m.vertices,t));out[node]=(v,m.faces)
    return out
def matches(a,b):
    return np.max(np.abs(np.array([a['min'],a['max']])-np.array([b['min'],b['max']])))<1e-8
def bnd(v):return dict(min=v.min(0).tolist(),max=v.max(0).tolist())
def covered(v,boxes):
    # All triangles of each component fit at least one complete source box.
    return any((v>=np.array(b['min'])-1e-7).all() and (v<=np.array(b['max'])+1e-7).all() for b in boxes)
def rotate(t):
    q=t['rotation'];return trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])[:3,:3]
rows=[]
for home in reg['donor']['homes']:
    static=[];furniture=[];shell=None
    for c in home['components']:
        if c.get('sourceStateBinding'):continue
        a=assets[c['assetId']];uri=a['visual']['lods'][0]['uri'];m=F.transform(scene(original,uri).to_mesh(),c['transform'],old=True)
        static.append(m)
        if shell is None:shell=m
        else:furniture.append((c['instanceId'],m.bounds[0],m.bounds[1]))
    structure=trimesh.util.concatenate(static)
    sidecar=Q.read(ROOT/('public'+home['sidecar']))
    assert Q.sha((ROOT/('public'+home['sidecar'])).read_bytes())==Q.sha(blobs[closure['pinnedC'],'public'+home['sidecar']])
    wall=[]
    for group in ('colliders','floors'):
        for i,b in enumerate(sidecar[group]):
            a,z=Q.enh(b['min']),Q.enh(b['max']);lo=np.minimum(a,z)+.002;hi=np.maximum(a,z)-.002
            if (hi>lo).all():wall.append((group+str(i),lo,hi))
    for d in closure['doors']:
        if d['home']!=home['id']:continue
        m=next(x for x in manifest['doors'] if x['id']==d['id'])
        ls=scene(geom,d['leafVisual']['uri'],d['leafVisual']);js=scene(geom,d['fixedJambVisual']['uri'],d['fixedJambVisual'])
        leaf,jamb=ls.to_mesh(),js.to_mesh();lp,jp=parts(ls),parts(js)
        L=d['leafCollision'];J=d['fixedJambCollision']
        assert L['frame']==J['frame']=={'space':'instance-local','axes':'ENH'} and not L['floors'] and not J['floors']
        assert len(L['colliders'])==4 and len(J['colliders'])==len(jp)==9
        assert all(covered(v,L['colliders']) for v,f in lp.values())
        assert all(any(matches(bnd(v),b) for b in J['colliders']) for v,f in jp.values())
        assert all(any(matches(bnd(v),b) for b in L['colliders'][1:]) for name,(v,f) in lp.items() if name.startswith('leaf-knuckle'))
        assert d['closedTransform']==m['closedTransform']==d['fixedJambTransform']
        t=d['closedTransform'];p=np.array(t['position']);R=rotate(t);delta=d['openDeltaRadians']
        hinges=[]
        for k,mount in enumerate(m['fixedJamb']['mounts']):
            mv,mf=lp[f'leaf-knuckle-{k}'];fv,ff=jp[f'jamb-knuckle-{k}'];pin,pf=jp[f'jamb-pin-{k}'];br,bf=jp[f'jamb-bracket-{k}']
            # Actual bore polygons, including inner polygon chord (not just vertex radius).
            bore=min(MultiPoint(tri[:,:2]).convex_hull.distance(Point(0,0)) for tri in mv[mf])
            pinRadius=float(np.linalg.norm(pin[:,:2],axis=1).max())
            zGap=float(mv[:,2].min()-fv[:,2].max())
            assert bore-pinRadius>.0005 and zGap>.003
            assert pin[:,2].min()<mv[:,2].min() and pin[:,2].max()>mv[:,2].max()
            # Hinge bracket actually reaches the original rendered wall.
            contact=np.array(mount['sourceWallContactLocalENH']);o=np.array([0,0,contact[2]])
            end=np.array([*mount['bracketEndLocalEN'],contact[2]])
            assert (end>=br.min(0)-1e-6).all() and (end<=br.max(0)+1e-6).all()
            v=(contact-o);dist=np.linalg.norm(v);direction=v/dist
            O=R@o+p;dir=R@direction
            points,ids,_=shell.ray.intersects_location([O],[dir],multiple_hits=True)
            hits=sorted(float(np.dot(x-O,dir)) for x in points if np.dot(x-O,dir)>=-1e-7)
            err=min(abs(x-dist) for x in hits) if hits else float('inf')
            assert err<.006,(d['id'],k,err,hits[:4],dist)
            hinges.append(dict(pinRadiusM=pinRadius,boreClearanceM=bore-pinRadius,axialGapM=zGap,wallSeatRayErrorM=err))
        # Independent full-angle swept leaf against actual C wall/floor and
        # real source furniture/window bounding volumes. 0.5 degree intervals,
        # midpoint displacement padding bounds the entire rotation.
        lv=Q.enh(leaf.vertices);rad=float(np.linalg.norm(lv[:,:2],axis=1).max())
        pad=2*rad*math.sin(math.radians(.125))+1e-7
        checks={'wall':0,'furnitureWindow':0};bad=[]
        for step in range(180):
            tris=(lv@Q.yaw_matrix(delta*(step+.5)/180).T@R.T+p)[leaf.faces]
            lo0=tris.min(axis=(0,1));hi0=tris.max(axis=(0,1))
            for key,boxes in [('wall',wall),('furnitureWindow',furniture)]:
                for name,lo,hi in boxes:
                    checks[key]+=1
                    low=lo-np.array([pad,pad,1e-7]);high=hi+np.array([pad,pad,1e-7])
                    if (hi0<low).any() or (lo0>high).any():continue
                    if Q.overlaps(tris,low,high):bad.append([key,name,step])
        # Independent actual aperture rays, not D receipt counts.
        proof=F.read(geom,PATH+d['originalReceipt']);ends=np.array(proof['bodyRoute']['endsENH'])
        v=ends[1]-ends[0];length=np.linalg.norm(v);normal=v/length;lateral=np.array([-normal[1],normal[0],0])
        origins=np.array([ends[0]+lateral*dx+[0,0,z] for z in np.linspace(.05,1.75,12) for dx in [-.27,-.135,0,.135,.27]])
        dirs=np.repeat(normal[None,:],len(origins),axis=0)
        closed=F.transform(leaf,t);opened=F.transform(leaf,t,delta);fixed=F.transform(jamb,t)
        c=int(F.hit(closed,origins,dirs,length).sum());o=int((~F.hit(trimesh.util.concatenate([structure,opened,fixed]),origins,dirs,length)).sum())
        row=dict(id=d['id'],leafSha256=d['leafSha256'],jambSha256=d['jambSha256'],meshTriangles=[len(leaf.faces),len(jamb.faces)],fixedBoxes=len(J['colliders']),movingBoxes=len(L['colliders']),hinges=hinges,intervals=180,paddingM=pad,checks=checks,continuousHits=bad,closedBlocked=c,openClear=o,rayCount=len(origins),candidateOnly=True,mountAllowed=False)
        rows.append(row);print('C_DONOR_V2',d['id'],checks,'hits',len(bad),'closed/open',c,o,flush=True)
assert len(rows)==6
out=dict(referenceD=D,geometryCommit=geom,sourceCommit=original,selectionDigest=closure['selectionDigest'],sourceFilesVerified=len(blobs),rows=rows,scope='actual fixed source meshes, complete v2 hardware bounds, bore and axial hinge clearance, bracket ray to original shell, conservative continuous sweep of individual leaf against original C walls/floors and furniture/window boxes; no simultaneous motion or production authority',candidateOnly=True,mountAllowed=False)
print('C_DONOR_V2_RESULT '+json.dumps(out,separators=(',',':')),flush=True)
assert all(not r['continuousHits'] and r['closedBlocked']==r['openClear']==r['rayCount'] for r in rows),'independent V2 sweep or endpoint failed'
(BASE/'c06-donor-v2-final.json').write_text(json.dumps(out,indent=2)+'\n',encoding='utf-8')
