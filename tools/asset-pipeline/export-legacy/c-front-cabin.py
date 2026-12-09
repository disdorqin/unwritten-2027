"""Rebuild the original front cabin V only; no new timetable, collision or board grant."""
from pathlib import Path
import json, struct, hashlib, sys
from copy import deepcopy
source=Path('assets-source/world-v4/legacy/runtime/Scene_d-r30-front-cable-facilities.glb')
b=source.read_bytes()
assert hashlib.sha256(b).hexdigest()=='a312d5ae35b7741bb46a2832655cf3f904e92163078610a7e0d813ca98a13a24'
n=struct.unpack_from('<I',b,12)[0]; doc=json.loads(b[20:20+n]); buf=b[28+n:]; batch=doc['nodes'][7]
assert doc['nodes'][6]['name']=='d-r30-cable-cabin-1' and doc['nodes'][6]['children']==[7]
primitive=doc['meshes'][batch['mesh']]['primitives'][0]
def acc(i):
 a=doc['accessors'][i];v=doc['bufferViews'][a['bufferView']]; c={5126:'f',5123:'H',5121:'B'}[a['componentType']]; n={'SCALAR':1,'VEC3':3,'VEC4':4}[a['type']]
 return [struct.unpack_from('<'+c*n,buf,v.get('byteOffset',0)+a.get('byteOffset',0)+j*v.get('byteStride',struct.calcsize('<'+c)*n)) for j in range(a['count'])]
base=acc(primitive['attributes']['POSITION']); norm=acc(primitive['attributes']['NORMAL']); idx=[r[0] for r in acc(primitive['indices'])]; groups=batch['extensions']['EXT_mesh_gpu_instancing']['attributes']
other=doc['nodes'][9]['extensions']['EXT_mesh_gpu_instancing']['attributes']; assert all(acc(v)==acc(other[k]) for k,v in groups.items())
position=[];normal=[];color=[];indices=[]
for t,q,s,c in zip(*(acc(groups[k]) for k in ('TRANSLATION','ROTATION','SCALE','_COLOR_0'))):
 assert q==(0,0,0,1) and all(x>0 for x in s); off=len(position)
 position += [tuple(t[j]+s[j]*v[j] for j in range(3)) for v in base]
 for v in norm:
  d=[v[j]/s[j] for j in range(3)];l=sum(x*x for x in d)**.5;normal.append(tuple(x/l for x in d))
 color += [c]*len(base);indices += [(off+i,) for i in idx]
assert len(position)==21*len(base)
out={'asset':{'version':'2.0'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0,'name':'original-front-cabin'}],'meshes':[{'primitives':[{'attributes':{'POSITION':0,'NORMAL':1,'COLOR_0':2},'indices':3,'material':0}]}],'materials':[deepcopy(doc['materials'][primitive['material']])],'accessors':[],'bufferViews':[]}
data=bytearray()
for i,(rows,fmt) in enumerate(((position,'fff'),(normal,'fff'),(color,'fff'),(indices,'H'))):
 raw=b''.join(struct.pack('<'+fmt,*r) for r in rows);v={'buffer':0,'byteOffset':len(data),'byteLength':len(raw)};out['bufferViews'].append(v)
 a={'bufferView':i,'componentType':5123 if i==3 else 5126,'count':len(rows),'type':'SCALAR' if i==3 else 'VEC3'}
 if i==0:a.update(min=list(map(min,zip(*rows))),max=list(map(max,zip(*rows))))
 out['accessors'].append(a);data.extend(raw);data.extend(b'\x00'*((-len(data))%4))
out['buffers']=[{'byteLength':len(data)}]; j=json.dumps(out,separators=(',',':')).encode(); j+=b' '*((-len(j))%4)
glb=struct.pack('<4sIII4s',b'glTF',2,28+len(j)+len(data),len(j),b'JSON')+j+struct.pack('<I4s',len(data),b'BIN\0')+data
p=Path('public/models/world-v4/legacy/original-front-cabin-r1/cabin.glb')
if '--write' in sys.argv:p.write_bytes(glb)
else:assert p.read_bytes()==glb
print(len(glb),hashlib.sha256(glb).hexdigest())
