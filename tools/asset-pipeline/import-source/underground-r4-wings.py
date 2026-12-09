"""R4 missing functional wings (not arbitrary footprint padding).
Each new wing connects to existing selected rooms; old permissions unchanged."""
from pathlib import Path
import importlib.util,sys,math
s=importlib.util.spec_from_file_location('r3',Path(__file__).with_name('underground-scale-r3.py'));Q=importlib.util.module_from_spec(s);s.loader.exec_module(Q)
R,F,B,C=Q.R,Q.F,Q.B,Q.C
def pipe(m,r,e,n,h,length,axis='N'):
    # Existing iron material; real pipes and collars above/away from routes.
    m.box(r,'iron',e,n,h,.28 if axis=='N' else length,length if axis=='N' else .28,.28,'blocker')
    for d in (-length/3,0,length/3):
        m.box(r,'iron',e+(d if axis=='E' else 0),n+(d if axis=='N' else 0),h,.42 if axis=='N' else .15,.15 if axis=='N' else .42,.42,'blocker')
def river_room(kind,ports):
    m=R.model('river-east-'+kind,'underground/mine-2','vki_rooms_water.py');m.name=m.name.replace('r2-','r4-',1)
    R.shell(m,ports,7.5);R.open_routes(m,ports)
    # Distinct maintenance halls, actual equipment on stone pedestals,
    # rusted overhead pipe manifold and accessible valve stands.
    for e in (10,29):
        for n in (9,36):
            m.box('machine-plinth','stone',e,n,.16,4,3,.32,'blocker')
            m.box('pump-body','iron',e,n,1.1,2.7,1.6,1.55,'blocker')
            m.prism('pump-wheel','iron',e,n,1.9,.62,.62,.16,12,role='decor')
            pipe(m,'pipe-risers',e,n,3.0,2.8,'N')
        pipe(m,'pipe-header',e,24,5.1,38)
    for j,p in enumerate([[14,24,0],[24,16,0],[33,24,0]]):
        m.anchor('maintenance-'+str(j+1),p);m.route('maintenance-return-'+str(j+1),[[24,24,0],p,[24,24,0]])
    for e,n in ((5,8),(43,8),(5,40),(43,40)):
        R.attach(m,'equipment','Prop_Mine_ToolRack' if kind=='pump' else 'Prop_Mine_Cart_Ore',e,n,0,tag='fixed-equipment-preview')
    m.extra.update(localPorts=ports,function=kind,authority='unbound; old pump/ferry authority retained')
    R.emit(m);return m
def gallery():
    m=B.Model('r4-river-east-dry-gallery','underground/mine-2','vki_rooms_water.py');m.native=[]
    m.slab('walk',-1.7,1.7,0,48,0,'stone')
    for e in (-1.86,1.86):m.wall('wall',e,24,0,.32,48,4.5,'rock')
    m.box('roof','rock',0,24,4.7,3.72,48,.4,'blocker')
    for n in range(4,46,6):
        for e in (-1.55,1.55):m.box('ribs','beam',e,n,1.95,.24,.3,3.9,'blocker')
        m.box('ribs','beam',0,n,4.05,3.4,.3,.3,'blocker');m.lamp('lantern',1.3,n,2.95)
    for e in (-1.22,1.22):pipe(m,'dry-pipe',e,24,3.75,46)
    m.room('dry-gallery',[[-1.7,0,0],[1.7,48,4.5]])
    m.anchor('in',[0,.65,0]);m.anchor('out',[0,47.35,0]);m.route('dry-return',[[0,.65,0],[0,47.35,0],[0,.65,0]])
    m.portal('in','dry-gallery',[0,0,0],3.4,3.5);m.portal('dry-gallery','out',[0,48,0],3.4,3.5)
    m.extra.update(function='dry-bypass-gallery',authority='unbound')
    R.emit(m);return m
def river():
    patches=[];created=[];seams=[]
    for old,y,kind,ns in [('r2-river-downstream',0,'pump','N'),('r2-river-gorge',96,'transfer','S')]:
        m=Q.patch(old,'E',[(24,5.)]);m.name=m.name # retain immutable patched variant
        patches.append(dict(old=old,cell=Q.cell(m,[0,y,0],kind)))
        w=river_room(kind,{'W':[(24,5.)],ns:[(40,3.4)]})
        created.append(dict(pack=w.name,offset=[48,y,0],kind=kind,opens={}))
        seams.append((m.name,w.name,[48,y+24,0],'E'))
    g=gallery();created.append(dict(pack=g.name,offset=[88,48,0],kind='dry-bypass',opens={}))
    seams.extend([(created[0]['pack'],g.name,[88,48,0],'N'),(g.name,created[1]['pack'],[88,96,0],'N')])
    return Q.join('river-r3',patches,created,seams,meta=dict(newWing='east pump/transfer and separate long dry loop, six maintenance stands; existing water unchanged'),outname='river-r4')
def palace():
    domain='underground/palace';patches=[];created=[];seams=[];names=[]
    specs=[('r2-palace-palace-wing-2-0','ritual',-144),('r2-palace-guard-2-1','guard',-96),('r2-palace-rest-2-2','treasury',-48)]
    for i,(old,kind,n) in enumerate(specs):
        m=Q.patch(old,'E',[(24,5.)]);patches.append(dict(old=old,cell=Q.cell(m,[38,n,0],kind)))
        w=Q.new('palace-east-'+kind,domain,kind,['W']+(['S'] if i else [])+(['N'] if i<2 else []),stone=True)
        names.append(w.name);created.append(Q.cell(w,[86,n,0],kind))
        seams.append((m.name,w.name,[86,n+24,0],'E'))
    for i in range(2):seams.append((names[i],names[i+1],[110,-144+48*(i+1),0],'N'))
    return Q.join('palace-r3',patches,created,seams,meta=dict(newWing='east ritual, guard readiness and treasury ring; original guard and sealed core remain sole old anchors'),outname='palace-r4')
if __name__=='__main__':globals()[sys.argv[1]]()
