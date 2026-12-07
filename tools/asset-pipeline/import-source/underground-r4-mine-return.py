"""C4-1/2 second physically connected dry return route. No new shaft.
Only candidate crystal east boundary and return-station rear wall are
changed; all locked cage state, rail network and old geometry retained."""
from pathlib import Path
import importlib.util,copy,math
s=importlib.util.spec_from_file_location('r3',Path(__file__).with_name('underground-scale-r3.py'));Q=importlib.util.module_from_spec(s);s.loader.exec_module(Q)
R,F,B,C=Q.R,Q.F,Q.B,Q.C
def open_boundary(old,new,axis,value,center,width,roof,region):
    m=Q.model_from(old);m.name=new
    p=next(p for p in m.parts if p['region']==region and p['role']=='blocker' and abs(p['c'][axis]-value)<1e-6 and p['s'][1-axis]>width)
    m.parts.remove(p);lo,hi=B.bounds(p);t=p['s'][axis];mat=p['mat']
    for a,b in [(lo[1-axis],center-width/2),(center+width/2,hi[1-axis])]:
        if b-a<=1e-6:continue
        c=[0.,0.];s0=[0.,0.];c[axis]=value;c[1-axis]=(a+b)/2;s0[axis]=t;s0[1-axis]=b-a
        m.wall(region,*c,lo[2],*s0,hi[2]-lo[2],mat)
    c=[0.,0.];s0=[0.,0.];c[axis]=value;c[1-axis]=center;s0[axis]=t;s0[1-axis]=width
    m.wall(region,*c,3.5,*s0,roof-3.5,mat)
    # Remove only wall facing overlapping the newly authored aperture.
    kept=[]
    for r in m.native:
        a,b=r['bounds']
        if a[axis]<=value+.3 and b[axis]>=value-.3 and a[1-axis]<center+width/2 and b[1-axis]>center-width/2 and r['tag']=='rock-face':continue
        kept.append(r)
    m.native=kept
    m.extra.update(previousVariant=old,authority='unbound',localPorts={})
    return m
def crystal():
    m=open_boundary('crystal-hall','r4-crystal-return-linked',0,24,5,3.4,7.,'shell')
    p=[[19,9,0],[19,5,0],[23.35,5,0]]
    m.route('east-return-spur',p+p[-2::-1]);m.anchor('east-return',[23.35,5,0]);m.portal('east','return-bypass',[24,5,0],3.4,3.5)
    R.emit(m);return m
def station():
    m=open_boundary('return-cage-station','r4-return-station-rear-linked',1,18,9,3.4,5.6,'shell')
    p=[[9,16.6,0],[9,17.35,0]];m.route('rear-service-return',p+p[-2::-1])
    m.anchor('rear-exit',[9,17.35,0]);m.portal('rear-service','return-bypass',[9,18,0],3.4,3.5)
    R.emit(m);return m
def straight(name,length):
    m=B.Model(name,'underground/mine','vki_rooms_mine.py');m.native=[]
    m.slab('walk',0,length,-1.7,1.7,0,'stone')
    for n in (-1.86,1.86):m.wall('walls',length/2,n,0,length,.32,3.8,'rock')
    m.box('roof','rock',length/2,0,4.,length,3.72,.4,'blocker')
    for e in range(4,int(length)-2,6):
        # Actual timber support at both sides of the dry path.
        for n in (-1.56,1.56):
            m.box('supports','beam',e,n,1.75,.32,.25,3.5,'blocker')
            m.box('supports','iron',e,n,1.5,.35,.30,.11,'blocker')
        m.box('supports','beam',e,0,3.6,.36,3.4,.3,'blocker')
        m.lamp('lamps',e,1.35,2.8)
    m.room('walk',[[0,-1.7,0],[length,1.7,3.5]])
    m.anchor('in',[.65,0,0]);m.anchor('out',[length-.65,0,0])
    m.route('dry-return',[[.65,0,0],[length-.65,0,0],[.65,0,0]])
    m.portal('in','walk',[0,0,0],3.4,3.5);m.portal('walk','out',[length,0,0],3.4,3.5)
    m.extra.update(function='crystal-station-dry-bypass',authority='unbound')
    R.emit(m);return m
def elbow():
    m=B.Model('r4-mine-return-elbow','underground/mine','vki_rooms_mine.py');m.native=[]
    m.slab('walk',0,3.4,0,4.2,0,'stone')
    m.wall('walls',3.56,2.1,0,.32,4.2,3.8,'rock')
    m.wall('walls',1.7,4.36,0,3.4,.32,3.8,'rock')
    m.wall('walls',-.16,.4,0,.32,.8,3.8,'rock')
    m.box('roof','rock',1.7,2.1,4.,3.72,4.2,.4,'blocker')
    m.lamp('lamps',2.8,3.7,2.9)
    m.room('bend',[[0,0,0],[3.4,4.2,3.8]])
    p=[[.65,2.5,0],[1.7,2.5,0],[1.7,.65,0]]
    m.route('elbow-return',p+p[-2::-1]);m.anchor('west',p[0]);m.anchor('south',p[-1])
    m.portal('west','bend',[0,2.5,0],3.4,3.5);m.portal('bend','south',[1.7,0,0],3.4,3.5)
    m.extra.update(function='crystal-station-dry-bypass',authority='unbound')
    R.emit(m);return m
def main():
    x=crystal();y=station()
    a=straight('r4-mine-return-west',32.);b=straight('r4-mine-return-east',30.3);c=elbow()
    patches=[dict(old='crystal-hall',cell=Q.cell(x,[0,53.5,0],'crystal')),dict(old='return-cage-station',cell=Q.cell(y,[79,38,0],'return'))]
    # Q.cell only needs localPorts on grid-derived rooms, add explicit
    # portals to the separately authored irregular connector records.
    created=[dict(pack=m.name,offset=o,kind='dry-bypass',opens={}) for m,o in [(a,[24,58.5,0]),(b,[56,58.5,0]),(c,[86.3,56,0])]]
    seams=[(x.name,a.name,[24,58.5,0],'E'),(a.name,b.name,[56,58.5,0],'E'),(b.name,c.name,[86.3,58.5,0],'E'),(y.name,c.name,[88,56,0],'N')]
    result=Q.join('mine-r3-reviewed',patches,created,seams,meta=dict(railGraph='retains exact selected R3 rail graph; none of the new dry bypass is a new rail arm',newWing='second physically connected crystal-to-existing-station dry retreat',originalShaftAuthority='unbound; original cage unchanged'),outname='mine-r4')
    old=C.read(F.SRC/'return-cage-station'/'recipe.json')
    gate=lambda m:[p for p in m['parts'] if 'gate' in p['region'] or 'cage' in p['region']]
    assert gate(old)==gate(C.read(F.SRC/y.name/'recipe.json'))
    print('C4_MINE_LOOP',len(result['chunks']),len(seams),flush=True)
if __name__=='__main__':main()
