"""R4 exact continuous analytic-grade passage assets. No new world domain.
Local ENH relative to original link start, north=along, east=left lateral.
Slope support is analytic polygon/plane data, NEVER a horizontal AABB floor.
Old production source remains sole authority; this is offline geometry."""
from pathlib import Path
import importlib.util,math,json,hashlib
import numpy as np
import trimesh
from PIL import Image,ImageDraw
s=importlib.util.spec_from_file_location('r2',Path(__file__).with_name('underground-scale-r2.py'));R=importlib.util.module_from_spec(s);s.loader.exec_module(R)
B,C,F=R.B,R.C,R.F
SRC=B.SRC/'r4';OUT=B.ROOT/'public/models/world-v4/underground/r4/ramps'
def sha(p):return C.sha(p.read_bytes())
def point(v):return np.array([v['east'],v['north'],v['height']],float)
def grade(l,t):
    return (l['end']['height']-l['start']['height'])*max(0,min(1,(t-l['landingRun'])/(l['length']-2*l['landingRun'])))
def prism(m,r,mat,a,b,x0,x1,low,high,l,role):
    va=[[x0,a,grade(l,a)+low],[x1,a,grade(l,a)+low],[x1,b,grade(l,b)+low],[x0,b,grade(l,b)+low]]
    vb=[[x,y,z+high-low] for x,y,z in va]
    faces=[va[::-1],vb]+[[va[i],va[(i+1)%4],vb[(i+1)%4],vb[i]] for i in range(4)]
    p=np.array(va+vb);lo=p.min(0);hi=p.max(0)
    m.parts.append(dict(region=r,mat=mat,c=((lo+hi)/2).tolist(),s=(hi-lo).tolist(),role=role,detail=False,tag=None,faces=faces))
def export(l):
    length=l['length'];rise=l['end']['height']-l['start']['height']
    # Partition at exact source breakpoints, maximum 24m planar length.
    cuts=sorted(set([0.,2.,length-2,length]+[float(x) for x in range(24,int(length),24)]))
    dest=OUT/l['id'];dest.mkdir(parents=True,exist_ok=True)
    src=SRC/'ramps'/l['id'];src.mkdir(parents=True,exist_ok=True)
    chunks=[];mesh=[];planes=[];allparts=[]
    for j,(a,b) in enumerate(zip(cuts,cuts[1:])):
        m=B.Model('r4-slope-'+l['id']+'-'+str(j),'offline-existing-link','town-c-r30-deep-layer-contract.ts')
        # Absolute link-local coordinates; keep transforms explicit.
        prism(m,'floor','stone',a,b,-1.7,1.7,-.25,0,l,'analytic-floor')
        for e in (-1,1):
            x0,x1=(-1.98,-1.7) if e==-1 else (1.7,1.98)
            for lo,hi,mat in [(-.25,.45,'rock'),(.45,1.3,'stone'),(1.3,2.4,'rock'),(2.4,3.5,'stone')]:
                prism(m,'wall','rock' if mat=='rock' else 'stone',a,b,x0,x1,lo,hi,l,'analytic-blocker')
        prism(m,'roof','rock',a,b,-1.98,1.98,3.5,3.78,l,'analytic-blocker')
        # Same original station positions; conservative clearance contract.
        for t in l['ribs']:
            if not a<=t<b:continue
            h=grade(l,t)
            for e in (-1,1):
                x=e*1.655
                m.box('support','wood',x,t,h+1.63,.15,.32,3.26,'blocker')
                m.box('support','stone',x,t,h+.105,.19,.44,.30,'blocker')
                for y in (.37,1.55,3.11):m.box('support','iron',x,t,h+y,.19,.40,.105,'blocker')
            m.box('support','wood',0,t,h+3.40,3.4,.36,.20,'blocker')
        for lamp in l['lanterns']:
            t=lamp['along']
            if not a<=t<b:continue
            x=lamp['side']*1.45;h=grade(l,t)
            m.box('lantern','iron',x,t,h+2.30,.19,.30,.07,'blocker')
            m.box('lantern','warm' if l['to']=='minus165' else 'crystal',x,t,h+2.47,.17,.23,.27,'blocker')
            m.box('lantern','iron',x,t,h+2.64,.19,.30,.09,'blocker')
            m.lamps.append([x,t,h+2.47])
        raw,_,tri=B.glb(m.parts,m.lamps)
        data,_=C.tex_bind(raw,C.SHELLS)
        g,tail=C.parse_glb(data)
        for im in g.get('images',[]):
            # Original tex_bind paths relative native-vki/compiled; this
            # output lives two levels deeper than native-fusion shell.
            p=R.B.ROOT/'public/models/world-v4/underground/native-materials'/Path(im['uri']).name
            if not p.is_file():
                matches=list((R.B.ROOT/'public/models/world-v4/underground/native-materials').rglob(Path(im['uri']).name));assert len(matches)==1,im
                p=matches[0]
            import os
            im['uri']=os.path.relpath(p,dest).replace('\\','/')
        data=C.pack_glb(g,tail);file=dest/f'{j:02d}.glb';file.write_bytes(data)
        actual=trimesh.load(file,force='scene',process=False).to_mesh();assert len(actual.faces)==tri
        mesh.append(actual);allparts+=m.parts
        plane=dict(along=[a,b],lateral=[-1.7,1.7],startHeight=grade(l,a),endHeight=grade(l,b),topPolygon=[[-1.7,a,grade(l,a)],[1.7,a,grade(l,a)],[1.7,b,grade(l,b)],[-1.7,b,grade(l,b)]],clearance=3.5)
        planes.append(plane)
        support=dict(schema='uw.c.analytic-ramp-support-review-v1',coordinateFrame='link-local ENH',floor=plane,blockers=[dict(region=p['region'],bounds=B.bounds(p)) for p in m.parts if p['role']=='blocker'],analyticWalls=[p for p in m.parts if p['role']=='analytic-blocker'],authority='unbound; use original r30LinkPassage, not horizontal AABB conversion')
        C.dump(src/f'{j:02d}-support.json',support)
        chunks.append(dict(id=l['id']+'-'+str(j),rangeAlong=[a,b],uri=F.public_uri(file),sha256=sha(file),bytes=file.stat().st_size,triangles=tri,localBounds=[min(v[0] for v in actual.vertices),a,grade(l,b)-.25,max(v[0] for v in actual.vertices),b,grade(l,a)+3.78],support=f'{j:02d}-support.json'))
    full=trimesh.util.concatenate(mesh)
    o=[];dirs=[];labels=[]
    for row in l['samples']:
        t=row['along'];h=grade(l,t)
        assert abs(row['floor']-(l['start']['height']+h))<1e-9
        for x in (-1.,0.,1.):
            o.extend([[x,h+.12,-t],[x,h+.03,-t]]);dirs.extend([[0,-1,0],[0,1,0]]);labels.extend(['floor','head'])
    o=np.array(o);dirs=np.array(dirs);dist=np.full(len(o),np.inf)
    xyz,idx,_=full.ray.intersects_location(o,dirs,multiple_hits=True)
    for p,i in zip(xyz,idx):
        d=np.dot(p-o[i],dirs[i])
        if d>=0:dist[i]=min(dist[i],d)
    floor=dist[::2];head=dist[1::2]
    assert np.isfinite(floor).all() and np.max(np.abs(floor-.12))<.001,(l['id'],np.max(np.abs(floor-.12)))
    assert np.isfinite(head).all() and np.min(head)>=3.15,(l['id'],np.min(head))
    start,end=point(l['start']),point(l['end']);v=(end-start)[:2]/length
    # +N along, +E clockwise from along, right-handed ENH.
    rot=np.array([[v[1],v[0],0],[-v[0],v[1],0],[0,0,1]])
    controls=[dict(local=p,world=(rot@np.array(p)+start).tolist()) for p in ([0,0,0],[1,0,0],[0,1,0],[0,length,rise])]
    assert np.linalg.norm(np.array(controls[-1]['world'])-end)<1e-8
    C.dump(src/'assembly.json',dict(candidateOnly=True,authority='unbound',sourceContract=l['id'],coordinateFrame='link-local ENH',localToWorld=dict(rotation=rot.tolist(),translation=start.tolist(),controls=controls),chunks=chunks,planes=planes,entry=start.tolist(),exit=end.tolist(),supportMode='original analytic slope; no new registry or horizontal floor proxies',audit=dict(floorRays=len(floor),headroomRays=len(head),maxFloorDeviationMeters=float(np.max(np.abs(floor-.12))),minimumHeadroomMeters=float(np.min(head)+.03),failed=0,sourceCapsuleSamples=len(l['samples'])*3)))
    C.dump(src/'recipe.json',dict(source=l['id'],parts=allparts,sourceSurvey='../../legacy-survey.json'))
    im=Image.new('RGB',(1000,400),(31,33,36));d=ImageDraw.Draw(im)
    def xy(t,h):return (40+t/length*920,70-h*9)
    d.line([xy(t,grade(l,t)) for t in cuts],fill='#c1b38b',width=4)
    d.line([xy(t,grade(l,t)+3.5) for t in cuts],fill='#77858d',width=3)
    for t in l['ribs']:d.line([xy(t,grade(l,t)),xy(t,grade(l,t)+3.5)],fill='#af8762',width=2)
    d.text((40,20),l['id']+' / exact source slope and timber stations',fill='white');im.save(src/'profile.png')
    print('EXACT_RAMP',l['id'],len(chunks),len(floor),len(head),float(np.max(np.abs(floor-.12))),float(np.min(head)+.03),flush=True)
if __name__=='__main__':
    for l in C.read(SRC/'legacy-survey.json')['links']:export(l)
