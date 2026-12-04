"""Reopen emitted GLBs and source recipes, verify local scene assemblies.
This is offline support/clearance sampling and binary inspection, not runtime FPS.
"""
import pathlib,importlib.util,json,math,collections,copy,hashlib
import trimesh
spec=importlib.util.spec_from_file_location('expansion',pathlib.Path(__file__).with_name('underground-expansion.py'))
X=importlib.util.module_from_spec(spec);spec.loader.exec_module(X);B=X.B
def read(p):return json.loads(p.read_text(encoding='utf-8'))
def recipe(name):
    data=read(B.SRC/name/'recipe.json')
    m=B.Model(name,'offline',data['source'])
    for attr in ('parts','rooms','portals','anchors','routes','lamps','extra'):
        setattr(m,attr,data.get(attr,getattr(m,attr)))
    return m
def clearance(m):
    # Additional slab-underside check: support above current step tolerance
    # must not overlap the 1.8m capsule. The original blocker and floor
    # coverage checks still run for every sample.
    floor=[B.bounds(p) for p in m.parts if p['role']=='floor']
    count=0
    for route in m.routes:
        for a,b in zip(route['points'],route['points'][1:]):
            steps=max(1,math.ceil(math.dist(a,b)/.1))
            for k in range(steps+1):
                e,n,h=[a[i]+(b[i]-a[i])*k/steps for i in range(3)]
                for lo,hi in floor:
                    if hi[2]<=h+.43 or lo[2]>=h+1.8 or hi[2]<=h:continue
                    d=math.hypot(max(lo[0]-e,e-hi[0],0),max(lo[1]-n,n-hi[1],0))
                    assert d>=.27-1e-6,(m.name,route['id'],[e,n,h],'overhead slab',lo,hi)
                count+=1
    return count
def composite(name):
    m=recipe(name);start=m.anchors['entry'] if 'entry' in m.anchors else m.anchors['return']
    extra=m.extra
    # Render all selected independent house instances in one local scene.
    for p in extra['layoutPlacements']:
        h=recipe(p['assetPack']);off=p['localOffset'];m.parts.extend(X.translated(h,off))
        m.lamps.extend([[x+d for x,d in zip(l,off)] for l in h.lamps])
    return m
def main():
    meshes={};tri0=tri1=bytes0=0;samples=0;regions=0;rows=[]
    for f in sorted(B.OUT.glob('*/*.chunk.json')):
        name=f.parent.name;d=read(f);s=read(f.parent/'partition.sidecar.json')
        model=recipe(name);count=B.validate(model);assert count==s['routeSamples']
        assert clearance(model)==count
        samples+=count;regions+=len(d['assets'])
        for asset in d['assets']:
            for lod in asset['visual']['lods']:
                p=f.parent/lod['uri']
                if p not in meshes:
                    scene=trimesh.load(p,force='scene',process=False)
                    assert len(scene.geometry)>0,p
                    meshes[p]=sum(len(g.faces) for g in scene.geometry.values())
                if lod['level']==0:
                    tri0+=meshes[p];bytes0+=p.stat().st_size
                elif lod['level']==1:tri1+=meshes[p]
        rows.append(dict(assetPack=name,regions=len(d['assets']),samples=count,overheadClearance='pass'))
    for name,eye,target in [('camp-campus',[1.1,5.5,1.65],[43,11,2.1]),('warrior-terraces',[20.5,2,1.65],[20.5,18,4.1])]:
        m=composite(name);B.near_preview(m,B.SRC/name/'assembled-near-preview.png',eye,target)
    out={'packs':len(rows),'regions':regions,'uniqueGlbFiles':len(meshes),'importedLod0Triangles':tri0,'importedLod1Triangles':tri1,'lod0Bytes':bytes0,'pathSamples':samples,'rows':rows,'scope':'C emitted local assets only; D referenced geometry audited separately; no runtime or GPU'}
    B.dump(B.SRC/'offline-audit.json',out);print(json.dumps(out))
if __name__=='__main__':main()
