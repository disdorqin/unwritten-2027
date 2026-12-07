"""Offline sampled fixed-D leaf sweep against C's already placed v2 wall/floor sidecars.
No resource replacement, no dynamic state binding, no authority. Reads exact Git
GLB bytes; triangle-box SAT at one-degree steps (not continuous collision detection).
"""
import hashlib, io, json, math, pathlib, subprocess
import numpy as np
import trimesh

ROOT=pathlib.Path(__file__).resolve().parents[3]
BASE=ROOT/'assets-source/world-v4/underground/c6-pre'
def read(p): return json.loads(p.read_text(encoding='utf-8'))
def sha(b): return hashlib.sha256(b).hexdigest()
def enh(v): return np.asarray(v)[...,[0,2,1]]*np.array([1,-1,1])
def three(v): return np.asarray(v)[...,[0,2,1]]*np.array([1,1,-1])
def yaw_matrix(angle):
    c,s=math.cos(angle),math.sin(angle)
    return np.array([[c,-s,0],[s,c,0],[0,0,1]])
def overlaps(tris,lo,hi):
    # Strictly inside the 2 mm inset collider; touching the nominal jamb
    # or floor does not count. This is a sampled triangle/box diagnostic.
    mask=(tris.max(axis=1)>=lo).all(axis=1)&(tris.min(axis=1)<=hi).all(axis=1)
    centre=(lo+hi)/2; half=(hi-lo)/2
    for t in tris[mask]-centre:
        edges=np.roll(t,-1,axis=0)-t
        axes=[*np.eye(3),np.cross(edges[0],edges[1])]
        axes.extend(np.cross(e,v) for e in edges for v in np.eye(3))
        separated=False
        for axis in axes:
            if np.dot(axis,axis)<1e-20: continue
            p=t@axis; radius=np.abs(axis)@half
            if p.min()>radius or p.max()<-radius:
                separated=True; break
        if not separated: return True
    return False

def main():
    reg=read(BASE/'registry-candidate.json'); rec=read(BASE/'donor-fixed-receipt.json')
    ref=rec['sourceCommit']; assert ref=='347130b692850a2eddbf96604f6b12193d0b8faf'
    assets={x['assetId']:x for x in reg['donor']['assets']}
    receipt={x['path']:x['sha256'] for x in rec['verifiedFiles']}
    doors={x['id']:x for x in rec['doors']}
    rows=[]
    for home in reg['donor']['homes']:
        sidecar=ROOT/('public'+home['sidecar']); s=read(sidecar)
        boxes=[]
        for group in ('colliders','floors'):
            for idx,b in enumerate(s[group]):
                p,q=enh(b['min']),enh(b['max'])
                lo=np.minimum(p,q)+.002;hi=np.maximum(p,q)-.002
                if (hi>lo).all(): boxes.append((f'{group}[{idx}]',lo,hi))
        for c in home['components']:
            if not c.get('sourceStateBinding'): continue
            d=doors[c['instanceId']]; a=assets[c['assetId']]
            uri=a['visual']['lods'][0]['uri']; fp='public'+uri
            blob=subprocess.check_output(['git','show',ref+':'+fp],cwd=ROOT)
            assert sha(blob)==receipt[fp]
            mesh=trimesh.load(io.BytesIO(blob),file_type='glb',force='scene',process=False).to_mesh()
            t=c['transform'];q=t['rotation']
            rot=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])[:3,:3]
            # C's assembly transform is already ENH; the leaf GLB is THREE.
            local=enh(mesh.vertices)*np.asarray(t['scale'])[[0,2,1]]
            closed=local@rot.T
            pos=np.asarray(t['position'])
            render=three(closed+pos)
            err=float(np.abs(np.array([render.min(axis=0),render.max(axis=0)])-np.asarray(c['closedLeafBounds'])).max())
            assert err<1e-5,(c['instanceId'],err)
            delta=d['openDeltaRadians']; assert abs(abs(delta)-math.pi/2)<1e-8
            collisions=[]
            for step in range(91):
                angle=delta*step/90
                tris=(closed@yaw_matrix(angle).T+pos)[mesh.faces]
                hits=[name for name,lo,hi in boxes if overlaps(tris,lo,hi)]
                if hits: collisions.append({'degrees':round(math.degrees(angle),6),'boxes':hits})
            rows.append({'id':c['instanceId'],'home':home['id'],'sourceAsset':c['assetId'],'sourcePath':fp,'sha256':sha(blob),'faces':len(mesh.faces),'closedBoundsMaxErrorM':err,'worldHinge':d['worldHinge'],'openDeltaRadians':delta,'placedSidecar':home['sidecar'],'placedSidecarSha256':sha(sidecar.read_bytes()),'checkedAngles':91,'collidingAngles':len(collisions),'firstContactDegrees':collisions[0]['degrees'] if collisions else None,'contactBoxes':{name:{'insetMinENH':lo.tolist(),'insetMaxENH':hi.tolist()} for name,lo,hi in boxes if any(name in hit['boxes'] for hit in collisions)},'closedHits':next((x['boxes'] for x in collisions if x['degrees']==0),[]),'openHits':next((x['boxes'] for x in collisions if abs(x['degrees'])>89.999),[]),'contacts':collisions,'enabled':False})
    assert len(rows)==6
    print(json.dumps({'candidateOnly':True,'mountAllowed':False,'sourceCommit':ref,'scope':'fixed GLB triangles, sampled 1 degree motion vs C placed wall/floor sidecar; 2mm inset; no continuous sweep, no furniture or simultaneous door motion, no gameplay permission','doors':rows},ensure_ascii=False))

if __name__=='__main__':main()
