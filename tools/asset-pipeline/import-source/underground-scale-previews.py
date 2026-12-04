"""Small actual textured CPU previews of selected R3 geometry.
Preview-only lamps, no new bake or runtime resource. Reuse C's existing
Blender import, camera and lighting helpers."""
from pathlib import Path
import importlib.util,sys
import numpy as np
from PIL import Image
s=importlib.util.spec_from_file_location('lighting',Path(__file__).with_name('underground-native-lighting.py'))
L=importlib.util.module_from_spec(s);s.loader.exec_module(L)
bpy=L.bpy
R=L.ROOT/'assets-source/world-v4/underground/scale-r2'
SHOTS={
 'mine-sorting':('mine-r3-reviewed',['r3-mine-sorting-2-1-rail-reviewed'],[24,24,1.65],[13,13,1.3]),
 'river-source':('river-r3',['r2-river-upstream-source'],[8,24,1.65],[24,33,1.4]),
 'river-dock':('river-r3',['r2-river-docks'],[12.9,15,1.65],[24,16,.3]),
 'city-trade':('city-r3',['r3-city-west-trade','r3-city-west-trade-house-0','r3-city-west-trade-house-1'],[8,24,1.65],[8,32,1.6]),
 'city-bath':('city-r3',['r3-city-west-trade-house-0'],[4.5,1.0,1.65],[2.0,6.1,.8]),
 'palace-treasury':('palace-r3',['r3-palace-west-treasury'],[24,33,1.65],[12,40,1.5]),
 'palace-ship':('palace-r3',['r3-palace-sealed-ship'],[24,36,1.65],[36,36,1.6]),
 'ship-interior-inspection':('palace-r3',['r3-palace-sealed-ship'],[31,36,1.65],[39.5,36,1.5])
}
def render(name):
    group,tags,eye,target=SHOTS[name];base=L.read(R/group/'assembly.json')
    chunks=[]
    for tag in tags:
        matches=[c for c in base['chunks'] if c['chunkId']=='uw.c.connected.'+tag]
        assert len(matches)==1,(tag,len(matches));chunks.append(matches[0])
    places={p['chunkId']:p for p in base['placements']}
    start=places[chunks[0]['chunkId']];origin=np.array(start.get('offsetENH',start.get('localOffset')),float)
    manifest={'assets':[a for c in chunks for a in c['assets']],'instances':[i for c in chunks for i in c['instances']]}
    lamps=[]
    for c in chunks:
        p=places[c['chunkId']];offset=np.array(p.get('offsetENH',p.get('localOffset')),float)-origin
        r=L.read(L.SRC/p['pack']/'recipe.json')
        lamps.extend((np.array(x)+offset).tolist() for x in r['lamps'])
    # The existing assembly loader uses one local ENH frame. Adapt only its
    # two content inputs, leaving real GLB imports, transforms and lights
    # untouched. No temporary manifest / existing source file is modified.
    import copy
    manifest=copy.deepcopy(manifest)
    for i in manifest['instances']:i['transform']['position']=(np.array(i['transform']['position'])-origin).tolist()
    synthetic='r3-preview-'+name
    paths={L.PUBLIC/'native-fusion'/synthetic/(synthetic+'.chunk.json'):manifest,L.SRC/synthetic/'recipe.json':{'lamps':lamps}}
    original=L.read
    def read(p):
        return paths[p] if p in paths else original(p)
    try:
        L.read=read
        sc,m,r,shell,objects=L.assemble(synthetic)
    finally:L.read=original
    sc.cycles.samples=8;sc.render.resolution_x=800;sc.render.resolution_y=480
    L.camera(sc,eye,target)
    L.point(sc,'preview-only-near-fill',[eye[0],eye[1],eye[2]+.4],320,(.82,.87,1),.55)
    # Local preview illumination at real visible fixture/aisle positions;
    # these are not claimed to be a baked room or proposed runtime lights.
    for t in (.25,.55,.85):
        p=np.array(eye)*(1-t)+np.array(target)*t;p[2]=max(3.2,p[2]+2.0)
        L.point(sc,'preview-only-fill-'+str(t),p.tolist(),450,(.82,.78,.64),.7)
    if 'river' in name:
        L.point(sc,'preview-only-water',[24,24,4.6],500,(.48,.74,1),.8)
    out=R/group/'previews';out.mkdir(parents=True,exist_ok=True);path=out/(name+'.png')
    sc.render.filepath=str(path);bpy.ops.render.render(write_still=True)
    im=np.array(Image.open(path));assert im.std()>3
    L.dump(out/(name+'.json'),dict(candidateOnly=True,chunks=[c['chunkId'] for c in chunks],cameraEyeLocal=eye,cameraTargetLocal=target,actualImportedMeshes=len(objects),previewOnlyFill=True,isolatedLockedInterior=name=='ship-interior-inspection',sha256=L.sha(path.read_bytes()),mean=float(im.mean()),std=float(im.std()),scope='actual textured GLB CPU render, not live game screenshot'))
    print('SCALE_PREVIEW',name,len(objects),round(float(im.mean()),2),flush=True)
if __name__=='__main__':
    for k in sys.argv[1:] or list(SHOTS):render(k)
