"""Independent on-disk readback against actual pre-bake git objects.
Checks all selected edited GLBs, actual UV2 PNGs, geometry and LOD budgets."""
from pathlib import Path
import hashlib,struct,json,subprocess,io,math
import numpy as np
from PIL import Image
ROOT=Path(__file__).resolve().parents[3]
B=ROOT/'assets-source/world-v4'
def read(p):return json.loads(p.read_text(encoding='utf8'))
def sha(b):return hashlib.sha256(b).hexdigest()
def parse(raw):
    assert raw[:4]==b'glTF' and struct.unpack_from('<II',raw,4)==(2,len(raw))
    p=12;d=None;b=None
    while p<len(raw):
        n,k=struct.unpack_from('<I4s',raw,p);v=raw[p+8:p+8+n]
        if k==b'JSON':d=json.loads(v)
        if k==b'BIN\0':b=v
        p+=8+n
    assert p==len(raw) and d is not None and b is not None
    def acc(k):
        a=d['accessors'][k];v=d['bufferViews'][a['bufferView']]
        dt=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]);n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        start=v.get('byteOffset',0)+a.get('byteOffset',0)
        stride=v.get('byteStride',dt.itemsize*n)
        assert start+(a['count']-1)*stride+dt.itemsize*n<=v.get('byteOffset',0)+v['byteLength']<=len(b)
        return np.ndarray((a['count'],n),dtype=dt,buffer=b,offset=start,strides=(stride,dt.itemsize)).copy()
    pr=d['meshes'][0]['primitives'][0];at=pr['attributes'];pos=acc(at['POSITION'])
    ix=acc(pr['indices']).reshape(-1,3) if 'indices' in pr else np.arange(len(pos)).reshape(-1,3)
    tri=pos[ix]
    return d,b,pr,acc,tri
d=read(B/'review-d-r5/material-bake.json');integrity=read(B/'review-d-r3/integrity.json')
textures={x['uri']:x for x in d['textures']};assert len(textures)==5
for uri,r in textures.items():
    p=ROOT/'public'/uri.lstrip('/');assert sha(p.read_bytes())==r['sha256'] and p.stat().st_size==r['bytes']
    assert Image.open(p).size==(128,128)
    assert integrity['externalTextureFiles'][uri]['sha256']==r['sha256']
totals={0:[0,0],1:[0,0],2:[0,0]};samples=0;lights=0;ao=0;cloud=0
def embedded(j,b,index):
    r=j['images'][j['textures'][index]['source']];v=j['bufferViews'][r['bufferView']]
    a=v.get('byteOffset',0);return b[a:a+v['byteLength']]
for r in d['assets']:
    p=ROOT/'public'/r['uri'].lstrip('/');raw=p.read_bytes()
    old=subprocess.check_output(['git','show','d021eaf8d:'+p.relative_to(ROOT).as_posix()],cwd=ROOT)
    a,_,_,_,t0=parse(old);j,b,pr,acc,t=parse(raw)
    assert np.array_equal(t,t0),(p,'geometry')
    assert sha(np.ascontiguousarray(t,dtype='<f4').tobytes())==r['triangleSurfaceSha256']
    if r['assetId']=='uw.alien.x04-garden-pillar-sanctuary.r4-raised-island' and r['uri'] not in integrity['visualFiles']:
        # R5 close selects the new gated island only. Historical baked body
        # remains byte-identical and must not be counted as mounted again.
        current=read(B/'alien/x04-garden-pillar-sanctuary/index.json')
        assert current['r4GlideCandidate']['retiredAsset']==r['assetId']
        old_integrity=json.loads(subprocess.check_output(['git','show','7cea2be80:assets-source/world-v4/review-d-r3/integrity.json'],cwd=ROOT))
        assert old_integrity['visualFiles'][r['uri']]['sha256']==sha(raw)
    else:assert integrity['visualFiles'][r['uri']]['sha256']==sha(raw)
    m=j['materials'][pr['material']];at=pr['attributes'];assert len(t)==r['triangleCount']
    totals[r['lod']][0]+=len(old);totals[r['lod']][1]+=len(raw)
    if 'cloudfall' in r['assetId']:
        assert m['alphaMode']=='BLEND' and np.any(acc(at['COLOR_0'])[:,3]<255);cloud+=1;continue
    uv=acc(at['TEXCOORD_0']);assert np.isfinite(uv).all()
    image=j['images'][j['textures'][m['pbrMetallicRoughness']['baseColorTexture']['index']]['source']]
    tile=(p.parent/image['uri']).resolve()
    key='/'+tile.relative_to((ROOT/'public').resolve()).as_posix()
    assert key in textures and sha(tile.read_bytes())==textures[key]['sha256']
    if r['atlasSize']:
        assert m['occlusionTexture']['texCoord']==1 and 'TEXCOORD_1' in at
        v=acc(at['TEXCOORD_1']);assert np.isfinite(v).all() and v.min()>0 and v.max()<1
        img=embedded(j,b,m['occlusionTexture']['index'])
        assert sha(img)==r['occlusionAtlasSha256'] and len(img)==r['atlasBytes']
        q=np.asarray(Image.open(io.BytesIO(img)));assert q.shape==(r['atlasSize'],r['atlasSize'],3)
        pix=np.minimum(q.shape[0]-1,(v*q.shape[0]).astype(int));c=q[pix[:,1],pix[:,0],0]
        assert c.min()>0 and c.max()<=255 and len(np.unique(c))>1
        ao+=1;samples+=r['aoSamples']
        if 'fixedLightEmissionSha256' in r:
            assert m['emissiveTexture']['texCoord']==1 and m['emissiveFactor']==[1,1,1]
            img=embedded(j,b,m['emissiveTexture']['index']);assert sha(img)==r['fixedLightEmissionSha256']
            q=np.asarray(Image.open(io.BytesIO(img)));assert q.shape==(r['atlasSize'],r['atlasSize'],3) and q.max()>0
            assert q.max()<=145 # 0.28 linear max, conservative sRGB bound
            lights+=1
    else:
        assert 'TEXCOORD_1' not in at and 'occlusionTexture' not in m and 'emissiveTexture' not in m
        assert r['newVertexCount']==r['oldVertexCount']
assert ao==d['nearAOCount']==27 and samples==d['actualAOVisibilityRays'] and lights==d['fixedLightEmissionCount']==5 and cloud==2
for k,v in totals.items():print('LOD',k,'before/after',v,flush=True)
print('PASS',len(d['assets']),'exact GLB surface hashes,',ao,'AO charts,',lights,'fixed-light textures,',samples,'visibility rays,',len(textures),'shared external tiles;',cloud,'transparent cloudfall LODs',flush=True)
