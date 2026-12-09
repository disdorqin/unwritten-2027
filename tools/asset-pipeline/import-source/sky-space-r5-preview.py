"""Headless CPU reference render of actual before/after GLB triangles.
Not game screenshots. Same camera/lights; sample glTF COLOR_0, UV0 texture
and UV1 occlusion. No runtime, mouse, desktop, or GPU workload."""
from sky_space_r2_common import *
from PIL import Image,ImageDraw
from numba import njit
import struct,io,subprocess
OUT=BASE/'review-d-r5'/'previews'
OUT.mkdir(parents=True,exist_ok=True)
BEFORE='d021eaf8d'
def read_glb(raw,path):
    d=None;b=None;off=12
    while off<len(raw):
        n,k=struct.unpack_from('<I4s',raw,off)
        if k==b'JSON':d=json.loads(raw[off+8:off+8+n])
        if k==b'BIN\0':b=raw[off+8:off+8+n]
        off+=8+n
    def acc(k):
        a=d['accessors'][k];v=d['bufferViews'][a['bufferView']]
        dt=np.dtype({5121:'u1',5123:'<u2',5125:'<u4',5126:'<f4'}[a['componentType']]);n={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        x=np.ndarray((a['count'],n),dtype=dt,buffer=b,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',dt.itemsize*n),dt.itemsize)).copy()
        return x
    assert len(d['meshes'])==1 and len(d['meshes'][0]['primitives'])==1
    pr=d['meshes'][0]['primitives'][0];at=pr['attributes'];pos=acc(at['POSITION'])
    ix=acc(pr['indices']).reshape(-1,3) if 'indices' in pr else np.arange(len(pos)).reshape(-1,3)
    col=acc(at['COLOR_0']).astype(np.float32)/255.;col=col[:,:3]
    uv=acc(at['TEXCOORD_0']) if 'TEXCOORD_0' in at else np.zeros((len(pos),2),np.float32)
    ao=acc(at['TEXCOORD_1']) if 'TEXCOORD_1' in at else np.zeros((len(pos),2),np.float32)
    def tex(index):
        img=d['images'][d['textures'][index]['source']]
        if 'uri' in img:q=Image.open(path.parent/img['uri'])
        else:
            v=d['bufferViews'][img['bufferView']];start=v.get('byteOffset',0)
            q=Image.open(io.BytesIO(b[start:start+v['byteLength']]))
        return np.asarray(q.convert('RGB'),dtype=np.float32)/255.
    m=d.get('materials',[{}])[pr.get('material',0)];pbr=m.get('pbrMetallicRoughness',{})
    surf=tex(pbr['baseColorTexture']['index']) if 'baseColorTexture' in pbr else np.ones((1,1,3),np.float32)
    occ=tex(m['occlusionTexture']['index']) if 'occlusionTexture' in m else np.ones((1,1,3),np.float32)
    a=m.get('occlusionTexture',{}).get('strength',0.)
    emissive=tex(m['emissiveTexture']['index']) if 'emissiveTexture' in m else np.zeros((1,1,3),np.float32)
    return pos[ix],np.concatenate([col,uv,ao],axis=1)[ix],surf,occ,emissive,a,hashlib.sha256(np.ascontiguousarray(pos[ix],dtype='<f4').tobytes()).hexdigest()
@njit(cache=True)
def draw(out,zbuf,tri,attrs,surf,occ,emissive,strength,eye,right,up,forward,light,focal,inside):
    hh,ww=out.shape[:2]
    for k in range(len(tri)):
        v=tri[k];a=attrs[k];n=np.cross(v[1]-v[0],v[2]-v[0]);nl=np.sqrt(np.dot(n,n))
        if nl<1e-9:continue
        n/=nl
        if np.dot(n,eye-v[0])<0:n=-n
        # Same lighting for both versions. Preview renderer deliberately
        # does not interpret G/B irradiance or pretend to be game PBR.
        direct=max(0.,np.dot(n,light));shade=.53+.43*direct if inside else .42+.55*direct
        # clip in camera space against 0.10m near plane, retaining attributes
        q=np.empty((4,10),np.float64)
        for j in range(3):
            rel=v[j]-eye;q[j,0]=np.dot(rel,right);q[j,1]=np.dot(rel,up);q[j,2]=np.dot(rel,forward)
            q[j,3:]=a[j]
        clipped=np.empty((5,10),np.float64);count=0
        for j in range(3):
            x=q[j];y=q[(j+1)%3];ok=x[2]>=.10;ok2=y[2]>=.10
            if ok:clipped[count]=x;count+=1
            if ok!=ok2:
                t=(.10-x[2])/(y[2]-x[2]);clipped[count]=x+t*(y-x);count+=1
        if count<3:continue
        for j in range(1,count-1):
            vv=np.stack((clipped[0],clipped[j],clipped[j+1]))
            sx=ww*.5+focal*vv[:,0]/vv[:,2];sy=hh*.5-focal*vv[:,1]/vv[:,2]
            den=(sy[1]-sy[2])*(sx[0]-sx[2])+(sx[2]-sx[1])*(sy[0]-sy[2])
            if abs(den)<1e-8:continue
            for yy in range(max(0,int(math.floor(min(sy)))),min(hh,int(math.ceil(max(sy)))+1)):
                for xx in range(max(0,int(math.floor(min(sx)))),min(ww,int(math.ceil(max(sx)))+1)):
                    px=xx+.5;py=yy+.5
                    u=((sy[1]-sy[2])*(px-sx[2])+(sx[2]-sx[1])*(py-sy[2]))/den
                    w=((sy[2]-sy[0])*(px-sx[2])+(sx[0]-sx[2])*(py-sy[2]))/den
                    s=1-u-w
                    if min(u,w,s)<-1e-7:continue
                    weights=np.array([u/vv[0,2],w/vv[1,2],s/vv[2,2]])
                    depth=1/weights.sum()
                    if depth>=zbuf[yy,xx]:continue
                    weights*=depth
                    at=weights@vv[:,3:]
                    c=at[:3];tu=at[3]%1.;tv=at[4]%1.
                    tx=min(surf.shape[1]-1,int(tu*surf.shape[1]));ty=min(surf.shape[0]-1,int(tv*surf.shape[0]))
                    au=min(occ.shape[1]-1,max(0,int(at[5]*occ.shape[1])));av=min(occ.shape[0]-1,max(0,int(at[6]*occ.shape[0])))
                    ao=(1-strength)+strength*occ[av,au,0]
                    eu=min(emissive.shape[1]-1,max(0,int(at[5]*emissive.shape[1])));ev=min(emissive.shape[0]-1,max(0,int(at[6]*emissive.shape[0])))
                    # AO only modulates indirect component, not direct light.
                    factor=(.53 if inside else .42)*ao+(.43 if inside else .55)*direct
                    for c0 in range(3):
                        # shared tile is sRGB while vertex colors are linear.
                        se=emissive[ev,eu,c0];em=se/12.92 if se<=.04045 else ((se+.055)/1.055)**2.4
                        linear=max(0.,min(1.,c[c0]*surf[ty,tx,c0]**2.2*factor+em))
                        out[yy,xx,c0]=int(255*linear**(1/2.2))
                    zbuf[yy,xx]=depth
def norm(x):return x/np.linalg.norm(x)
def render(paths,eye,target,fov,baseline,inside=False):
    W,H=720,440;out=np.empty((H,W,3),np.uint8)
    for y in range(H):out[y,:,:]=np.array([31,45,60])+int(13*y/H)
    z=np.full((H,W),np.inf);eye=pc(eye).astype(float);f=norm(pc(target)-eye);r=norm(np.cross(f,np.array([0.,1.,0.])));u=np.cross(r,f)
    light=norm(np.array([-.48,.80,.35]) if not inside else np.array([.45,.80,.20]))
    records=[]
    for uri in paths:
        p=PUBLIC/uri
        b=subprocess.check_output(['git','show',BEFORE+':public/'+uri],cwd=ROOT) if baseline else p.read_bytes()
        tri,at,tex,occ,emissive,st,h=read_glb(b,p)
        draw(out,z,tri.astype(np.float64),at.astype(np.float64),tex,occ,emissive,float(st),eye,r,u,f,light,H*.5/math.tan(math.radians(fov)/2),inside)
        records.append({'uri':uri,'surfaceHash':h,'triangles':len(tri)})
    assert np.isfinite(z).sum()>1000,'camera missed mesh'
    return Image.fromarray(out),records,int(np.isfinite(z).sum())
P='models/world-v4/'
shots=[
 ('sky-hangar',[P+'sky/civic-r3/repair-hangar-lod0.glb',P+'sky/civic-r3/r5-hangar-roof-ribs-lod0.glb'],[26,-21,13],[0,0,3.5],51,False),
 ('sky-clock',[P+'sky/civic-r3/cloud-watchtower-lod0.glb',P+'sky/civic-r3/r5-clock-face-lod0.glb'],[12,-21,12],[0,-1,5],49,False),
 ('station-comms',[P+'space/weiyang-expedition-r3/comms-room-lod0.glb'],[1.7,0,1.62],[15,0,1.55],67,True),
 ('station-corridor',[P+'space/weiyang-expedition-r3/r4-corridor-24m-lod0.glb'],[.6,0,1.6],[15,0,1.52],65,True),
 ('fleet-escort',[P+'space/fleet-r3/escort-hull-lod0.glb',P+'space/fleet-r3/escort-r4-engines-lod0.glb'],[16,-23,15],[0,-1,1.4],48,False),
 ('red-conveyor',[P+'alien/x02-red-plateau-power/r4-ore-conveyor-lod0.glb'],[21,-14,10],[0,0,1.3],47,False),
 ('garden-island',[P+'alien/x04-garden-pillar-sanctuary/r4-raised-island-lod0.glb'],[19,-18,13],[0,0,-2.5],53,False),
 ('silent-instruments',[P+'alien/x06-silent-crater-archive/r4-rim-instruments-lod0.glb'],[7,-8,5],[0,0,1.5],45,False)]
results=[]
for name,uris,eye,target,fov,inside in shots:
    a,aa,coverage=render(uris,eye,target,fov,True,inside);b,bb,after=render(uris,eye,target,fov,False,inside)
    assert aa==bb and coverage==after,(name,'geometry or camera changed')
    pair=Image.new('RGB',(1440,484),(22,29,40));pair.paste(a,(0,44));pair.paste(b,(720,44))
    d=ImageDraw.Draw(pair);d.text((16,13),'BEFORE - same source geometry',fill='white');d.text((736,13),'AFTER - shared surface, AO + fixed fixture bake',fill='white')
    path=OUT/(name+'.png');pair.save(path,optimize=True)
    delta=np.abs(np.asarray(a,dtype=float)-np.asarray(b,dtype=float))
    results.append({'shot':name,'path':path.relative_to(ROOT).as_posix(),'sha256':sha(path),'beforeCommit':BEFORE,'cameraENH':eye,'lookAtENH':target,'verticalFov':fov,'coveragePixels':coverage,'meanAbsPixelDelta':float(delta.mean()),'actualMeshes':aa})
    print('preview',name,coverage,'pixels',round(float(delta.mean()),3),'mean absolute pixel change',flush=True)
dump(OUT/'index.json',{'renderer':'CPU reference rasterization of actual GLB geometry, texture, AO and emissive samples; NOT runtime, GPU or game screenshots','sameCameras':True,'shots':results})
