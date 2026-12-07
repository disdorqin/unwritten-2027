"""Physical default-closed barriers for the two explicitly denied cross-domain
crystal seams. Shared east closure, domain-isolated placements. No permission."""
from pathlib import Path
import importlib.util,json,math
import numpy as np,trimesh
s=importlib.util.spec_from_file_location('r3',Path(__file__).with_name('underground-scale-r3.py'))
Q=importlib.util.module_from_spec(s);s.loader.exec_module(Q)
R,F,B,C,L=Q.R,Q.F,Q.B,Q.C,Q.L
base=B.SRC/'c6-pre';reg=C.read(base/'registry-candidate.json');g=reg['regions'][0]
def asset(name,width,height):
    m=B.Model(name,'underground/mine','vki_rooms_mine.py');m.native=[]
    m.wall('rock-bulkhead',0,0,0,.28,width,height,'rock')
    # Iron bracing is grounded, never a fictitious support floor.
    for n in (-width*.30,width*.30):m.wall('iron-brace',0,n,0,.36,.12,height-.15,'iron')
    for h in (.4,min(height-.2,2.8)):m.box('iron-brace','iron',0,0,h,.36,width-.08,.14,'blocker')
    m.extra.update(authority='unbound',reason='original crystal gate only; sealed non-authoritative seam',kind='fixed-static',requiresNoExtraFloor=True)
    R.emit(m)
    path=F.OUT/name/(name+'.chunk.json');d=C.read(path);deps={}
    meshes=[]
    for a in d['assets']:
        old=B.ROOT/'public'/a['collision']['uri'].lstrip('/');v=old.with_name(old.stem+'.v2.json');raw=C.read(old)
        assert not raw['floors'];raw.update(schemaVersion=2,frame=dict(space='instance-local',axes='THREE'));C.dump(v,raw);a['collision']['uri']=F.public_uri(v)
        deps[F.public_uri(v)]=dict(sha256=C.sha(v.read_bytes()),bytes=v.stat().st_size,kind='S')
        for i,l in enumerate(a['visual']['lods']):
            p=B.ROOT/'public'/l['uri'].lstrip('/');deps[l['uri']]=dict(sha256=C.sha(p.read_bytes()),bytes=p.stat().st_size,kind='V')
            if i==0:meshes.append(trimesh.load(p,force='scene',process=False).to_mesh())
            gltf,_=C.parse_glb(p.read_bytes())
            for im in gltf.get('images',[]):
                if 'uri' in im:
                    t=(p.parent/im['uri']).resolve();assert t.is_file()
                    deps[F.public_uri(t)]=dict(sha256=C.sha(t.read_bytes()),bytes=t.stat().st_size,kind='V')
    dest=path.with_name(name+'.c03.chunk.json');C.dump(dest,d)
    mesh=trimesh.util.concatenate(meshes)
    origins=np.array([F.pc([x,n,h]) for x in [-.65,.65] for n in [-width*.42,0,width*.42] for h in [.25,.95,1.65,min(height-.15,3.2)]])
    dirs=np.array([F.pc([1 if i<12 else -1,0,0]) for i in range(len(origins))])
    pts,ids,_=mesh.ray.intersects_location(origins,dirs,multiple_hits=True)
    assert len(set(ids))==len(origins)
    return dict(pack=name,width=width,height=height,manifest=dest.relative_to(B.ROOT).as_posix(),manifestSha256=C.sha(dest.read_bytes()),dependencies=deps,meshRayCount=len(origins),meshRayPassed=len(set(ids)),noFloor=True)
def main():
    a=[asset('c03-crystal-west-mine-cap',5,3.8),asset('c03-crystal-west-crystal-cap',2,7),asset('c03-crystal-east-shared-cap',3.4,3.5)]
    frame=g['assemblyToWorld'];rot=np.array(frame['rotation']);shift=np.array(frame['translation']);ang=math.atan2(rot[1,0],rot[0,0])
    def world(p):return (rot@np.array(p)+shift).tolist()
    placements=[]
    # Both local boundary faces: same canonical source, separate domain scope;
    # they are not two stacked objects in one render workset.
    for label,domain,owner,assetidx,x,sign in [
        ('west-mine','underground/mine','uw.c.connected.r3-mine-crystal-2-2-rail-reviewed',0,0,-1),
        ('west-crystal','underground/crystal','uw.c.connected.r4-crystal-return-linked',1,0,1),
        ('east-crystal','underground/crystal','uw.c.connected.r4-crystal-return-linked',2,24,-1),
        ('east-mine','underground/mine','uw.c.connected.r4-mine-return-west',2,24,1)]:
        origin=[x,58.5,0];inside=[x+sign*.75,58.5,0]
        placements.append(dict(id='c03-cap-'+label,domainId=domain,ownerChunk=owner,assetPack=a[assetidx]['pack'],localOrigin=origin,worldOrigin=world(origin),rotation=[0,0,math.sin(ang/2),math.cos(ang/2)],safeInsideWorld=world(inside),normalLocal=[sign,0,0],scope='domain-isolated; retain until approved original transfer, never automatic unlock'))
    C.dump(base/'c03-crystal-closures.json',dict(candidateOnly=True,mountAllowed=False,registrySha256=C.sha((base/'registry-candidate.json').read_bytes()),assets=a,placements=placements,closedDefault=True,allowedTransfer=False,reason='original gate only; physical review seam not authority'))
    print(json.dumps(dict(assets=len(a),placements=len(placements),rays=sum(x['meshRayPassed'] for x in a))))
if __name__=='__main__':main()
