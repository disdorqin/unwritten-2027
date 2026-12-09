"""Build two physical closure assets for the isolated first-item only.
No production registry mutation. Original selected 94 chunks stay unchanged."""
from pathlib import Path
import importlib.util, json, math
import numpy as np
import trimesh
s=importlib.util.spec_from_file_location('r3',Path(__file__).with_name('underground-scale-r3.py'))
Q=importlib.util.module_from_spec(s);s.loader.exec_module(Q)
R,F,B,C,L=Q.R,Q.F,Q.B,Q.C,Q.L
BASE=B.SRC/'c6-pre'
reg=C.read(BASE/'registry-candidate.json')
frame=reg['regions'][0]['assemblyToWorld']
rot=np.array(frame['rotation']);shift=np.array(frame['translation'])
def world(p):return (rot@np.array(p)+shift).tolist()
def make(name,pack,origin,axis,width,height,depth,inside):
    # x or n outward: cap starts exactly at terminal slab edge.
    m=B.Model(name,'underground/mine','vki_rooms_mine.py');m.native=[]
    p=[0.,0.];size=[width,width];size[axis]=depth;p[axis]=depth/2
    # Actual wall backed by foundation, with exposed stone/iron bracing.
    m.wall('closure',*p,0,*size,height,'rock')
    lo=[-width/2,-width/2];hi=[width/2,width/2];lo[axis]=0;hi[axis]=depth
    m.slab('foundation',lo[0],hi[0],lo[1],hi[1],0,'stone')
    for lateral in (-width*.34,width*.34):
        q=p.copy();q[1-axis]=lateral;d=[.16,.16];d[axis]=depth+.06
        m.box('closure','iron',*q,height/2,*d,height-.15,'blocker')
    m.extra.update(function='isolated frontier rock closure',authority='unbound',exclusiveWith=pack,closed=True)
    # Mine apron faces -E, use a half-turn at placement, station faces +N.
    R.emit(m)
    localRot=np.diag([-1.,-1.,1.]) if axis==0 else np.eye(3)
    source=F.OUT/name/(name+'.chunk.json');manifest=C.read(source)
    # Keep native legacy output intact; the review manifest uses explicit v2 local THREE boxes.
    deps={}
    for asset in manifest['assets']:
        original=B.ROOT/'public'/asset['collision']['uri'].lstrip('/')
        v2=original.with_name(original.stem+'.v2.json');raw=C.read(original)
        raw.update(schemaVersion=2,frame=dict(space='instance-local',axes='THREE'))
        C.dump(v2,raw);asset['collision']['uri']=F.public_uri(v2)
        deps[F.public_uri(v2)]=dict(sha256=C.sha(v2.read_bytes()),bytes=v2.stat().st_size,kind='S')
        for lod in asset['visual']['lods']:
            f=B.ROOT/'public'/lod['uri'].lstrip('/');deps[lod['uri']]=dict(sha256=C.sha(f.read_bytes()),bytes=f.stat().st_size,kind='V')
            gltf,_=C.parse_glb(f.read_bytes())
            for image in gltf.get('images',[]):
                if 'uri' in image:
                    tex=(f.parent/image['uri']).resolve();assert tex.is_file(),tex
                    deps[F.public_uri(tex)]=dict(sha256=C.sha(tex.read_bytes()),bytes=tex.stat().st_size,kind='V')
    source=source.with_name(name+'.f1.chunk.json');C.dump(source,manifest)
    mesh=trimesh.load(B.ROOT/'public'/manifest['assets'][0]['visual']['lods'][0]['uri'].lstrip('/'),force='scene',process=False).to_mesh()
    # Read all emitted meshes; actual triangle closure rays across aperture.
    mesh=trimesh.util.concatenate([trimesh.load(B.ROOT/'public'/a['visual']['lods'][0]['uri'].lstrip('/'),force='scene',process=False).to_mesh() for a in manifest['assets']])
    origins=[];directions=[]
    for h in (.25,.95,1.65,2.5,3.2):
        for lat in (-width*.40,0,width*.40):
            p=[0.,0.,h];p[axis]=-.7;p[1-axis]=lat;d=[0.,0.,0.];d[axis]=1
            origins.append(F.pc(p));directions.append(F.pc(d))
    points,idx,_=mesh.ray.intersects_location(np.array(origins),np.array(directions),multiple_hits=True)
    assert len(set(idx))==len(origins)
    q=rot@localRot;ang=math.atan2(q[1,0],q[0,0])
    # Both old and new placement records are separate, only use cap when neighbour absent.
    return dict(pack=name,omittedNeighbour=pack,localOrigin=origin,worldOrigin=world(origin),rotation=[0,0,math.sin(ang/2),math.cos(ang/2)],manifest=str(source.relative_to(B.ROOT)).replace('\\','/'),manifestSha256=C.sha(source.read_bytes()),resourceDependencies=deps,wallWidth=width,wallHeight=height,wallDepth=depth,closedMeshRays=len(origins),closedMeshPassed=len(set(idx)),safeInteriorAnchor=world(inside),p='never enter',n='no outgoing portal',scope='conditional isolated overlay only; remove only with ready physical neighbour')
def main():
    # Apron extents [-.75,0] x [9,12]; rear exit [88,56] with 3.4m x 3.5m aperture.
    caps=[make('f1-mine-apron-cap','uw.c.connected.r3-mine-sorting-2-1-rail-reviewed',[-.75,10.5,0],0,3.0,4.2,.18,[-.4,10.5,0]),make('f1-station-rear-cap','uw.c.connected.r4-mine-return-elbow',[88,56,0],1,3.4,3.5,.32,[88,55.35,0])]
    print(json.dumps(dict(candidateOnly=True,mountAllowed=False,sourceRegistrySha256=C.sha((BASE/'registry-candidate.json').read_bytes()),caps=caps),ensure_ascii=False))
if __name__=='__main__':main()
