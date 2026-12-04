"""Actual matched-camera R4/R5 renders, no runtime and no fake lighting claims.
Use exact same camera, scene chunks and preview illumination for each pair."""
from pathlib import Path
import importlib.util,sys,copy
import numpy as np
from PIL import Image,ImageDraw
s=importlib.util.spec_from_file_location('p',Path(__file__).with_name('underground-scale-previews.py'));P=importlib.util.module_from_spec(s);s.loader.exec_module(P)
L=P.L;bpy=L.bpy
ROOT=L.ROOT/'assets-source/world-v4/underground';S=ROOT/'scale-r2';OUT=ROOT/'r5/previews'
SHOTS={
'mine-near':('mine',['r3-mine-sorting-2-1-rail-reviewed'],[24,24,1.65],[24,10,2.0]),
'crystal-mid':('mine',['r4-crystal-return-linked'],[5,9,1.65],[19,9,1.0]),
'river-mid':('river',['r2-river-upstream-source'],[8,24,1.65],[24,33,1.4]),
'river-near':('river',['r2-river-docks'],[12.9,15,1.65],[24,16,.3]),
'city-street':('city',['r3-city-west-trade','r3-city-west-trade-house-0','r3-city-west-trade-house-1'],[20,23,2.15],[24,34,3.4]),
'city-home':('city',['r3-city-west-trade','r3-city-west-trade-house-0','r3-city-west-trade-house-1'],[8,24,1.65],[8,32,1.6]),
'city-bath':('city',['r3-city-west-trade-house-0'],[4.5,1.0,1.65],[2,6.1,.8]),
'palace-ritual':('palace',['r3-palace-east-ritual'],[24,24,1.65],[24,9,3.2]),
'palace-ship':('palace',['r3-palace-sealed-ship'],[20,25,2.2],[36,36,3.5]),
'ship-airlock':('palace',['r3-palace-sealed-ship'],[24,36,1.65],[36,36,1.6])}
def render(name,phase):
    group,tags,eye,target=SHOTS[name];g=group+'-'+phase
    m=L.read(S/g/'assembly.json');chunks=[next(c for c in m['chunks'] if c['chunkId']=='uw.c.connected.'+tag) for tag in tags]
    places={p['chunkId']:p for p in m['placements']};start=places[chunks[0]['chunkId']];origin=np.array(start.get('offsetENH',start.get('localOffset')),float)
    manifest={'assets':[a for c in chunks for a in c['assets']],'instances':[i for c in chunks for i in c['instances']]}
    lamps=[]
    for c in chunks:
        p=places[c['chunkId']];o=np.array(p.get('offsetENH',p.get('localOffset')),float)-origin
        r=L.read(L.SRC/p['pack']/'recipe.json');lamps.extend((np.array(x)+o).tolist() for x in r['lamps'])
    # Fixed preview light positions independent of the asset's added lamps;
    # physical lamp changes remain part of the visual asset itself.
    manifest=copy.deepcopy(manifest)
    for i in manifest['instances']:i['transform']['position']=(np.array(i['transform']['position'])-origin).tolist()
    synthetic='r5-preview-'+name+'-'+phase
    paths={L.PUBLIC/'native-fusion'/synthetic/(synthetic+'.chunk.json'):manifest,L.SRC/synthetic/'recipe.json':{'lamps':lamps}}
    original=L.read
    try:
        L.read=lambda p:paths[p] if p in paths else original(p)
        sc,_,_,_,objects=L.assemble(synthetic)
    finally:L.read=original
    sc.cycles.samples=8;sc.render.resolution_x=800;sc.render.resolution_y=480
    L.camera(sc,eye,target);L.point(sc,'preview-only-near-fill',[eye[0],eye[1],eye[2]+.4],320,(.82,.87,1),.55)
    for t in (.25,.55,.85):
        p=np.array(eye)*(1-t)+np.array(target)*t;p[2]=max(3.2,p[2]+2.)
        L.point(sc,'preview-only-fill-'+str(t),p.tolist(),450,(.82,.78,.64),.7)
    if group=='river':L.point(sc,'preview-only-water',[24,24,4.6],500,(.48,.74,1),.8)
    if group=='palace':L.point(sc,'preview-only-cool',[24,24,4.6],380,(.38,.64,1),.8)
    dest=OUT/name;dest.mkdir(parents=True,exist_ok=True);path=dest/(phase+'.png');receipt=dest/(phase+'.json')
    sc.render.filepath=str(path);bpy.ops.render.render(write_still=True)
    im=np.array(Image.open(path));assert im.std()>3
    L.dump(receipt,dict(candidateOnly=True,selection=g,chunks=[c['chunkId'] for c in chunks],packs=[places[c['chunkId']]['pack'] for c in chunks],cameraEyeLocal=eye,cameraTargetLocal=target,actualImportedMeshes=len(objects),previewOnlyFill=True,sha256=L.sha(path.read_bytes()),mean=float(im.mean()),std=float(im.std()),scope='real CPU GLB render; not game screenshot'))
    print('R5_RENDER',name,phase,len(objects),round(float(im.mean()),2),flush=True)
def pair(name):
    for phase in ('r4','r5'):
        p=OUT/name/(phase+'.png');r=p.with_suffix('.json')
        group,tags,eye,target=SHOTS[name];m=L.read(S/(group+'-'+phase)/'assembly.json')
        places={x['chunkId']:x['pack'] for x in m['placements']};packs=[places['uw.c.connected.'+t] for t in tags]
        if p.is_file() and r.is_file():
            old=L.read(r)
            if old['sha256']==L.sha(p.read_bytes()) and old['packs']==packs and old['cameraEyeLocal']==eye and old['cameraTargetLocal']==target:continue
        render(name,phase)
    dest=OUT/name;im=Image.new('RGB',(1600,522),(28,30,34));d=ImageDraw.Draw(im)
    for i,p in enumerate(('r4','r5')):
        im.paste(Image.open(dest/(p+'.png')).convert('RGB'),(i*800,42));d.text((15+i*800,14),p.upper()+' | '+name+' | same camera',fill='white')
    im.save(dest/'comparison.png')
    L.dump(dest/'comparison.json',dict(before=L.read(dest/'r4.json'),after=L.read(dest/'r5.json'),comparisonSha256=L.sha((dest/'comparison.png').read_bytes()),scope='matched CPU preview; original scene lamps and actual asset differences; not runtime'))
if __name__=='__main__':
    for name in sys.argv[1:] or SHOTS:pair(name)
