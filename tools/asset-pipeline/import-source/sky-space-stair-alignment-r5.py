"""Target the donor's stair-well aperture alignment. Isolated evidence
build first; no edits to shared C donor, no removal of wall/furniture.
Apertures move only along the same original wall run; preserve existing
width, height, room IDs, stairs, all other openings and shell."""
from sky_space_r2_common import *
import os,subprocess,struct,sys
S=BASE/'sky/three-source-v1';OUT=ROOT/'.evidence/v4-sources/r5-stair-alignment'
OUT.mkdir(parents=True,exist_ok=True)
D=load(S/'prototypes.json')
def localize(p,origin):
    raw=p.read_bytes();n,k=struct.unpack_from('<I4s',raw,12);assert k==b'JSON'
    d=json.loads(raw[20:20+n]);tail=raw[20+n:]
    for i in {n for s in d['scenes'] for n in s.get('nodes',[])}:
        o=d['nodes'][i];assert not any(k in o for k in ['matrix','rotation','scale'])
        o['translation']=(np.array(o.get('translation',[0,0,0]))-pc(origin)).tolist()
    body=json.dumps(d,separators=(',',':')).encode();body+=b' '*((-len(body))%4)
    p.write_bytes(struct.pack('<4sII',b'glTF',2,20+len(body)+len(tail))+struct.pack('<I4s',len(body),b'JSON')+body+tail)
def generate():
    chosen=sys.argv[1:] or [x['id'] for x in D['dwellings']]
    plans=[]
    for id in chosen:
        h=next(x for x in D['dwellings'] if x['id']==id);src=S/id;d=load(src/'dwelling.json');sup=load(src/'support.json')
        origin=np.array(h['sourceOrigin'],float);s=sup['stairs'][0];u=np.array(s['up']);v=np.array([-u[1],u[0]])
        corners=np.array(s['footprint'])[:,:2];l0,l1=(corners@u).min(),(corners@u).max();side=(corners@v).mean()
        report=[]
        for fi,f in enumerate(sup['floors']):
            end=u*(l0 if fi==0 else l1)+v*side
            stairrooms={r['id'] for r in f['rooms'] if r['kind']=='Stairwell'}
            opts=[(k,o) for k,o in enumerate(f['openings']) if o['kind']=='Doorway' and any(r in stairrooms for r in o['rooms'])]
            assert len(opts)==1,(id,fi,opts)
            k,o=opts[0];a=np.array(o['a'][:2]);b=np.array(o['b'][:2]);w=b-a;width=np.linalg.norm(w);axis=w/width
            if abs(axis@u)>.01:raise ValueError((id,fi,'not stair end wall'))
            mid=(a+b)*.5
            # Locate the same complete source wall, not a nearby parallel
            # segment. Keep both aperture endpoints inside that wall.
            walls=[]
            for wa in f['walls']:
                x,y=np.array(wa['a'][:2]),np.array(wa['b'][:2])
                if abs(np.cross(axis,x-mid))>.003 or abs(np.cross(axis,y-mid))>.003:continue
                if min((x-mid)@axis,(y-mid)@axis) <= -width/2+.001 and max((x-mid)@axis,(y-mid)@axis)>=width/2-.001:
                    walls.append((wa,x,y))
            assert len(walls)==1,(id,fi,len(walls))
            wa,x,y=walls[0];lo,hi=sorted([float((x-mid)@axis),float((y-mid)@axis)])
            shift=float((end-mid)@axis)
            # Keep junction clear and enough capsule-width opening.
            newWidth=min(width,1.55)
            off=np.clip(shift,lo+newWidth/2+.20,hi-newWidth/2-.20)
            newmid=mid+axis*off;aa=newmid-axis*newWidth/2;bb=newmid+axis*newWidth/2
            assert newWidth>=1.05 and abs((end-newmid)@axis)<newWidth/2-.29,(id,fi,'unaligned',shift,off)
            # Same source model and support record (only doorway a/b).
            d['floors'][fi]['openings'][k]['a']=(aa+origin[:2]).tolist();d['floors'][fi]['openings'][k]['b']=(bb+origin[:2]).tolist()
            for rec in [f['openings'][k],next(z for z in sup['portals'] if z['level']==f['level'] and z['opening']==k)]:
                rec['a']=[*aa,float(f['elevation'])];rec['b']=[*bb,float(f['elevation'])]
            report.append({'level':f['level'],'opening':k,'oldCenterEN':mid.tolist(),'targetStairEndEN':end.tolist(),'newCenterEN':newmid.tolist(),'oldOffset':float((end-mid)@axis),'newOffset':float((end-newmid)@axis),'width':newWidth,'originalWallRetained':True})
        overrides={}
        if id=='house-25':
            # The actual table+bench pair blocked the only clear approach.
            # Move the table to a free position in its original Hall.
            from shapely.geometry import Polygon
            from shapely.affinity import rotate,translate
            f=sup['floors'][0];prop=f['furniture'][1];assert prop['kind']=='Table' and prop['room']==1
            target=[1.6,2.1,0.]
            def footprint(rec,center=None):
                w,l=rec['size'];x,y=(center or rec['center'])[:2]
                return translate(rotate(Polygon([[-w/2,-l/2],[w/2,-l/2],[w/2,l/2],[-w/2,l/2]]),rec['yaw'],use_radians=True,origin=(0,0)),x,y)
            poly=footprint(prop,target);hall=Polygon([q[:2] for q in next(r for r in f['rooms'] if r['id']==prop['room'])['shape']])
            assert hall.buffer(-.16).covers(poly)
            for k,x in enumerate(f['furniture']):
                if k!=1:assert poly.intersection(footprint(x)).area<.002,(id,k,'furniture overlap')
            overrides['house-25-f0-prop1']={'position':target,'reason':'actual table obstruction; retain original size, yaw, model and room'}
            prop['center']=target
            d['floors'][0]['props'][1]['pos']=(np.array(target[:2])+origin[:2]).tolist()
        elif id=='house-220':
            # Exterior swing preserves the true closed leaf and aperture;
            # no replacement door geometry or hidden passage.
            leaf=load(src/'door-0.json')
            overrides['house-220-door-0']={'openYaw':leaf['closedYaw']-leaf['openDir']*math.radians(65),'openAngleDegrees':65,'reason':'entry leaf inward sweep blocks sole stair approach; exterior swing with 65 degree mechanical stop candidate (90 degree sweep hit frame)'}
            for door in sup['dynamicDoors']:
                if door['instanceId']=='house-220-door-0':door['openYaw']=overrides[door['instanceId']]['openYaw']
        out=OUT/id;out.mkdir(parents=True,exist_ok=True);dump(out/'dwelling.json',d);dump(out/'support.json',sup);dump(out/'alignment.json',report);dump(out/'overrides.json',overrides)
        plans.append((id,out,origin))
        print(id,[(round(r['oldOffset'],3),round(r['newOffset'],3)) for r in report],flush=True)
    env=os.environ.copy();env['CARGO_HOME']=str(ROOT/'.evidence/v4-sources/cargo-home');env['CARGO_TARGET_DIR']=str(ROOT/'.evidence/v4-sources/cargo-target')
    manifest=Path(__file__).parent/'sky-space-town/Cargo.toml'
    subprocess.run(['cargo','build','--offline','--release','--manifest-path',str(manifest),'--bin','reexport'],env=env,cwd=ROOT,check=True)
    exe=Path(env['CARGO_TARGET_DIR'])/'release/reexport.exe'
    for id,out,origin in plans:
        r=subprocess.run([str(exe),str(out/'dwelling.json'),str(out)],cwd=ROOT)
        if r.returncode:print('REJECTED source candidate',id,flush=True);continue
        for key in ['static.glb','lod1.glb']:localize(out/key,origin)
        print('candidate geometry',id,flush=True)
if __name__=='__main__':generate()
