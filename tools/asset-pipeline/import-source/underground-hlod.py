"""Actual static room HLOD: merge placed triangles by exact material/attribute set.
No engine, no dynamic leaf/cage/water merging, no collision or authority changes.
Content-hash incremental cache. All near assets stay available unchanged.
"""
from pathlib import Path
import json,struct,hashlib,math,copy,os,collections
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
PUBLIC=ROOT/'public/models/world-v4/underground'
SRC=ROOT/'assets-source/world-v4/underground'
IN=PUBLIC/'native-fusion';OUT=PUBLIC/'hlod'
RECEIPTS=SRC/'hlod'
def sha(b):return hashlib.sha256(b).hexdigest()
def read(p):return json.loads(p.read_text(encoding='utf8'))
def dump(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,indent=2,ensure_ascii=False)+'\n',encoding='utf8')
def parse(p):
    b=p.read_bytes();n=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+n]);return j,b[28+n:]
def pack(j,b):
    j['buffers']=[dict(byteLength=len(b))];d=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode();d+=b' '*((-len(d))%4)
    b+=b'\0'*((-len(b))%4);return struct.pack('<4sII',b'glTF',2,28+len(d)+len(b))+struct.pack('<I4s',len(d),b'JSON')+d+struct.pack('<I4s',len(b),b'BIN\0')+b
def arr(j,b,idx,indices=False):
    a=j['accessors'][idx];v=j['bufferViews'][a['bufferView']];n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
    dt=np.dtype({5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']])
    assert v.get('buffer',0)==0 and 'sparse' not in a
    offset=v.get('byteOffset',0)+a.get('byteOffset',0)
    result=np.ndarray((a['count'],n),dtype=dt,buffer=b,offset=offset,strides=(v.get('byteStride',n*dt.itemsize),dt.itemsize)).copy()
    if indices:return result.astype(np.uint32).ravel()
    if a.get('normalized'):
        info=np.iinfo(dt);result=np.clip(result.astype(np.float64)/info.max,-1,1)
    return result.astype(np.float32)
def path_for(u):return ROOT/'public'/u.lstrip('/')
def transform(t):
    q=t['rotation'];s=t['scale'];e,n,h=t['position'];axis=[math.sqrt(.5),-math.sqrt(.5),0,0]
    y=trimesh.transformations.quaternion_multiply(axis,[q[3],q[0],q[1],q[2]])
    y=trimesh.transformations.quaternion_multiply(y,[axis[0],-axis[1],0,0])
    mat=trimesh.transformations.quaternion_matrix(y);mat[:3,:3]@=np.diag(s);mat[:3,3]=[e,h,-n]
    return mat
def canon(x):return json.dumps(x,sort_keys=True,separators=(',',':'))
cache={}
def source(a):
    p=path_for(a['visual']['lods'][0]['uri'])
    if p not in cache:
        j,b=parse(p)
        # C's emitted native and shell assets are single identity-root mesh
        # nodes. Refuse unsupported hierarchies/animations rather than
        # silently misplacing a donor object.
        assert not j.get('animations') and not j.get('skins')
        for n in j['nodes']:
            assert not n.get('children') and not any(k in n for k in ('translation','scale','rotation','matrix')),(p,n)
        cache[p]=(j,b)
    return p,*cache[p]
def merge(items,dst):
    j={'asset':{'version':'2.0','generator':'C offline exact room HLOD'},'scenes':[{'nodes':[0]}],'scene':0,'nodes':[{'mesh':0}],'meshes':[{'primitives':[]}],'materials':[],'accessors':[],'bufferViews':[],'images':[],'textures':[],'samplers':[]}
    blob=bytearray();maps={k:{} for k in ('images','textures','samplers','materials')};groups=collections.defaultdict(list)
    ext=set();before=0;tris=0;low=np.full(3,np.inf);high=np.full(3,-np.inf)
    def intern(key,obj):
        token=canon(obj)
        if token not in maps[key]:maps[key][token]=len(j[key]);j[key].append(obj)
        return maps[key][token]
    for a,inst in items:
        path,d,b=source(a)
        mat=transform(inst['transform'])
        matrix=mat[:3,:3];normal_matrix=np.linalg.inv(matrix).T
        ext.update(d.get('extensionsUsed',[]))
        def image(i):
            v=copy.deepcopy(d['images'][i]);assert 'uri' in v and 'bufferView' not in v
            absolute=(path.parent/v['uri']).resolve();assert absolute.is_file() and PUBLIC in absolute.parents
            v['uri']=os.path.relpath(absolute,dst.parent).replace('\\','/')
            return intern('images',v)
        def texture(i):
            v=copy.deepcopy(d['textures'][i]);v['source']=image(v['source'])
            if 'sampler' in v:v['sampler']=intern('samplers',d['samplers'][v['sampler']])
            return intern('textures',v)
        def material(i):
            v=copy.deepcopy(d['materials'][i]);assert v.get('alphaMode','OPAQUE')!='BLEND'
            def fix(d):
                for k,x in d.items():
                    if isinstance(x,dict):
                        if k.endswith('Texture') and 'index' in x:x['index']=texture(x['index'])
                        fix(x)
            fix(v);return intern('materials',v)
        for node in d['nodes']:
            if 'mesh' not in node:continue
            for p in d['meshes'][node['mesh']]['primitives']:
                assert p.get('mode',4)==4 and 'targets' not in p
                attrs={k:arr(d,b,v) for k,v in p['attributes'].items()}
                assert 'POSITION' in attrs
                pos=attrs['POSITION'];attrs['POSITION']=(pos@matrix.T+mat[:3,3]).astype(np.float32)
                low=np.minimum(low,attrs['POSITION'].min(0));high=np.maximum(high,attrs['POSITION'].max(0))
                if 'NORMAL' in attrs:
                    norm=attrs['NORMAL']@normal_matrix.T;attrs['NORMAL']=(norm/np.maximum(np.linalg.norm(norm,axis=1)[:,None],1e-9)).astype(np.float32)
                if 'TANGENT' in attrs:
                    tangent=attrs['TANGENT'];xyz=tangent[:,:3]@matrix.T;xyz/=np.maximum(np.linalg.norm(xyz,axis=1)[:,None],1e-9);attrs['TANGENT']=np.column_stack([xyz,tangent[:,3]]).astype(np.float32)
                idx=arr(d,b,p['indices'],True) if 'indices' in p else np.arange(len(pos),dtype=np.uint32)
                key=(material(p['material']),tuple((k,v.shape[1]) for k,v in sorted(attrs.items())))
                groups[key].append((attrs,idx));before+=1;tris+=len(idx)//3
    def append(a,kind):
        a=np.ascontiguousarray(a)
        start=len(blob);buf=a.tobytes();blob.extend(buf);blob.extend(b'\0'*((-len(blob))%4))
        components=1 if a.ndim==1 else a.shape[1];view={'buffer':0,'byteOffset':start,'byteLength':len(buf),'target':34963 if kind=='indices' else 34962}
        if kind!='indices':view['byteStride']=4*components
        j['bufferViews'].append(view)
        record={'bufferView':len(j['bufferViews'])-1,'componentType':5125 if kind=='indices' else 5126,'count':len(a),'type':'SCALAR' if components==1 else 'VEC'+str(components)}
        if kind=='POSITION':record.update(min=a.min(0).tolist(),max=a.max(0).tolist())
        if kind=='indices':record.update(min=[int(a.min())],max=[int(a.max())])
        j['accessors'].append(record);return len(j['accessors'])-1
    for (mat,signature),items in groups.items():
        attrs={k:[] for k,n in signature};indices=[];base=0
        for v,idx in items:
            for k in attrs:attrs[k].append(v[k])
            indices.append(idx+base);base+=len(v['POSITION'])
        a={k:append(np.concatenate(v,axis=0).astype('<f4'),k) for k,v in attrs.items()}
        index=append(np.concatenate(indices).astype('<u4'),'indices')
        j['meshes'][0]['primitives'].append(dict(attributes=a,indices=index,material=mat,mode=4))
    if ext:j['extensionsUsed']=sorted(ext)
    for k in ('images','textures','samplers'):
        if not j[k]:j.pop(k)
    data=pack(j,blob);dst.parent.mkdir(parents=True,exist_ok=True);dst.write_bytes(data)
    # Reopen actual generated GLB and confirm exact triangle count + bounds.
    scene=trimesh.load(dst,force='scene',process=False);mesh=scene.to_mesh()
    assert len(mesh.faces)==tris,(dst,len(mesh.faces),tris)
    assert np.allclose(mesh.bounds,[low,high],atol=1e-4)
    return dict(primitivesBefore=before,primitivesAfter=len(groups),triangles=tris,bytes=len(data),sha256=sha(data),boundsRender=[low.tolist(),high.tolist()])
def main():
    hits=0;misses=0;rows=[]
    for file in sorted(IN.glob('*/*.chunk.json')):
        name=file.parent.name;manifest=read(file);audit=read(SRC/'native-fusion'/name/'audit.json')
        assets={a['assetId']:a for a in manifest['assets']};instances={i['instanceId']:i for i in manifest['instances']}
        for region,ids in audit['regions'].items():
            items=[];excluded=[]
            for iid in ids:
                i=instances[iid];a=assets[i['assetId']]
                if a['kind'] not in ('fixed-static','repeated-static') or any(x in region for x in ('door','gate','water','lava','cage','ferry','locked-core')):
                    excluded.append(iid);continue
                path,d,b=source(a)
                if any(m.get('alphaMode')=='BLEND' for m in d['materials']):
                    excluded.append(iid);continue
                items.append((a,i))
            if len(items)<2:continue
            dst=OUT/name/(region+'.glb');receipt=RECEIPTS/name/(region+'.json')
            hashes=[sha(path_for(a['visual']['lods'][0]['uri']).read_bytes()) for a,i in items]
            deps=sha(canon([sha(Path(__file__).read_bytes()),hashes,[i for a,i in items]]).encode())
            old=read(receipt) if receipt.exists() else {}
            if old.get('dependencyHash')==deps and dst.is_file() and sha(dst.read_bytes())==old['sha256']:
                row=old;hits+=1
            else:
                row=merge(items,dst);row.update(scene=name,region=region,dependencyHash=deps,uri='/'+str(dst.relative_to(ROOT/'public')).replace('\\','/'),replaces=[i['instanceId'] for a,i in items],excluded=excluded,collision='original independent support unchanged; never mount as footing',candidateOnly=True)
                dump(receipt,row);misses+=1
            rows.append(row)
    dump(RECEIPTS/'catalog.json',dict(candidateOnly=True,groups=rows,stats=dict(groups=len(rows),before=sum(x['primitivesBefore'] for x in rows),after=sum(x['primitivesAfter'] for x in rows),triangles=sum(x['triangles'] for x in rows),bytes=sum(x['bytes'] for x in rows)),scope='exact triangle/material HLOD alternative; no runtime swap, no FPS claim'))
    print('HLOD',len(rows),'groups',sum(x['primitivesBefore'] for x in rows),'->',sum(x['primitivesAfter'] for x in rows),'primitives',sum(x['triangles'] for x in rows),'triangles',hits,'hits',misses,'misses',flush=True)
if __name__=='__main__':main()
