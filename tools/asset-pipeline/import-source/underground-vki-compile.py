"""Texture-bind original VKI GLBs without rewriting their triangle buffers.
Shared image URLs keep repeated assets light; every sidecar is separate.
Offline C production only. Original output remains in the evidence cache.
"""
from pathlib import Path
import json,struct,hashlib,copy,math
from PIL import Image
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
SRC=ROOT/'assets-source/world-v4/underground/native-vki'
PUBLIC=ROOT/'public/models/world-v4/underground'
REF='80e0952f6f2b52dcf292c7fbd32fc2be85f9eb01'
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return json.loads(p.read_text(encoding='utf8'))
def dump(p,d):
    p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
def parse_glb(data):
    assert data[:4]==b'glTF' and struct.unpack_from('<II',data,4)==(2,len(data))
    n,kind=struct.unpack_from('<I4s',data,12);assert kind==b'JSON'
    j=json.loads(data[20:20+n]);tail=data[20+n:]
    assert tail[4:8]==b'BIN\0';return j,tail
def pack_glb(j,tail):
    d=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode();d+=b' '*((-len(d))%4)
    return struct.pack('<4sII',b'glTF',2,20+len(d)+len(tail))+struct.pack('<I4s',len(d),b'JSON')+d+tail
INDEX=read(SRC/'index.json')
TEX=read(SRC/'texture-index.json')
SETS={x['prefix']:x for x in TEX['sets']}
SPECS=INDEX['materialBindings']
for name in ('Wood','Hewn','Planks'):
    SPECS['M_VK_'+name]=dict(tex='T_VK_Wood',tint=(1.,1.,1.),nstr=1.)
# Maps for local C shells (their original UVs use metre units).
SHELLS={
 'rock':('T_VKI_CaveRock',1.5), 'stone':('T_VKI_StoneBlockIn',1.5),
 'floor':('T_VKI_CaveFloor',3.),'wood':('T_VK_Wood',1.6),'beam':('T_VK_Wood',1.6),
}
DWARF_SHELLS={**SHELLS,'stone':('T_VKI_DwarfIn',1.5),'floor':('T_VKI_DwarfFlag',3.)}
def tex_bind(data,shell=None):
    j,tail=parse_glb(data)
    j.setdefault('images',[]);j.setdefault('textures',[]);j.setdefault('samplers',[])
    sampler=len(j['samplers']);j['samplers'].append(dict(wrapS=10497,wrapT=10497,minFilter=9987,magFilter=9729))
    urls={};bindings=[]
    def get(prefix,role):
        key=(prefix,role)
        if key not in urls:
            file=SETS[prefix]['maps'][role]['uri']
            j['images'].append(dict(uri='../native-materials/'+file))
            j['textures'].append(dict(source=len(j['images'])-1,sampler=sampler))
            urls[key]=len(j['textures'])-1
        return dict(index=urls[key])
    for mat in j.get('materials',[]):
        name=mat['name'];spec=SPECS.get(name,{});prefix=spec.get('tex');tile=None
        if shell and name.startswith('uw-underground-'):
            k=name.removeprefix('uw-underground-')
            if k in shell:prefix,tile=shell[k];spec={}
        if prefix in SETS:
            p=mat.setdefault('pbrMetallicRoughness',{})
            tint=spec.get('tint',(1.,1.,1.))
            p['baseColorFactor']=[*[max(0.,min(1.,float(x))) for x in tint],1.]
            p['metallicFactor']=0.;p['roughnessFactor']=1.
            p['baseColorTexture']=get(prefix,'BC');p['metallicRoughnessTexture']=get(prefix,'R')
            mat['normalTexture']={**get(prefix,'N'),'scale':spec.get('nstr',1.)}
            if tile:
                for t in (p['baseColorTexture'],p['metallicRoughnessTexture'],mat['normalTexture']):
                    t['extensions']={'KHR_texture_transform':{'scale':[1/tile,1/tile]}}
                if 'KHR_texture_transform' not in j.setdefault('extensionsUsed',[]):j['extensionsUsed'].append('KHR_texture_transform')
            bindings.append(dict(material=name,textureSet=prefix,tileMeters=tile))
        elif name=='uw-underground-glass':
            p=mat.setdefault('pbrMetallicRoughness',{})
            p.update(baseColorFactor=[.38,.55,.61,.28],roughnessFactor=.18,metallicFactor=0.)
            mat['alphaMode']='BLEND';mat['doubleSided']=True
        elif name=='uw-underground-water':
            p=mat.setdefault('pbrMetallicRoughness',{})
            p.update(baseColorFactor=[.14,.35,.43,.83],roughnessFactor=.20,metallicFactor=0.)
            mat['alphaMode']='BLEND';mat['doubleSided']=True
            # Shared real rock normal map at shallow strength is a static
            # visual candidate only; animation requires the A-owned shader.
            mat['normalTexture']={**get('T_VKI_CaveRock','N'),'scale':.15,'extensions':{'KHR_texture_transform':{'scale':[.55,.55]}}}
            if 'KHR_texture_transform' not in j.setdefault('extensionsUsed',[]):j['extensionsUsed'].append('KHR_texture_transform')
        elif name in ('M_VKI_GlowIn','M_VK_MushGlow'):
            mat['emissiveFactor']=[.52,.34,.10] if name=='M_VKI_GlowIn' else [.14,.46,.38]
        elif name in ('M_VKI_WaterFall','M_VKI_Foam'):
            p=mat.setdefault('pbrMetallicRoughness',{})
            p['baseColorFactor']=[.35,.52,.58,.82] if name=='M_VKI_WaterFall' else [.68,.77,.78,.92]
            p['roughnessFactor']=.28;mat['alphaMode']='BLEND';mat['doubleSided']=True
    return pack_glb(j,tail),bindings
def box(lo,hi):
    # A d4eea5d4 sidecars use local render XYZ, not ENH.
    return dict(min=[lo[0],lo[2],-hi[1]],max=[hi[0],hi[2],-lo[1]])
def local_colliders(a):
    name=a['id'];meta=a['metadata'];lo,hi=a['boundsENH']
    if name.startswith('SM_VKI_Overlay_'):
        if name.endswith('_End'):
            # Source bumper is above normal rail tops, separate from floor.
            return [([-.56,.36,.12],[.57,.71,.40])]
        return []
    if meta.get('vki_nav')=='none':
        return []
    if 'Mine_Set' in name:
        cs=json.loads(meta['vki_collider'])
        bounds=[([c[i]-c[i+3]/2 for i in range(3)],[c[i]+c[i+3]/2 for i in range(3)]) for c in cs]
        bounds.append(([-1.5,-.13,2.30],[1.5,.13,2.61]));return bounds
    if 'DoorWide' in name:
        return [([0.,-.31,0.],[.60,.31,3.]),([2.40,-.31,0.],[3.,.31,3.]),([.60,-.31,2.25],[2.40,.31,3.])]
    if 'Adit' in name or 'Shaft' in name:
        # Retain the original piece's detailed authored metadata for later
        # seam work. Neither asset is placed by this offline fusion batch.
        cs=json.loads(meta['vki_collider'])
        return [([c[i]-c[i+3]/2 for i in range(3)],[c[i]+c[i+3]/2 for i in range(3)]) for c in cs if c[2]>-4]
    return [(lo,hi)]
def main():
    out=PUBLIC/'native-vki/compiled';out.mkdir(parents=True,exist_ok=True)
    report=[];assets=[];seen=set()
    for t in TEX['sets']:
        for role,m in t['maps'].items():
            p=PUBLIC/'native-materials'/m['uri'];data=p.read_bytes()
            assert sha(data)==m['sha256'];v=np.array(Image.open(p))
            assert v.shape[:2]==(512,512) and v.std()>1,(p,v.std())
    for a in INDEX['assets']:
        raw=(ROOT/INDEX['rawCache']/a['file']).read_bytes()
        assert sha(raw)==a['sha256']
        data,mats=tex_bind(raw);key=sha(data)
        _,b0=parse_glb(raw);_,b1=parse_glb(data);assert b0==b1
        stem=a['file'].removesuffix('.glb')
        # Native compiled directory is one level deeper than the C shells;
        # keep shared image URIs relative to the actual GLB URL.
        j,tail=parse_glb(data)
        for im in j.get('images',[]):
            if im.get('uri','').startswith('../native-materials/'):im['uri']='../'+im['uri']
        data=pack_glb(j,tail);key=sha(data)
        file=f'{stem}-{key[:12]}.glb';p=out/file
        if not p.exists():p.write_bytes(data)
        scene=trimesh.load(p,force='scene',process=False);mesh=scene.to_mesh()
        assert len(mesh.faces)==a['triangles'],(a['id'],len(mesh.faces),a['triangles'])
        assert np.isfinite(mesh.vertices).all()
        actual=np.array([mesh.vertices[:,0],-mesh.vertices[:,2],mesh.vertices[:,1]]).T
        assert np.allclose([actual.min(0),actual.max(0)],a['boundsENH'],atol=1e-4)
        aid='uw.c.native-vki.'+stem.replace('_','-');assert aid not in seen;seen.add(aid)
        coll=local_colliders(a)
        cname=stem+'.collider.json'
        dump(out/cname,dict(schemaVersion=1,assetId=aid,source='VKI original geometry and independent conservative blockers; no new support',floors=[],colliders=[box(lo,hi) for lo,hi in coll]))
        uri='/models/world-v4/underground/native-vki/compiled/'+file
        assets.append(dict(schemaVersion=1,assetId=aid,owner='C',revision=key[:16],kind='repeated-static',source=dict(path='assets-source/world-v4/underground/native-vki/index.json#'+a['id'],licenseId='CC0-1.0',sourceRevision=REF),visual=dict(lods=[dict(level=0,uri=uri),dict(level=1,uri=uri)],materialFamily='uw-vki-native',bounds=dict(min=a['boundsENH'][0],max=a['boundsENH'][1])),collision=dict(uri='/models/world-v4/underground/native-vki/compiled/'+cname,supportRequired=False),anchors=[],dependencies=[]))
        report.append(dict(assetId=aid,sourceId=a['id'],rawSha256=a['sha256'],sha256=key,triangles=len(mesh.faces),bytes=len(data),textures=mats,blockersENH=coll))
    dump(SRC/'compiled-catalog.json',dict(schemaVersion=1,sourceRevision=REF,assets=assets,report=report,scope='unmounted reusable prototypes; no floor authority; LOD1 shares exact low-poly source geometry'))
    print('native prototypes',len(assets),'triangles',sum(x['triangles'] for x in report),'bytes',sum(x['bytes'] for x in report),'textured',sum(bool(x['textures']) for x in report))
if __name__=='__main__':main()
