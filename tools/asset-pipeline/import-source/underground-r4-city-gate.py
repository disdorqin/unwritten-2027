"""Real arched gate/approach + split-core selection, offline only."""
from pathlib import Path
import importlib.util,copy,math
import numpy as np
s=importlib.util.spec_from_file_location('r3',Path(__file__).with_name('underground-scale-r3.py'));Q=importlib.util.module_from_spec(s);s.loader.exec_module(Q)
R,F,B,C=Q.R,Q.F,Q.B,Q.C
def solid(m,r,mat,faces,role='blocker',detail=False):
    p=np.array([v for f in faces for v in f]);lo=p.min(0);hi=p.max(0)
    m.parts.append(dict(region=r,mat=mat,c=((lo+hi)/2).tolist(),s=(hi-lo).tolist(),role=role,detail=detail,tag=None,faces=faces))
def arch(m,r,e,n,h,radius=3.4,spring=3.1,thick=.65,depth=.8,count=15,material='stone'):
    """Actual separate voussoir wedges. Conservative blockers only above standing route."""
    for side in (-1,1):
        x=e+side*(radius+thick/2)
        m.box(r,'stone',x,n,h+.25,thick+.45,depth+.25,.5,'blocker')
        for row in range(5):m.box(r,material,x,n,h+.50+(row+.5)*(spring-.5)/5,thick,depth,(spring-.5)/5,'blocker')
        m.box(r,'stone',x,n,h+spring-.08,thick+.28,depth+.2,.16,'blocker')
    for i in range(count):
        a=math.pi*i/count+.003;b=math.pi*(i+1)/count-.003
        cross=[(radius,a),(radius+thick,a),(radius+thick,b),(radius,b)]
        p=[[e+rr*math.cos(t),n-depth/2,h+spring+rr*math.sin(t)] for rr,t in cross]
        q=[[v[0],n+depth/2,v[2]] for v in p]
        solid(m,r,material,[p,q[::-1]]+[[p[i],q[i],q[(i+1)%4],p[(i+1)%4]] for i in range(4)])
def gate():
    m=R.model('city-palace-road','underground/warrior-city','vki_rooms_dwarf.py');m.name='r4-city-palace-road'
    ports={'N':[(24,5.)]};R.shell(m,ports,12.,stone=True);R.open_routes(m,ports)
    for n in (8,20,34):
        arch(m,'gate-arch',24,n,0,4.,3.5,.85,1.)
        for e in (17,31):R.attach(m,'statue-plinth','Prop_Statue_DwarfKing',e,n,0,0,(1.35,1.35,1.4),tag='statue')
    for e in (9,39):
        for n in (12,36):
            R.attach(m,'braziers','Prop_Brazier_Dwarf',e,n,0,tag='brazier');m.lamps.append([e,n,1.5]);B.table(m,'guard-station',e,n+4,0,2.2,1.2)
    for n in range(3,47,4):
        for e in (20.,28.):m.box('street-border','stone',e,n,.015,.30,3.85,.03,'decor',True)
    p=[[24,24,0],[24,4,0]];m.route('palace-approach-return',p+p[-2::-1]);m.anchor('palace-road-stand',[24,4,0]);m.anchor('reserved-boundary',[24,0,0])
    m.extra.update(function='city-palace-approach',localPorts=ports,authority='unbound; receiving south wall stays physically closed')
    R.emit(m);return m
def main():
    old='r3-city-south-civic';m=Q.patch(old,'S',[(24,5.)]);w=gate()
    out=Q.join('city-r3',[dict(old=old,cell=Q.cell(m,[-3.5,-144,0],'civic'))],[dict(pack=w.name,offset=[-3.5,-192,0],kind='palace-road',opens={})],[(w.name,m.name,[20.5,-144,0],'N')],meta=dict(newAccessibleBuildings=12,previousCBuildings=9,existingDonorHomes=2,actualMixedBuildingCandidates=23,newWing='connected arched palace road; old palace seam unbound'),outname='city-r4-unsplit')
    split=C.read(B.SRC/'r4/city-split/assembly.json');s0=split['splitSelection'];oldid=s0['oldChunk'];ids=set(s0['replacementChunks'])
    for field in ('chunks','placements','physicalSupport'):out[field]=[c for c in out[field] if c['chunkId']!=oldid]+[c for c in split[field] if c['chunkId'] in ids]
    def remap(p):
        p=copy.deepcopy(p)
        for k in ('a','b'):
            owner=s0['replacementChunks'][0 if p['point'][0]<33 else 1]
            if p[k]==oldid:p[k]=owner
            elif p[k].startswith('city/'):p[k]=owner+'/'+p[k].split('/',1)[1]
        return p
    out['portals']=[remap(p) for p in out['portals']]+[p for p in split['portals'] if p['a'] in ids and p['b'] in ids]
    out['world']['worldId']='uw.c.r4.city';out['world']['domains'][0]['chunks']=[c['chunkId'] for c in out['chunks']]
    out['splitSelection']=s0;out['donorAdapter']='r4/donor-adapter/index.json'
    assert len(out['chunks'])==36 and all(max(c['bounds']['max'][i]-c['bounds']['min'][i] for i in (0,1))<=64 for c in out['chunks'])
    dest=R.ROOT/'city-r4';dest.mkdir(parents=True,exist_ok=True)
    C.dump(dest/'assembly.json',out);C.dump(dest/'audit.json',dict(candidateOnly=True,newWing='scale-r2/city-r4-unsplit/audit.json',splitCore='r4/city-split/audit.json',donorAdapter='r4/donor-adapter/index.json',chunks=len(out['chunks']),allPlanarChunksWithin64m=True,authority='unbound'))
    print('CITY_R4',len(out['chunks']),flush=True)
if __name__=='__main__':main()
