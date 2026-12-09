"""Deterministic source GLB revision of the selected expedition berth.
Emits JSON/base64, does not overwrite any source. Change only 3 source
box vertex groups; preserve original colors/indices/other positions."""
from pathlib import Path
import base64,hashlib,json,struct,numpy as np,trimesh
ROOT=Path(__file__).resolve().parents[3];B=ROOT/'assets-source/world-v4/review-d6-pre'
SOURCE='public/models/world-v4/space/fleet-r3/dock-deck-lod0.glb'
URI='/models/world-v4/space/d19-expedition-berth/dock-deck.glb'
AID='uw.space.d19-expedition-berth.dock-deck'
SIDECAR='assets-source/world-v4/space/d19-expedition-berth/dock-deck.support.json'
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return json.loads(p.read_text(encoding='utf8'))
def build():
    proof=read(B/'d19-expedition-berth-survey.json');assert proof['variant']['foldSweep']['certified']
    raw=(ROOT/SOURCE).read_bytes();assert sha(raw)==proof['deckSha256']
    b=bytearray(raw);n=struct.unpack_from('<I',b,12)[0];doc=json.loads(b[20:20+n])
    assert doc['accessors'][0]['count']==792 and doc['accessors'][1]['count']==176
    bin0=20+n+8
    faces=np.frombuffer(b,dtype='<u4',count=792,offset=bin0).reshape(-1,3)
    off=bin0+doc['bufferViews'][1]['byteOffset']
    pos=np.frombuffer(b,dtype='<f4',count=528,offset=off).reshape(-1,3)
    orig=pos.copy();allChanged=set()
    for e in proof['variant']['sourceComponentTransforms']:
        ix=np.unique(faces[e['sourceFaceIndices']]);assert len(ix)==8 and not allChanged.intersection(ix.tolist())
        # No other triangle shares one of the revised box vertices.
        assert np.flatnonzero(np.isin(faces,ix).any(1)).tolist()==e['sourceFaceIndices']
        v=pos[ix][:,[0,2,1]]*[1,-1,1];assert np.allclose(v.min(0),e['sourceBounds']['min'],atol=1e-6) and np.allclose(v.max(0),e['sourceBounds']['max'],atol=1e-6)
        t=e['transformLocalENH'];v=v*np.array(t['scale'])+np.array(t['position'])
        pos[ix]=v[:,[0,2,1]]*[1,1,-1];allChanged.update(ix.tolist())
    assert len(allChanged)==24
    assert np.all(pos[:,[0,1]]==orig[:,[0,1]])
    assert np.flatnonzero((pos!=orig).any(1)).size==12
    assert b[:off]==raw[:off] and b[off+pos.nbytes:]==raw[off+pos.nbytes:]
    mesh=trimesh.load(trimesh.util.wrap_as_stream(bytes(b)),file_type='glb',force='scene',process=False).to_mesh()
    v=np.asarray(mesh.vertices)[:,[0,2,1]]*[1,-1,1]
    # Each original 8-vertex solid is independent. Use decoded actual
    # extrema and verify its 12 triangles rather than rounded geometry.
    boxes=[]
    for i in range(22):
        f=faces[i*12:(i+1)*12];ix=np.unique(f);assert len(ix)==8
        q=pos[ix][:,[0,2,1]]*[1,-1,1];lo=q.min(0);hi=q.max(0)
        assert np.all((abs(q-lo)<1e-7)|(abs(q-hi)<1e-7))
        boxes.append({'min':lo.tolist(),'max':hi.tolist()})
    # Floors and rail blockers classified by actual source shape/color,
    # not by bounding the entire dock or treating paint as collision.
    floors=[x for x in boxes if x['min'][2]<-.4 and abs(x['max'][2])<1e-7]
    guards=[x for x in boxes if x['max'][2]>=1.0]
    paint=[x for x in boxes if x['max'][2]<.08 and x['min'][2]>=0]
    assert len(floors)==4 and len(guards)==16 and len(paint)==2
    assert len(mesh.faces)==264 and len(mesh.vertices)==176
    side={'schemaVersion':2,'assetId':AID,'source':URI,'frame':{'space':'instance-local','axes':'ENH'},'floors':floors,'colliders':guards}
    meta={'assetId':AID,'uri':URI,'sha256':sha(bytes(b)),'bytes':len(b),'sourceUri':'/'+SOURCE.removeprefix('public/'),'sourceSha256':sha(raw),'sidecar':SIDECAR,'boundsENH':{'min':v.min(0).tolist(),'max':v.max(0).tolist()},'triangles':264,'changedVertices':12,'exactFloors':4,'exactGuardBoxes':16,'visualOnlyPaintBoxes':2,'defaultOriginalUnchanged':True,'candidateOnly':True,'mountAllowed':False,'replaceOnly':'port-dock-expedition','lodPolicy':'same small exact GLB all tiers, no geometry swap at distance'}
    return bytes(b),side,meta
if __name__=='__main__':
    b,s,m=build()
    print('D19_BERTH_BINARY '+json.dumps({'base64':base64.b64encode(b).decode(),'sidecar':s,'meta':m}))
