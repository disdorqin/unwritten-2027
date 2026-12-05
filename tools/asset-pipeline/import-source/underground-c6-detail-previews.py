"""Actual local R5 versus C6 detail CPU renders. No live host."""
from pathlib import Path
import importlib.util,sys,copy
import numpy as np
from PIL import Image,ImageDraw
s=importlib.util.spec_from_file_location('p',Path(__file__).with_name('underground-r5-previews.py'));P=importlib.util.module_from_spec(s);s.loader.exec_module(P)
L=P.L;bpy=L.bpy;ROOT=P.ROOT;D=ROOT/'c6-pre/details'
SHOTS={'warehouse':([14.5,24,1.65],[8,20.7,1.65]),'upper-wall':([15,17.6,4.65],[19,20.6,4.2]),'ship':([45.8,25,1.65],[44.9,32,2.8])}
def render(kind,phase):
    d=D/kind;a=L.read(d/'addition.json');m=L.read(ROOT/'scale-r2'/(a['group']+'-r5')/'assembly.json')
    c=next(c for c in m['chunks'] if c['chunkId']==a['chunkId'])
    p=next(p for p in m['placements'] if p['chunkId']==a['chunkId'])
    off=np.array(p.get('offsetENH',p.get('localOffset')),float)
    manifest=copy.deepcopy(dict(assets=c['assets']+(a['assets'] if phase=='after' else []),instances=c['instances']+(a['instances'] if phase=='after' else [])))
    for i in manifest['instances']:i['transform']['position']=(np.array(i['transform']['position'])-off).tolist()
    rec=L.read(L.SRC/p['pack']/'recipe.json');lamps=rec['lamps']
    # Match actual old fixture light and identical preview fill.
    syn='c6-preview-'+kind+'-'+phase
    paths={L.PUBLIC/'native-fusion'/syn/(syn+'.chunk.json'):manifest,L.SRC/syn/'recipe.json':{'lamps':lamps}}
    original=L.read
    try:
        L.read=lambda p:paths[p] if p in paths else original(p)
        sc,_,_,_,objects=L.assemble(syn)
    finally:L.read=original
    eye,target=SHOTS[kind]
    sc.cycles.samples=8;sc.render.resolution_x=800;sc.render.resolution_y=480
    L.camera(sc,eye,target);L.point(sc,'fixed-preview-eye',[eye[0],eye[1],eye[2]+.35],240,(.82,.87,1),.5)
    for t in (.33,.67):
        p=np.array(eye)*(1-t)+np.array(target)*t;p[2]+=1.8
        L.point(sc,'fixed-preview-fill-'+str(t),p.tolist(),380,(.82,.78,.64),.65)
    path=d/(phase+'.png');sc.render.filepath=str(path);bpy.ops.render.render(write_still=True)
    im=np.array(Image.open(path));assert im.std()>3
    L.dump(d/(phase+'.json'),dict(candidateOnly=True,scope='actual CPU GLB preview, not live game',phase=phase,cameraEyeLocal=eye,cameraTargetLocal=target,sha256=L.sha(path.read_bytes()),actualImportedMeshes=len(objects),mean=float(im.mean()),std=float(im.std())))
    print('C6_RENDER',kind,phase,len(objects),flush=True)
def pair(k):
    for phase in ('before','after'):render(k,phase)
    d=D/k;im=Image.new('RGB',(1600,522),(28,30,34));dr=ImageDraw.Draw(im)
    for i,phase in enumerate(('before','after')):
        im.paste(Image.open(d/(phase+'.png')).convert('RGB'),(i*800,42));dr.text((15+i*800,14),phase+' / '+k+' / same camera',fill='white')
    im.save(d/'comparison.png');L.dump(d/'comparison.json',dict(before=L.read(d/'before.json'),after=L.read(d/'after.json'),sha256=L.sha((d/'comparison.png').read_bytes())))
if __name__=='__main__':
    for k in sys.argv[1:] or SHOTS:pair(k)
