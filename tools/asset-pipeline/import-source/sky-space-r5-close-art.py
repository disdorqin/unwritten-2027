"""Final R5 district-scale accents in existing packages only.
Actual local geometry, two LODs where significant, shared atlas for room
signage, independent support. No old body, terrain, door or runtime edits."""
from sky_space_r2_common import *
from PIL import Image,ImageDraw,ImageFont
import struct,os
stone=[164,156,138,255];wood=[112,84,63,255];roof=[77,110,115,255];gold=[204,171,94,255];dark=[52,70,83,255]
def restore(group,name):
    path=BASE/group/name;d=load(path/'index.json');p=Pack(group,name,d['domainId'])
    for f in d['chunks']:
        c=load(path/f);p.reuse(c['assets']);kept=[i for i in c['instances'] if not i['instanceId'].startswith('r5-close-') and not i['instanceId'].startswith('station-exterior-r5-close-')]
        if kept:p.cells[c['chunkId']]=kept;p.placed.extend(kept)
    p.stats={k:v for k,v in load(path/'asset-stats.json').items() if '.r5-close-' not in k}
    return p,d
def paving():
    p,d=restore('sky','civic-r3')
    def kerb(level):
        m=Mesh();colors=[[169,161,144,255],[143,143,129,255],[191,180,156,255]]
        # local +E path; thin top-only panels, no replacement support.
        for s in [-1,1]:
            for k in range(24 if level==0 else 6):
                u=24/(24 if level==0 else 6);x=k*u
                for r in [0,1] if level==0 else [0]:
                    lo=3.2+r*.72;hi=lo+(.69 if level==0 else 1.42);end=x+u-.025
                    m.face([[x,s*lo,.008],[end,s*lo,.008],[end,s*hi,.008],[x,s*hi,.008]],colors[(k+r)%3])
            m.face([[0,s*4.76,.008],[24,s*4.76,.008],[24,s*4.94,.008],[0,s*4.94,.008]],colors[2])
        return m
    a=p.make('r5-close-ring-pavers',kerb(0),kerb(1),{'kind':'visual flush decorative road edging; original terrain is support','support':False,'collision':False,'localRunMetres':24},False,kind='repeated-static')
    q=np.asarray(load(BASE/'sky/main-island-r2/index.json')['routes'][0]['pointsENH'])
    n=0
    for x,y in zip(q,q[1:]):
        u=(y-x);L=np.linalg.norm(u);u/=L;ang=math.atan2(u[1],u[0])
        for t in np.arange(7,L-24-7+1e-6,24):
            p.place(a,'r5-close-ring-pavers-'+str(n),x+u*t,ang);n+=1
    # Source-styled stone/wood gateway at existing bridge approaches,
    # not a new passage or gate. Full 6.3m width, 4.1m overhead clearance.
    def arch(lod):
        m=Mesh()
        for e in [-3.65,3.65]:
            m.box([e,0,.22],[1.05,1.05,.44],stone)
            m.box([e,0,2.23],[.66,.66,3.65],stone)
            m.box([e,0,4.07],[.96,.96,.26],stone)
            for s in [-1,1]:
                m.beam([e,0,4.20],[e-s*.54,0,4.72],.15,.22,wood)
            if lod==0:
                for h in np.arange(.7,3.9,.6):m.box([e,0,float(h)],[.69,.69,.065],[136,135,121,255])
                for n0 in [-.42,.42]:
                    m.box([e,n0,2.55],[.24,.20,.48],gold)
        m.box([0,0,4.44],[8.4,.50,.44],wood)
        for s in [-1,1]:
            m.face([[-4.45,0,5.38],[4.45,0,5.38],[4.45,s*1.02,4.80],[-4.45,s*1.02,4.80]],roof)
        m.box([0,0,4.91],[8.9,.16,.16],gold)
        m.box([0,-.29,4.38],[1.1,.12,.40],gold)
        return m
    m=arch(0);a=p.make('r5-close-bridge-gateway',m,arch(1),{'kind':'actual solid decorative bridge approach gateway','boxes':m.boxes,'clearWidthMetres':6.25,'clearHeightMetres':4.22,'terrainOwnsSupport':True,'authority':False},False,kind='repeated-static')
    arches=[('craft',326,64,math.pi/2),('ecology',192,200,0.),('residential-east',250,64,math.pi/2),('residential-north',192,122,0.),('main-east',110,32,math.pi/2)]
    for label,e,n0,ang in arches:p.place(a,'r5-close-arch-'+label,[e,n0,750],ang)
    d['r5CloseDistrict']={'pavedRuns':n,'runLengthMetres':24,'bridgeGateways':[{'id':'r5-close-arch-'+label,'positionENH':[e,n0,750],'yawRadians':ang} for label,e,n0,ang in arches],'noNewPortal':True}
    p.finish(d)
def signage():
    p,d=restore('space','weiyang-service-r2');rooms=d['rooms']
    root=PUBLIC/'models/world-v4/d-materials-r5';root.mkdir(parents=True,exist_ok=True)
    atlas=root/'station-signage.png';w,h=1024,512;im=Image.new('RGB',(w,h),(21,31,40));dr=ImageDraw.Draw(im)
    try:font=ImageFont.truetype('C:/Windows/Fonts/arialbd.ttf',24);small=ImageFont.truetype('C:/Windows/Fonts/arial.ttf',16)
    except OSError:font=ImageFont.load_default();small=font
    colors={-6:(196,145,69),0:(104,181,151),6:(119,168,213)}
    labels=[]
    for k,r in enumerate(rooms):
        x=(k%4)*256;y=(k//4)*128;co=colors[r['deckH']]
        dr.rectangle((x+5,y+5,x+250,y+122),fill=(27,40,52),outline=co,width=3)
        dr.rectangle((x+10,y+10,x+245,y+37),fill=co)
        dr.text((x+17,y+14),'WEIYANG  '+str(k+1).zfill(2),font=small,fill=(16,28,35))
        dr.text((x+15,y+53),r['id'].replace('-',' ').upper(),font=font,fill=(228,236,232))
        dr.text((x+15,y+91),f'DECK {r["deckH"]:+} M',font=small,fill=co)
        labels.append((x,y,r))
    im.save(atlas,optimize=True)
    def glb_sign(k,r,x,y):
        # One actual shallow board. Separate per-face vertices and UVs,
        # all twelve board textures reference this one external atlas.
        V=[];N=[];U=[];F=[]
        e0,e1=-1.43,1.43;n0,n1=-.045,.045;h0,h1=-.24,.24
        faces=[([(e0,n0,h0),(e1,n0,h0),(e1,n0,h1),(e0,n0,h1)],(0,-1,0),True),
          ([(e1,n1,h0),(e0,n1,h0),(e0,n1,h1),(e1,n1,h1)],(0,1,0),False),
          ([(e0,n1,h0),(e0,n0,h0),(e0,n0,h1),(e0,n1,h1)],(-1,0,0),False),
          ([(e1,n0,h0),(e1,n1,h0),(e1,n1,h1),(e1,n0,h1)],(1,0,0),False),
          ([(e0,n0,h1),(e1,n0,h1),(e1,n1,h1),(e0,n1,h1)],(0,0,1),False),
          ([(e0,n1,h0),(e1,n1,h0),(e1,n0,h0),(e0,n0,h0)],(0,0,-1),False)]
        for pts,n,front in faces:
            a=len(V);V.extend(pc(pts).tolist());N.extend([pc(n).tolist()]*4)
            uv=[[(x+3)/w,(y+125)/h],[(x+253)/w,(y+125)/h],[(x+253)/w,(y+3)/h],[(x+3)/w,(y+3)/h]] if front else [[.001,.001]]*4
            U.extend(uv);F.extend([a,a+1,a+2,a,a+2,a+3])
        doc={'asset':{'version':'2.0','generator':'D R5 shared room signage'},'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'mesh':0}],'buffers':[{'byteLength':0}],'bufferViews':[],'accessors':[]}
        blob=bytearray()
        def acc(v,typ,comp,target):
            a=np.ascontiguousarray(v);blob.extend(b'\0'*((-len(blob))%4));off=len(blob);blob.extend(a.tobytes())
            j=len(doc['bufferViews']);doc['bufferViews'].append({'buffer':0,'byteOffset':off,'byteLength':a.nbytes,'target':target})
            i=len(doc['accessors']);q={'bufferView':j,'componentType':comp,'count':len(a),'type':typ}
            if target==34962 and typ=='VEC3':q.update(min=a.min(0).tolist(),max=a.max(0).tolist())
            doc['accessors'].append(q);return i
        at={'POSITION':acc(np.asarray(V,dtype='<f4'),'VEC3',5126,34962),'NORMAL':acc(np.asarray(N,dtype='<f4'),'VEC3',5126,34962),'TEXCOORD_0':acc(np.asarray(U,dtype='<f4'),'VEC2',5126,34962)}
        ix=acc(np.asarray(F,dtype='<u2'),'SCALAR',5123,34963)
        file=p.pub/('r5-close-sign-'+r['id']+'.glb')
        doc.update(meshes=[{'primitives':[{'attributes':at,'indices':ix,'material':0}]}],images=[{'uri':Path(os.path.relpath(atlas,file.parent)).as_posix()}],samplers=[{'magFilter':9729,'minFilter':9729,'wrapS':33071,'wrapT':33071}],textures=[{'sampler':0,'source':0}],materials=[{'doubleSided':True,'pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':.1,'roughnessFactor':.85}}])
        doc['buffers'][0]['byteLength']=len(blob);j=json.dumps(doc,separators=(',',':')).encode();j+=b' '*((-len(j))%4);blob.extend(b'\0'*((-len(blob))%4))
        file.write_bytes(struct.pack('<4sII',b'glTF',2,28+len(j)+len(blob))+struct.pack('<I4s',len(j),b'JSON')+j+struct.pack('<I4s',len(blob),b'BIN\0')+blob)
        return {'uri':'/'+file.relative_to(PUBLIC).as_posix(),'sha256':sha(file),'bytes':file.stat().st_size,'triangles':12,'primitives':1,'bounds':{'min':[e0,n0,h0],'max':[e1,n1,h1]}}
    for k,(x,y,r) in enumerate(labels):
        a=p.register('r5-close-sign-'+r['id'],[glb_sign(k,r,x,y)],{'kind':'actual flush mounted overhead department sign','room':r['id'],'deck':r['deckH'],'support':False,'clearanceBelowMetres':2.70,'sharedAtlas':'/'+atlas.relative_to(PUBLIC).as_posix(),'noDynamicLight':True},False)
        e,n,z=r['originENH'];s=1 if n>0 else -1
        p.place(a,'r5-close-sign-'+r['id'],[e,s*3.94,z+2.96],0 if s>0 else math.pi,cell=(0,0,int(z)))
    d['r5CloseSignage']={'count':12,'sharedAtlas':'/'+atlas.relative_to(PUBLIC).as_posix(),'atlasSha256':sha(atlas),'allDoorsUnchanged':True}
    p.finish(d)
def fleet():
    p,d=restore('space','fleet-r3')
    def beacon(lod):
        m=Mesh();c=[102,137,154,255]
        for s in [-1,1]:
            m.box([s*1.4,0,0],[.45,1.5,3.6],dark)
            m.box([s*1.4,0,1.8],[.75,1.7,.22],gold)
            for n in [-1,1]:m.beam([s*1.4,n*.6,-1.8],[0,n*.6,0],.13,.15,c)
        m.box([0,0,0],[1.8,1.5,1.5],c)
        m.box([0,0,1.15],[.8,.8,.35],[100,218,210,255])
        if lod==0:
            for i in range(4):m.box([0,-.8,-.48+i*.3],[.8,.06,.10],gold)
        return m
    m=beacon(0);a=p.make('r5-close-nav-beacon',m,beacon(1),{'kind':'actual exterior navigation marker; visual candidate only','support':False,'lightAnchorLocalENH':[0,0,1.15],'flightPermission':False},False,kind='repeated-static')
    loc=[]
    for n in [550,900,1450]:
        for s in [-1,1]:
            e=s*22;pos=[e,n,0];b=aabb(p.assets[a]['visual']['bounds'],pos,0)
            # No existing asteroid or ship may intersect the actual marker envelope.
            for i in p.placed:
                t=i['transform'];q=t['rotation'];c=aabb(p.assets[i['assetId']]['visual']['bounds'],t['position'],2*math.atan2(q[1],q[3]),t['scale'])
                assert any(c['min'][j]>b['max'][j]+.3 or c['max'][j]<b['min'][j]-.3 for j in range(3)),(pos,i['instanceId'])
            label='station-exterior-r5-close-beacon-'+str(len(loc));p.place(a,label,pos);loc.append({'id':label,'positionENH':pos})
    d['r5CloseNavigationMarkers']={'markers':loc,'escortAxisClearanceMetres':20,'visualOnly':True,'originalReturnAnchorUnchanged':True}
    p.finish(d)
if __name__=='__main__':
    paving();signage();fleet()
