"""Fixed C donor diagnostic, exact source GLBs and C sidecars. No writes.
Horizontal mesh sections are sampled geometric witnesses, not CCD.
"""
from pathlib import Path
import subprocess,json,hashlib,io,math
import numpy as np,trimesh
from shapely.geometry import LineString,Point,box
from shapely.ops import unary_union
from shapely.affinity import rotate,translate
ROOT=Path(__file__).resolve().parents[3]
D='347130b692850a2eddbf96604f6b12193d0b8faf'
C='ed9d4107d7a8d1e8da638a06188e998c8a13f4d6'
B='assets-source/world-v4/underground/c6-pre/'
def blob(ref,p):return subprocess.check_output(['git','show',ref+':'+p],cwd=ROOT)
def read(ref,p):return json.loads(blob(ref,p))
def sha(b):return hashlib.sha256(b).hexdigest()
def enh(v):return np.asarray(v)[...,[0,2,1]]*[1,-1,1]
def rot(q):return trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])[:3,:3]
reg=read(C,B+'registry-candidate.json');receipt=read(C,B+'donor-fixed-receipt.json');sweep=read(C,B+'donor-leaf-sweep.json')
assets={a['assetId']:a for a in reg['donor']['assets']};hashes={x['path']:x['sha256'] for x in receipt['verifiedFiles']}
doors={x['id']:x for x in receipt['doors']};old={x['id']:x for x in sweep['doors']}
def mesh(c):
    path='public'+assets[c['assetId']]['visual']['lods'][0]['uri'];b=blob(D,path);assert sha(b)==hashes[path]
    m=trimesh.load(io.BytesIO(b),file_type='glb',force='scene',process=False,skip_materials=True).to_mesh()
    t=c['transform'];v=enh(m.vertices)*np.asarray(t['scale'])[[0,2,1]]
    return v@rot(t['rotation']).T+np.array(t['position']),m.faces
def section(v,f,h):
    # Intersect actual triangles with a horizontal plane, preserve all line
    # segments (including open meshes); no convex hull or obstacle AABB.
    t=v[f];z=t[:,:,2]-h
    t=t[(z.min(1)<-1e-8)&(z.max(1)>1e-8)]
    if not len(t):return []
    lines=[]
    for a in t:
        p=[]
        for x,y in zip(a,np.roll(a,-1,axis=0)):
            if (x[2]<h<y[2]) or (y[2]<h<x[2]):
                p.append(x[:2]+(y[:2]-x[:2])*(h-x[2])/(y[2]-x[2]))
        if len(p)==2 and np.linalg.norm(p[0]-p[1])>1e-8:lines.append(LineString(p))
    return lines
def sat(tris,lo,hi):
    mask=(tris.max(axis=1)>=lo).all(axis=1)&(tris.min(axis=1)<=hi).all(axis=1)
    if not mask.any():return False
    t=tris[mask]-(lo+hi)/2;half=(hi-lo)/2
    e=np.roll(t,-1,axis=1)-t
    axes=np.concatenate([np.broadcast_to(np.eye(3),(len(t),3,3)),np.cross(e[:,0],e[:,1])[:,None,:],np.cross(e[:,:,None,:],np.eye(3)[None,None,:,:]).reshape(len(t),9,3)],axis=1)
    p=np.einsum('nvc,nac->nav',t,axes);r=np.abs(axes)@half
    return bool(np.any(~np.any((p.min(2)>r)|(p.max(2)<-r),axis=1)))
def run():
    rows=[]
    for home in reg['donor']['homes']:
        sc=read(C,'public'+home['sidecar'])
        comps={c['instanceId']:(c,*mesh(c)) for c in home['components']}
        for id,(c,v,f) in comps.items():
            if id not in doors:continue
            t=c['transform'];p=np.array(t['position']);R=rot(t['rotation']);normal=R[:2,1]
            delta=doors[id]['openDeltaRadians'];sign=np.sign(delta)
            # section heights from leaf body and handle geometry; no coplanar
            # floor/base/top intersections. Shell/fixtures/other closed leaves separate.
            hs=p[2]+np.array([.08,.23,.45,.65,.85,1.01,1.15,1.35,1.55,1.75,1.95,2.04])
            hs=hs[hs<v[:,2].max()-.02]
            levels=[]
            for h in hs:
                leaf=unary_union(section(v,f,h))
                obs={}
                for oid,(oc,ov,of) in comps.items():
                    if oid==id or h<ov[:,2].min() or h>ov[:,2].max():continue
                    lines=section(ov,of,h)
                    if lines:obs[oid]=unary_union(lines).intersection(Point(p[:2]).buffer(2.1))
                boxes=[]
                for j,b in enumerate(sc['colliders']):
                    a,z=enh(b['min']),enh(b['max']);lo=np.minimum(a,z)+.002;hi=np.maximum(a,z)-.002
                    if lo[2]<h<hi[2]:boxes.append((j,box(lo[0],lo[1],hi[0],hi[1])))
                levels.append((h,leaf,obs,boxes))
            def assess(s,shift,step=1):
                offset=normal*s*shift;hinge=p[:2]+offset
                hits=[];geom=[];boxhits=[];closed=None
                # Hinge contact is recorded, not ignored in box tests.
                for deg in range(0,91,step):
                    found=set();bh=set()
                    for h,l,obs,boxes in levels:
                        moved=translate(rotate(l,s*deg,origin=tuple(p[:2])),*offset)
                        for oid,o in obs.items():
                            if not o.is_empty and moved.intersects(o):found.add(oid)
                        for j,b in boxes:
                            if moved.intersects(b):bh.add(j)
                    if found:geom.append((deg,sorted(found)))
                    if bh:boxhits.append((deg,sorted(bh)))
                return dict(sign=int(s),shiftM=shift,geometryCount=len(geom),boxCount=len(boxhits),geometryFirst=geom[0] if geom else None,boxFirst=boxhits[0] if boxhits else None,geometryOpen=next((g[1] for g in geom if g[0]==90),[]),boxOpen=next((g[1] for g in boxhits if g[0]==90),[]),geometryClosed=next((g[1] for g in geom if g[0]==0),[]),boxClosed=next((g[1] for g in boxhits if g[0]==0),[]),geometryIds=sorted(set(x for _,g in geom for x in g)))
            original=assess(sign,0);opposite=assess(-sign,0)
            # Search modest source leaf translation only, no wall deletion.
            # A translated pivot requires actual hinge/jamb attachment review.
            choices={'c-annex-house-220-door-0':(1,.28),'c-annex-house-246-door-0':(1,.12),'c-annex-house-246-door-1':(-1,.12),'c-annex-house-246-door-2':(-1,.28),'c-annex-house-246-door-3':(1,.12),'c-annex-house-246-door-4':(1,.12)}
            s,shift=choices[id];best=assess(s,shift)
            offset=np.r_[normal*s*shift,0.];newpos=p+offset
            # Full 3D original C wall and floor boxes at 1 degree increments.
            # Preserve all old colliders, including doors' jamb sections.
            boxes3=[]
            for field in ['floors','colliders']:
                for j,b in enumerate(sc[field]):
                    a,z=enh(b['min']),enh(b['max']);lo=np.minimum(a,z)+.002;hi=np.maximum(a,z)-.002
                    if (hi>lo).all():boxes3.append((field,j,lo,hi))
            full=[]
            for deg in range(91):
                a=math.radians(s*deg);cs,sn=math.cos(a),math.sin(a)
                mat=np.array([[cs,-sn,0],[sn,cs,0],[0,0,1]])
                tri=((v-p)@mat.T+newpos)[f]
                hit=[f'{field}[{j}]' for field,j,lo,hi in boxes3 if sat(tri,lo,hi)]
                if hit:full.append([deg,hit])
            # Traverse the source opening along its normal: three rays across
            # the central 0.54m body width at three torso heights. Closed
            # revised leaf must interrupt every ray, fully open leaf none.
            width=float(doors[id]['sourceFixedSpec']['width'])
            forward=R[:2,0];checks=[];hingeDistances=[]
            for h,leaf,obs,_ in levels:
                if min(abs(h-p[2]-x) for x in [.45,1.01,1.55])>1e-7:continue
                closed=translate(leaf,*offset[:2]);opened=translate(rotate(leaf,s*90,origin=tuple(p[:2])),*offset[:2])
                shell=obs[home['components'][0]['instanceId']]
                hingeDistances.append(float(shell.distance(Point(newpos[:2]))))
                for transverse in [-.27,0,.27]:
                    mid=newpos[:2]+forward*(width/2+transverse)
                    ray=LineString([mid-normal*.6,mid+normal*.6])
                    # Independent exact 3D ray-triangle check, including
                    # triangles coplanar with the horizontal section height.
                    origin=np.r_[mid-normal*.6,h];direction=np.r_[normal,0.]
                    def ray_hit(vertices):
                        tri=vertices[f];e1=tri[:,1]-tri[:,0];e2=tri[:,2]-tri[:,0]
                        hvec=np.cross(direction,e2);det=np.einsum('ij,ij->i',e1,hvec)
                        mask=abs(det)>1e-10;inv=np.divide(1,det,out=np.zeros_like(det),where=mask)
                        rel=origin-tri[:,0];u=np.einsum('ij,ij->i',rel,hvec)*inv;q=np.cross(rel,e1)
                        vv=q@direction*inv;dist=np.einsum('ij,ij->i',e2,q)*inv
                        return bool(np.any(mask&(u>=-1e-7)&(vv>=-1e-7)&(u+vv<=1+1e-7)&(dist>=0)&(dist<=1.2)))
                    a=math.radians(s*90);cs,sn=math.cos(a),math.sin(a)
                    mat=np.array([[cs,-sn,0],[sn,cs,0],[0,0,1]])
                    checks.append({'heightM':float(h-p[2]),'offsetM':transverse,'closedHitsLeaf':ray_hit(v+offset),'openHitsLeaf':ray_hit((v-p)@mat.T+newpos),'closedSectionHitsLeaf':closed.intersects(ray),'shellHits':shell.intersects(ray)})
            best['full3dBoxHits']=full;best['newClosedPositionENH']=newpos.tolist()
            best['closedAndOpenRayChecks']=checks;best['hingeToActualShellDistancesM']=hingeDistances
            # Explicit solid door collision from measured source leaf bounds;
            # decorative panel seams/gaps do not grant traversal. This is a
            # separately declared door blocker, not a replacement for shell.
            local=(v-p)@R
            lo=local.min(0);hi=local.max(0)
            corners=np.array([[x,y] for x,y in [(lo[0],lo[1]),(hi[0],lo[1]),(hi[0],hi[1]),(lo[0],hi[1])]])
            from shapely.geometry import Polygon
            # Test conservative *leaf* rectangle independently from mesh. No
            # collision boxes for stationary walls are shortened.
            leafBox=Polygon(corners@R[:2,:2].T+p[:2])
            colliderHits=[]
            for deg in range(91):
                poly=translate(rotate(leafBox,s*deg,origin=tuple(p[:2])),*offset[:2])
                hit=[f'{field}[{j}]' for field,j,blo,bhi in boxes3 if newpos[2]+hi[2]>blo[2] and newpos[2]+lo[2]<bhi[2] and poly.intersection(box(blo[0],blo[1],bhi[0],bhi[1])).area>1e-8]
                if hit:colliderHits.append([deg,hit])
            closedBox=translate(leafBox,*offset[:2]);openBox=translate(rotate(leafBox,s*90,origin=tuple(p[:2])),*offset[:2])
            for chk in checks:
                mid=newpos[:2]+forward*(width/2+chk['offsetM'])
                ray=LineString([mid-normal*.6,mid+normal*.6])
                chk['closedSolidBlocker']=closedBox.intersects(ray)
                chk['openSolidBlocker']=openBox.intersects(ray)
            best['candidateLeafCollisionLocalENH']={'min':lo.tolist(),'max':hi.tolist(),'semantic':'solid door leaf measured envelope; never supporting; decorative seams not passages'}
            best['solidBlockerSweepHits']=colliderHits
            best['closedBlockerCandidatePass']=not colliderHits and all(x['closedSolidBlocker'] and not x['openSolidBlocker'] and not x['shellHits'] for x in checks)
            best['geometryCandidatePass']=not full and best['geometryCount']==0 and best['boxCount']==0 and best['closedBlockerCandidatePass']
            best['closedMeshRayPass']=all(x['closedHitsLeaf'] and not x['openHitsLeaf'] and not x['shellHits'] for x in checks)
            best['closedTransform']={**t,'position':newpos.tolist()}
            best['openDeltaRadians']=float(s*math.pi/2)
            best['mountingStatus']='candidate only: fixed jamb bracket attachment/clearance review still required'
            # This is a new placement candidate, not approved physical mounting:
            # distance to shell indicates whether real hinge bracket is needed.

            row=dict(id=id,home=home['id'],sourceAsset=c['assetId'],sourceSha256=old[id]['sha256'],originalCBoxAngles=old[id]['collidingAngles'],original=original,opposite=opposite,best=best,sections=len(hs),normalEN=normal.tolist(),closedPosition=p.tolist())
            rows.append(row);print(json.dumps(row),flush=True)
    print('SUMMARY '+json.dumps(dict(candidateOnly=True,mountAllowed=False,referenceC=C,referenceDonor=D,scope='actual GLB sampled cross-sections plus full leaf triangle vs original C inset 3D boxes; closed/open rays; not continuous CCD, combined door motion, final jamb attachment or permission proof',doors=rows)),flush=True)
if __name__=='__main__':run()
