"""Offline integrated routes to return cage and guard chamber.
Keep previous standalone candidates and all protected old gameplay. No mount."""
from pathlib import Path
import importlib.util,copy,math
import numpy as np
import trimesh
def load(name,file):
    spec=importlib.util.spec_from_file_location(name,Path(__file__).with_name(file))
    m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m);return m
Z=load('finish','underground-finish.py');F,B,C=Z.F,Z.B,Z.F.C
L=load('link','underground-mine-camp-link.py')
R=load('audit','underground-round3-audit.py')
def cut_rear(m,n,x,lo,hi,height,width,base=0):
    old=list(m.parts);m.parts=[];count=0
    for p in old:
        e,y,h=p['c'];w,d,t=p['s']
        if p['role']=='blocker' and p['mat']=='rock' and abs(y-n)<.001 and abs(w-(hi-lo))<.001 and abs(t-height)<.001:
            for a,b in ((lo,x-width/2),(x+width/2,hi)):
                m.wall(p['region'],(a+b)/2,n,base,b-a,d,height,'rock')
            m.wall(p['region'],x,n,base+3.5,width,d,height-3.5,'rock');count+=1
        else:m.parts.append(p)
    assert count==1,(m.name,count)
def corridor(name,domain,length):
    m=B.Model(name,domain,'vki_rooms_mine.py');m.native=[]
    m.slab('passage',-1.7,1.7,0,length,0,'stone')
    for e in (-1.86,1.86):m.wall('passage',e,length/2,0,.32,length,4.2,'rock')
    for i in range(math.ceil(length/1.5)):
        a=i*1.5;b=min(length,a+1.5)
        m.box('passage','rock',0,(a+b)/2,4.4,3.72,b-a,.4,'blocker')
        for e,yaw in ((-1.84,-90),(1.84,90)):
            F.attach(m,'passage','Rock_Cave_FFOO_'+('ABC'[i%3]),e,(a+b)/2,0,yaw,((b-a)/1.5,.55,1.4),tag='rock-facing')
    for n in (1.5,length-1.5):
        F.attach(m,'passage','Prop_Mine_Set_Lamp',0,n,0,0,(1.11,1,3.7/2.61),tag='timber')
        m.lamps.append([1.1,n,2.55])
    m.room('passage',[[-1.7,0,0],[1.7,length,4.2]])
    m.anchor('entry',[0,.4,0]);m.anchor('return',[0,length-.4,0])
    m.route('return-corridor',[[0,.4,0],[0,length-.4,0],[0,.4,0]])
    m.portal('in','passage',[0,0,0],3.4,3.5);m.portal('passage','out',[0,length,0],3.4,3.5)
    return m
def campus():
    m=Z.campus();m.name='camp-campus-return-linked'
    cut_rear(m,27,49,0,52,8,3.4)
    # Remove actual rock facing instances from the aperture only.
    m.native=[p for p in m.native if not(p['tag']=='camp-rock' and p['position'][1]>26 and abs(p['position'][0]-49)<2.5)]
    m.route('return-station-aperture',[[50,23,0],[49,23,0],[49,26.6,0],[49,23,0],[50,23,0]])
    m.portal('rear','return-link',[49,27,0],3.4,3.5);return m
def palace():
    m=Z.palace();m.name='palace-processional-linked'
    # Side passage from west of the still-closed central sealed gate. The
    # old central gate and its blockers stay byte-for-byte in the recipe.
    cut_rear(m,40,2.5,0,28,7.8,3.4)
    p=[[14,.65,0],[14,36,0],[2.5,36,0],[2.5,39.6,0]]
    m.route('guard-wing-approach',p+p[-2::-1])
    m.portal('rear','guard-link',[2.5,40,0],3.4,3.5);return m
def add(comb,chunks,meshes,placed,rooms,portals,name,off):
    base,m,r,c=L.load_pack(name,True);chunk=L.positioned_chunk(base,m,name,off)
    chunks.append(chunk);L.add_collision_model(comb,c,off,name)
    assets={a['assetId']:a for a in chunk['assets']}
    for inst in chunk['instances']:meshes.append(L.instance_mesh(assets[inst['assetId']],inst))
    placed.append(dict(pack=name,offsetENH=off,chunkId=chunk['chunkId'],source='native-fusion'))
    rooms.extend(dict(id=name+'/'+x['id'],bounds=L.offset_points(x['bounds'],off)) for x in r['rooms'])
    for p in r['portals']:
        q=copy.deepcopy(p);q['a']=name+'/'+p['a'];q['b']=name+'/'+p['b'];q['point']=L.offset_points([p['point']],off)[0];portals.append(q)
    return r
def emit(name,domain,configs,route_builder,extra_portals):
    comb=B.Model(name,domain,'vki_rooms_mine.py');chunks=[];meshes=[];placed=[];rooms=[];portals=[];recipes={}
    for pack,off in configs:recipes[pack]=add(comb,chunks,meshes,placed,rooms,portals,pack,off)
    for id,p in route_builder(recipes):comb.route(id,p)
    count=B.validate(comb)
    full=trimesh.util.concatenate(meshes);ray=F.ray_audit(full,comb.routes)
    out=B.SRC/'native-assembly'/name
    for a,b,p in extra_portals:portals.append(dict(a=a,b=b,point=p,width=3.4,height=3.5,authority='unbound'))
    C.dump(out/'assembly.json',dict(schemaVersion=1,candidateOnly=True,coordinateFrame='local ENH only; no old anchors moved',placements=placed,chunks=chunks,rooms=rooms,portals=portals,world=dict(schemaVersion=1,worldId='uw.c.'+name,domains=[dict(domainId=domain,legacyDomainId=domain,chunks=[x['chunkId'] for x in chunks])]),authority='unmounted; original gameplay, permissions, doors and dynamic support remain authoritative'))
    C.dump(out/'placement-support.json',dict(schemaVersion=1,assetId='uw.c.'+name,source='independent transformed local support',floors=[C.box(*B.bounds(p)) for p in comb.parts if p['role']=='floor'],colliders=[C.box(*B.bounds(p)) for p in comb.parts if p['role']=='blocker']))
    C.dump(out/'route-audit.json',dict(pathSamples=count,triangleRayAudit=ray,failed=0,paths=comb.routes,meshTriangles=len(full.faces),scope='actual full assembly routes; offline'))
    print('CONNECTED',name,len(chunks),count,ray['rays'],len(full.faces),flush=True)
def main():
    m=campus();F.emit(m);F.emit(corridor('camp-return-link',m.domain,6))
    config=[('mine-m1',[0,0,0]),('mine-camp-link',[33,10.5,0]),(m.name,[39,5,0])]
    for p in m.extra['layoutPlacements']:config.append((p['assetPack'],L.offset_points([p['localOffset']],[39,5,0])[0]))
    config += [('camp-return-link',[88,32,0]),('return-cage-station',[79,38,0])]
    def routes(r):
        # Main street and eastern alley remain on actual floors. Continue
        # through the physical rear aperture and the six metre connector.
        p=[[.6,10.5,0],[39.7,10.5,0],[89,10.5,0],[89,28,0],[88,28,0],[88,31.6,0],[88,38.6,0]]
        q=p+L.offset_points([[9,6.9,0],[11,6.9,0],[9,6.9,0],[9,8.1,0]],[79,38,0])
        yield 'mine-camp-recall-and-return',q+q[-2::-1]
        q=p+L.offset_points([[5,2,0],[5,16.6,0],[13,16.6,0],[13,2,0],[9,.65,0]],[79,38,0])
        yield 'mine-camp-station-service-return',q+q[-2::-1]
    emit('mine-camp-return-connected',m.domain,config,routes,[(m.name+'/rear','camp-return-link/passage',[88,32,0]),('camp-return-link/passage','return-cage-station/waiting',[88,38,0])])
    m=palace();F.emit(m);F.emit(corridor('palace-guard-link',m.domain,6))
    config=[(m.name,[0,0,0]),('palace-guard-link',[2.5,40,0]),('guard-vault-ring',[-15.5,46,0])]
    def routes(r):
        p=[[14,.65,0],[14,36,0],[2.5,36,0],[2.5,39.6,0],[2.5,46.8,0]]
        for route in r['guard-vault-ring']['routes']:
            q=p+L.offset_points(route['points'][1:],[ -15.5,46,0])
            yield 'palace-'+route['id'],q+p[-2::-1]
    emit('palace-guard-connected',m.domain,config,routes,[(m.name+'/rear','palace-guard-link/passage',[2.5,40,0]),('palace-guard-link/passage','guard-vault-ring/ante',[2.5,46,0])])
if __name__=='__main__':main()
