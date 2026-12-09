"""D-only deterministic offline asset packing; uses A v1 schema, not a loader."""
from pathlib import Path
from copy import deepcopy
import math,json,hashlib,itertools
import numpy as np
import trimesh
ROOT=Path(__file__).resolve().parents[3]
BASE=ROOT/'assets-source/world-v4'
PUBLIC=ROOT/'public'
def load(p):return json.loads(p.read_text(encoding='utf8'))
def dump(p,d):p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2,allow_nan=False)+'\n',encoding='utf8')
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def pc(p):return np.asarray(p)[...,[0,2,1]]*[1,1,-1]
def enh(p):return np.asarray(p)[...,[0,2,1]]*[1,-1,1]
def yawq(a):return [0,math.sin(a/2),0,math.cos(a/2)]
def rot(p,a):
    e,n,h=p;return np.array([e*math.cos(a)-n*math.sin(a),e*math.sin(a)+n*math.cos(a),h])
def aabb(b,p,yaw,scale=(1,1,1)):
    v=np.array([rot(np.array(x)*scale,yaw)+p for x in itertools.product(*zip(b['min'],b['max']))])
    return {'min':v.min(0).tolist(),'max':v.max(0).tolist()}
class Mesh:
    def __init__(self):self.v=[];self.f=[];self.c=[];self.boxes=[]
    def face(self,pts,c):
        j=len(self.v);self.v.extend(pc(pts).tolist())
        for i in range(1,len(pts)-1):self.f.append([j,j+i,j+i+1]);self.c.append(c)
    def mesh(self,m,c):
        j=len(self.v);self.v.extend(m.vertices.tolist());self.f.extend((m.faces+j).tolist());self.c.extend([c]*len(m.faces))
    def box(self,p,size,c,yaw=0,obstacle=True):
        m=trimesh.creation.box(extents=np.asarray(size)[[0,2,1]])
        m.apply_transform(trimesh.transformations.rotation_matrix(yaw,[0,1,0]));m.apply_translation(pc(p));self.mesh(m,c)
        if obstacle:self.boxes.append({'centerENH':list(p),'sizeENH':list(size),'yawRadians':yaw})
    def beam(self,a,b,w,h,c,obstacle=False):
        a,b=pc(a),pc(b);d=b-a;L=np.linalg.norm(d)
        if L<1e-8:return
        m=trimesh.creation.box(extents=[w,h,L]);m.apply_transform(trimesh.geometry.align_vectors([0,0,1],d/L));m.apply_translation((a+b)/2);self.mesh(m,c)
    def export(self,p):
        assert self.f,p
        p.parent.mkdir(parents=True,exist_ok=True)
        m=trimesh.Trimesh(vertices=self.v,faces=self.f,face_colors=self.c,process=False)
        p.write_bytes(trimesh.Scene(m).export(file_type='glb'))
        return {'uri':'/'+p.relative_to(PUBLIC).as_posix(),'sha256':sha(p),'bytes':p.stat().st_size,'triangles':len(m.faces),'primitives':1,'bounds':{'min':enh(m.vertices).min(0).tolist(),'max':enh(m.vertices).max(0).tolist()}}
class Pack:
    def __init__(self,group,name,domain):
        self.group=group;self.name=name;self.domain=domain
        self.src=BASE/group/name;self.pub=PUBLIC/'models/world-v4'/group/name
        self.src.mkdir(parents=True,exist_ok=True);self.pub.mkdir(parents=True,exist_ok=True)
        self.assets={};self.cells={};self.stats={};self.placed=[];self.objects=[]
    def reuse(self,assets):
        for a in assets:
            if a['assetId'] in self.assets:assert self.assets[a['assetId']]==a
            self.assets[a['assetId']]=a
    def register(self,key,records,collision,support=False,kind='fixed-static',source='D authored',license='Project-authored',revision=None,anchors=(),family=None):
        id='uw.'+self.group+'.'+self.name+'.'+key
        cp=self.src/(key+'.support.json');dump(cp,collision)
        self.assets[id]={'schemaVersion':1,'assetId':id,'owner':'D','revision':hashlib.sha256(''.join(r['sha256'] for r in records).encode()).hexdigest()[:16],
        'kind':kind,'source':{'path':source,'licenseId':license,'sourceRevision':revision or self.name},
        'visual':{'lods':[{'level':i,'uri':r['uri']} for i,r in enumerate(records)],'bounds':records[0]['bounds'],'materialFamily':family or self.group},
        'collision':{'uri':cp.relative_to(ROOT).as_posix(),'supportRequired':support},'anchors':list(anchors),'dependencies':[]}
        self.stats[id]=records;return id
    def make(self,key,near,far,collision,support=False,**kw):
        records=[near.export(self.pub/(key+'-lod0.glb'))]
        if far is not None:records.append(far.export(self.pub/(key+'-lod1.glb')))
        return self.register(key,records,collision,support,**kw)
    def place(self,id,name,p,yaw=0,scale=(1,1,1),state=None,cell=None):
        p=list(map(float,p));scale=list(map(float,scale))
        if cell is None:cell=(math.floor(p[0]/64),math.floor(p[1]/64),0)
        chunk=self.name+'-'+ '-'.join(str(x) for x in cell)
        x={'instanceId':name,'assetId':id,'domainId':self.domain,'chunkId':chunk,'transform':{'position':p,'rotation':yawq(yaw),'scale':scale}}
        if state:x['stateBinding']=state
        self.cells.setdefault(chunk,[]).append(x);self.placed.append(x)
        return x
    def finish(self,meta):
        chunks=[];all_ids=set()
        for chunk,items in sorted(self.cells.items()):
            ids={x['assetId'] for x in items}
            while True:
                d={k for a in ids for k in self.assets[a]['dependencies']}-ids
                if not d:break
                ids|=d
            bounds=[]
            for x in items:
                t=x['transform'];q=t['rotation'];a=self.assets[x['assetId']];b=aabb(a['visual']['bounds'],t['position'],2*math.atan2(q[1],q[3]),t['scale']);b['min']=np.minimum(b['min'],t['position']).tolist();b['max']=np.maximum(b['max'],t['position']).tolist();bounds.append(b)
                assert x['instanceId'] not in all_ids,x['instanceId'];all_ids.add(x['instanceId'])
            name=chunk+'.chunk.json';chunks.append(name)
            dump(self.src/name,{'schemaVersion':1,'chunkId':chunk,'domainId':self.domain,'bounds':{'min':np.min([b['min'] for b in bounds],0).tolist(),'max':np.max([b['max'] for b in bounds],0).tolist()},'assets':[self.assets[i] for i in sorted(ids)],'instances':items})
        meta.update(schemaVersion=1,domainId=self.domain,chunks=chunks,instanceCount=len(self.placed),uniqueAssets=len({i['assetId'] for i in self.placed}),assetStats='asset-stats.json',state='offline candidate; no network/domain registration or runtime permission')
        dump(self.src/'index.json',meta);dump(self.src/'asset-stats.json',self.stats)
        # V/S/P/N content-side dependencies, not runtime cache implementation.
        keys=sorted(self.cells)
        residency=[]
        for k in keys:
            items=self.cells[k];ids={i['assetId'] for i in items};a=[self.assets[x] for x in ids]
            b=load(self.src/(k+'.chunk.json'))['bounds'];lo=np.array(b['min']);hi=np.array(b['max'])
            neighbors=[]
            for q in keys:
                if q==k:continue
                other=load(self.src/(q+'.chunk.json'))['bounds']
                if np.all(np.array(other['max'])>=lo-[64,64,8]) and np.all(np.array(other['min'])<=hi+[64,64,8]):neighbors.append(q)
            residency.append({'chunkId':k,'V':sorted(ids),'S':sorted({x['collision']['uri'] for x in a}), 'P':neighbors,'N':'unbound','nearUniqueBytes':sum((PUBLIC/x['visual']['lods'][0]['uri'].lstrip('/')).stat().st_size for x in a),'farUniqueBytes':sum((PUBLIC/x['visual']['lods'][-1]['uri'].lstrip('/')).stat().st_size for x in a)})
        dump(self.src/'residency.json',{'current':'entered cell and required support','predicted':'neighbor cell dependencies','sharedBy':'assetId/revision + URI','fallback':'LOD0 when no authored distant mesh','cells':residency})
        print(self.name,len(chunks),'chunks',len(self.placed),'instances',len(self.stats),'new prototypes',flush=True)
def import_record(r,bounds=None):
    p=PUBLIC/r['uri'].lstrip('/');assert p.is_file() and sha(p)==r['sha256'],r['id']
    return {'uri':r['uri'],'sha256':r['sha256'],'bytes':p.stat().st_size,'triangles':r['triangles'],'bounds':bounds or r['boundsENH']}
