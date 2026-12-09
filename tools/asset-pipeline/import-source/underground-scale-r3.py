"""R3 incremental connected wings. Reuse R2 exact content; only new seams
and changed boundary rooms receive new files and validation."""
from pathlib import Path
import importlib.util,copy,sys,math
import numpy as np
import trimesh
spec=importlib.util.spec_from_file_location('r2',Path(__file__).with_name('underground-scale-r2.py'))
R=importlib.util.module_from_spec(spec);spec.loader.exec_module(R)
F,B,C,L=R.F,R.B,R.C,R.L
def model_from(name):
    r=C.read(F.SRC/name/'recipe.json')
    man=C.read(F.OUT/name/(name+'.chunk.json'))
    m=B.Model(name.replace('r2-','r3-',1)+'-extended',man['domainId'],r['source'])
    for k in ('parts','native','rooms','portals','anchors','routes','lamps','extra'):setattr(m,k,copy.deepcopy(r[k]))
    return m
def patch(name,side,ports):
    m=model_from(name);old=m.extra['localPorts'];assert side not in old,(name,side)
    # Same room and same old routes; replace only the previously solid
    # boundary with an actual aperture and matching native facing omissions.
    tag='wall-'+side;orig=[p for p in m.parts if p['region']==tag];assert orig
    wall=next(p for p in orig if p['role']=='blocker' and max(p['s'][:2])>47.9)
    roof=wall['s'][2];mat=wall['mat'];th=min(wall['s'][:2])
    m.parts=[p for p in m.parts if p['region']!=tag]
    m.native=[p for p in m.native if p['region']!=tag]
    last=0.;spans=[]
    for axis,width in sorted(ports):spans.append((last,axis-width/2));last=axis+width/2
    spans.append((last,48))
    for a,b in spans:
        if b-a<.01:continue
        p=R.portalpoint(side,0,(a+b)/2)
        m.wall(tag,p[0],p[1],0,th if side in 'WE' else b-a,b-a if side in 'WE' else th,roof,mat)
        if mat=='rock':
            for v in np.arange(a+2.,b-1.,4.5):
                p=R.portalpoint(side,.18,float(v));yaw={'S':0,'N':180,'W':-90,'E':90}[side]
                R.attach(m,tag,'Rock_Cave_FFOO_'+('ABC'[int(v)%3]),p[0],p[1],0,yaw,(1.5,.55,min(roof/3,2.5)),tag='rock-face')
    for k,(axis,w) in enumerate(ports):
        p=R.portalpoint(side,0,axis)
        m.wall(tag,p[0],p[1],3.8,th if side in 'WE' else w,w if side in 'WE' else th,roof-3.8,mat)
        m.portal('room',side,p,w,3.8)
        for a in (axis-w/2-.23,axis+w/2+.23):
            q=R.portalpoint(side,.24,a);m.box(tag,'stone' if mat=='stone' else 'beam',q[0],q[1],1.9,.42,.42,3.8,'blocker')
        dest=R.portalpoint(side,.65,axis)
        if m.name.startswith('r3-river-') and m.extra.get('waterIndependent'):
            start=[axis,24,0] if side in 'NS' else [8 if side=='W' else 40,24,0]
        else:start=[24,24,0]
        q=[start,[dest[0],start[1],0],dest] if side in 'NS' else [start,[start[0],dest[1],0],dest]
        m.route('new-port-'+side+str(k),q+q[-2::-1]);m.anchor(side+str(k),dest)
    old[side]=ports
    if m.extra.get('railPorts'):
        m.native=[p for p in m.native if p['region']!='track']
        R.rails(m,list(old))
    m.extra['previousVariant']=name;R.emit(m);return m
def cell(m,off,kind,xy=None):
    return dict(pack=m.name,offset=off,kind=kind,opens=m.extra['localPorts'],**({'xy':xy} if xy is not None else {}))
def new(name,domain,kind,sides,stone=False,rail=False):
    m=R.model(name,domain,'vki_rooms_dwarf.py' if stone else 'vki_rooms_mine.py')
    m.name=m.name.replace('r2-','r3-',1);opens=R.plain_open(sides)
    R.shell(m,opens,8.5 if stone else 6.8,stone=stone)
    R.furnishing(m,kind);R.open_routes(m,opens)
    if rail:R.rails(m,sides)
    # Additional actual workrooms partition off the corner activity spaces;
    # main orthogonal axis stays clear. Doors are real open gaps.
    for e in (8,40):
        m.wall('workroom-partition',e,18,0,9,.24,3.2,'stone' if stone else 'rock')
        m.wall('workroom-partition',e,30,0,9,.24,3.2,'stone' if stone else 'rock')
        m.room('side-work-'+str(e),[[e-4.5,18,0],[e+4.5,30,3.2]])
        m.anchor('side-work-'+str(e),[e,24,0])
        m.route('side-work-return-'+str(e),[[24,24,0],[e,24,0],[24,24,0]])
    m.extra.update(function=kind,localPorts=opens,authority='unbound',newWing=True)
    R.emit(m);return m
def join(group,patches,created,extra_seams,extras=(),meta=None,outname=None):
    outname=outname or group+'-r3'
    root=R.ROOT/group;base=C.read(root/'assembly.json');old=C.read(root/'audit.json')
    replacement={a['old']:a for a in patches}
    patch_names={a['old']:a['cell']['pack'] for a in patches}
    old_ids={p['chunkId'] for p in base['placements'] if p['pack'] in replacement}
    base=copy.deepcopy(base)
    base['chunks']=[c for c in base['chunks'] if c['chunkId'] not in old_ids]
    base['placements']=[p for p in base['placements'] if p['pack'] not in replacement]
    base['portals']=[p for p in base['portals'] if p['a'] not in old_ids and p['b'] not in old_ids]
    # Preserve unchanged receipts, independently retest all old seams which
    # touch a changed variant. Determine side from original seam route.
    old_seams=[];preserved=[]
    for s in old['seams']+base.get('priorUnchangedSeams',[]):
        a,b=s['a'],s['b']
        if a in replacement or b in replacement:
            d=np.array(s['route'][1])-s['route'][0]
            side=('E' if d[0]>0 else 'W') if abs(d[0])>abs(d[1]) else ('N' if d[1]>0 else 'S')
            old_seams.append((patch_names.get(a,a),patch_names.get(b,b),s['point'],side))
        else:preserved.append(s)
    cells=[p['cell'] for p in patches]+created
    result=R.write_world(outname,base['world']['domains'][0]['domainId'],cells,base,extras,old_seams+extra_seams,dict(r2Base=group,priorUnchangedSeams=preserved,replacedVariants=patch_names,**(meta or {})))
    # Keep all unchanged R2 cell records and every selected C native support
    # sidecar, not just the variants newly emitted by R3.
    changed=list(result['newCells'])
    result['r3ChangedCells']=[p['pack'] for p in changed]
    result['newCells']=[c for c in base.get('newCells',[]) if c['pack'] not in replacement]+changed
    support={}
    for p in result['placements']:
        name=p['pack'];off=p.get('offsetENH',p.get('localOffset'))
        path=F.OUT/name/'placement-support.json'
        if path.is_file():
            support[p['chunkId']]=dict(chunkId=p['chunkId'],localSidecar='/models/world-v4/underground/native-fusion/'+name+'/placement-support.json',offsetENH=off,authority='unbound')
    result['physicalSupport']=list(support.values())
    result['supportReviewOnly']=[c['chunkId'] for c in result['chunks'] if c['chunkId'] not in support]
    C.dump(R.ROOT/outname/'assembly.json',result)
    audit=C.read(R.ROOT/outname/'audit.json');audit['preservedR2Seams']=len(preserved);audit['actualNewOrChangedCells']=len(cells);audit['newPhysicalCells']=len(created)
    audit['selectedNativeSupportRecords']=len(support)
    C.dump(R.ROOT/outname/'audit.json',audit)
    return result
def mine():
    domain='underground/mine';patches=[];created=[];seams=[]
    rows=[('r2-mine-repair-0-0','sorting',-61.5),('r2-mine-warehouse-0-1','warehouse',-13.5),('r2-mine-deep-stope-0-2','geology',34.5)]
    ns=[]
    for i,(old,kind,n) in enumerate(rows):
        m=patch(old,'W',[(24,5.)]);patches.append(dict(old=old,cell=cell(m,[-144,n,0],kind)))
        w=new('mine-west-'+kind,domain,kind,['E']+(['S'] if i else [])+(['N'] if i<2 else []),rail=True);ns.append(w.name)
        created.append(cell(w,[-192,n,0],kind))
        seams.append((w.name,m.name,[-144,n+24,0],'E'))
    for i in range(2):seams.append((ns[i],ns[i+1],[-168,-61.5+48*(i+1),0],'N'))
    old='r2-mine-iron-1-0';m=patch(old,'S',[(24,5.)]);patches.append(dict(old=old,cell=cell(m,[-96,-61.5,0],'iron')))
    w=new('mine-south-rest',domain,'rest',['N'],rail=False);created.append(cell(w,[-96,-109.5,0],'rest'))
    seams.append((w.name,m.name,[-72,-61.5,0],'N'))
    return join('mine',patches,created,seams,meta=dict(newWing='west ore processing loop and south rest/safety wing; old cart authority unchanged'))
def river():
    domain='underground/mine-2';patches=[];created=[];seams=[]
    ns=[]
    for y,old,kind in [(0,'r2-river-industrial','depot'),(1,'r2-river-repair','workshop')]:
        m=patch(old,'W',[(24,5.)]);patches.append(dict(old=old,cell=cell(m,[-48,48*y,0],kind)))
        w=new('river-west-'+kind,domain,kind,['E','N' if y==0 else 'S']);ns.append(w.name)
        created.append(cell(w,[-96,48*y,0],kind));seams.append((w.name,m.name,[-48,48*y+24,0],'E'))
    seams.append((ns[0],ns[1],[-72,48,0],'N'))
    old='r2-river-upstream';m=patch(old,'N',[(8,5.),(40,5.)]);patches.append(dict(old=old,cell=cell(m,[0,144,0],'upstream')))
    w=R.river_cell('river-upstream-source','upstream',{'S':[(8,5.),(40,5.)]})
    # Unique R2-style immutable ID generated by existing river_cell. It is
    # only selected by R3, not the old R2 assembly.
    created.append(cell(w,[0,192,0],'upstream-source'))
    seams.extend([(m.name,w.name,[8,192,0],'N'),(m.name,w.name,[40,192,0],'N')])
    return join('river',patches,created,seams,meta=dict(newWing='additional depot and workshop, fourth upper waterfall-source cluster; two bank seams'))
def city_district(name,kind,buildings,side):
    domain='underground/warrior-city';m=R.model(name,domain,'vki_rooms_dwarf.py');m.name=m.name.replace('r2-','r3-',1)
    opens=R.plain_open([side]);holes=[];places=[]
    for i,k in enumerate(buildings):
        e=3.5+32*i;n=29.5;w,d=(8,10) if k=='residence' else (9,9)
        holes.append((e,n,e+w,n+d));places.append((k,e,n,w,d))
    R.shell(m,opens,9.,holes,stone=True)
    m.native=[p for p in m.native if not any(a-1.5<p['position'][0]<c+1.5 and b-1.5<p['position'][1]<d+1.5 for a,b,c,d in holes)]
    for e in (8,16,32,40):
        B.table(m,'market-furniture',e,9,0,3,1.5);R.attach(m,'market-furniture','Prop_Brazier_Dwarf',e,13,0,tag='brazier')
    R.open_routes(m,opens)
    for j,(k,e,n,w,d) in enumerate(places):
        c=e+w/2;q=[[24,24,0],[c,24,0],[c,n-1.4,0]];m.route('house-approach-'+str(j),q+q[-2::-1]);m.portal('room','house-'+str(j),[c,n,0],1.4,2.25,'dynamicDoor')
    m.extra.update(function=kind,localPorts=opens,authority='unbound',buildings=places);R.emit(m);return m,places
def city():
    patches=[];created=[];seams=[];extras=[]
    specs=[('r2-city-market-0-0',[-51.5,-96,0],'W','west-trade',['bath','workshop']),('r2-city-residential-0-1',[-51.5,-48,0],'W','west-residential',['residence','guard']),('r2-city-civic-1-0',[-3.5,-96,0],'S','south-civic',[])]
    for old,off,side,kind,buildings in specs:
        m=patch(old,side,[(24,5.)]);patches.append(dict(old=old,cell=cell(m,off,kind)))
        dx,dy=R.DIR[side];wo=[off[0]+48*dx,off[1]+48*dy,0]
        w,places=city_district('city-'+kind,kind,buildings,R.OPP[side]);created.append(cell(w,wo,kind))
        p=L.offset_points([R.portalpoint(side)],off)[0];seams.append((m.name,w.name,p,side))
        for j,(k,e,n,wi,d) in enumerate(places):
            tag=w.name+'-house-'+str(j);extras.append(('r2-city-house-'+k,[wo[0]+e,wo[1]+n,0],tag));seams.append((w.name,tag,[wo[0]+e+wi/2,wo[1]+n,0],'N'))
    return join('city',patches,created,seams,extras,dict(newAccessibleBuildings=12,previousCBuildings=9,existingDonorHomes=2,actualMixedBuildingCandidates=23,donorPolicy='prior D donor thresholds retained; no duplicated donor binary'))
def ship():
    domain='underground/palace';m=R.model('palace-sealed-ship','underground/palace','vki_rooms_dwarf.py');m.name=m.name.replace('r2-','r3-',1)
    opens=R.plain_open(['E','S']);R.shell(m,opens,9.,holes=[(29,28,44,44)],stone=True)
    # Interior support is separate, normal gate is physically closed.
    m.native=[p for p in m.native if not (27<p['position'][0]<46 and 26<p['position'][1]<46)]
    m.slab('ship-deck',29,44,28,44,0,'iron',.36)
    m.wall('ship-hull',36.5,28,0,15,.48,4.4,'iron');m.wall('ship-hull',36.5,44,0,15,.48,4.4,'iron');m.wall('ship-hull',44,36,0,.48,16,4.4,'iron')
    for a,b in ((28,34.5),(37.5,44)):m.wall('ship-hull',29,(a+b)/2,0,.48,b-a,4.4,'iron')
    m.wall('ship-hull',29,36,3.1,.48,3,1.3,'iron')
    m.box('locked-ship-gate','iron',29,36,1.55,.26,3,3.1,'dynamic',False,'closed-ship-gate')
    m.box('ship-roof','iron',36.5,36,4.6,15,16,.4,'blocker')
    for e in (32,40):
        for n in (30.3,41.7):m.box('ship-equipment','iron',e,n,1.1,2.0,1.4,2.2,'blocker')
    B.table(m,'ship-equipment',41.7,36,0,1.4,2.4)
    for e in (32,37,41):m.lamp('ship-light',e,36,3.75)
    m.room('sealed-ship-interior',[[29,28,0],[44,44,4.4]])
    m.portal('room','sealed-ship-interior',[29,36,0],3,3.1,'dynamicDoor')
    R.open_routes(m,opens);m.anchor('locked-ship-view',[27.8,36,0])
    m.route('ship-exterior-return',[[24,24,0],[24,36,0],[27.8,36,0],[24,36,0],[24,24,0]])
    m.route('inside-inspection-only',[[30.2,36,0],[39.5,36,0],[30.2,36,0]])
    m.extra.update(function='sealed-ship',localPorts=opens,kinds={'locked-ship-gate':'dynamic-interactive'},authority='original core remains closed; inner route only isolated geometry inspection, no new collectible')
    R.emit(m)
    # Independent actual closed gate rays; no pass-through accepted.
    ch,r,c=R.placed_pack(m.name,[0,0,0])
    mesh=R.mesh_of(ch,[29,36,0]);o=np.array([[28.4,h,-n] for h in (.35,.95,1.65,2.7) for n in np.linspace(34.7,37.3,13)])
    directions=np.tile([1.,0,0],(len(o),1));d=np.full(len(o),np.inf)
    pts,ids,_=mesh.ray.intersects_location(o,directions,multiple_hits=True)
    for p,i in zip(pts,ids):
        t=np.dot(p-o[i],directions[i])
        if t>=0:d[i]=min(d[i],t)
    assert np.all(d<.8),d
    C.dump(F.SRC/m.name/'closed-gate-audit.json',dict(rays=len(d),failed=0,interiorInspectionOnly=True,authority='unbound'))
    return m
def palace():
    domain='underground/palace';patches=[];created=[];seams=[];ns=[]
    specs=[('r2-palace-archives-0-0','archives',-144),('r2-palace-treasury-0-1','treasury',-96),('r2-palace-ship-approach-0-2','sealed-ship',-48)]
    for i,(old,kind,n) in enumerate(specs):
        m=patch(old,'W',[(24,5.)]);patches.append(dict(old=old,cell=cell(m,[-58,n,0],kind)))
        w=ship() if i==2 else new('palace-west-'+kind,domain,kind,['E']+(['N'] if i<2 else [])+(['S'] if i else []),stone=True)
        created.append(cell(w,[-106,n,0],kind));ns.append(w.name);seams.append((w.name,m.name,[-58,n+24,0],'E'))
    for i in range(2):seams.append((ns[i],ns[i+1],[-82,-144+48*(i+1),0],'N'))
    return join('palace',patches,created,seams,meta=dict(lockedShip='separate physical closed gate, complete interior inspection route; original core and boss unchanged',oldStory='unbound'))
if __name__=='__main__':globals()[sys.argv[1]]()
