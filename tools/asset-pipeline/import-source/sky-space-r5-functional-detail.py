"""R5 final functional island accents, on existing island support only."""
from sky_space_r2_common import *
p=Pack('sky','civic-r3','sky');d=load(p.src/'index.json')
for f in d['chunks']:
    c=load(p.src/f);p.reuse(c['assets']);items=[i for i in c['instances'] if not i['instanceId'].startswith('r5-func-')]
    if items:p.cells[c['chunkId']]=items;p.placed.extend(items)
p.stats={k:v for k,v in load(p.src/'asset-stats.json').items() if '.r5-func-' not in k}
stone=[160,157,137,255];wood=[110,79,48,255];green=[68,124,71,255];leaf=[111,155,70,255];soil=[93,74,50,255];iron=[76,91,103,255]
def nursery(lod):
    m=Mesh()
    for e in [-3.8,3.8]:
        m.box([e,0,.32],[2.5,7,.64],stone);m.box([e,0,.68],[2.15,6.7,.1],soil)
        for n in np.linspace(-2.9,2.9,7 if lod==0 else 3):
            for u in [-.55,.55] if lod==0 else [0]:
                m.box([e+u,float(n),.9],[.18,.18,.44],wood,obstacle=False)
                m.box([e+u,float(n),1.12],[.75,.75,.48],green,math.pi/4,False)
                m.box([e+u,float(n),1.33],[.45,.46,.24],leaf,obstacle=False)
        for n in [-3.5,3.5]:
            m.box([e,n,1.65],[.24,.24,3.3],wood)
        m.box([e,0,3.2],[.27,7.2,.25],wood)
    for n in np.linspace(-3.5,3.5,7 if lod==0 else 3):
        m.box([0,float(n),3.22],[8,.16,.21],wood)
    return m
def yard(lod):
    m=Mesh()
    for e in [-3.8,3.8]:
        for n in [-3.5,3.5]:
            m.box([e,n,.17],[.8,.8,.34],stone);m.box([e,n,1.85],[.27,.27,3.05],wood)
        m.box([e,0,3.4],[.32,7.8,.32],wood)
        for k in range(4 if lod==0 else 2):
            m.box([e,-2.4+k*1.5,.55],[1.65,1.3,1.1],wood)
            m.box([e,-2.4+k*1.5,1.12],[1.74,1.35,.10],iron)
    for n in [-3.5,0,3.5]:
        m.box([0,n,3.5],[8.2,.30,.30],wood)
    for s in [-1,1]:
        m.face([[-4.45,0,4.8],[4.45,0,4.8],[4.45,s*3.95,3.65],[-4.45,s*3.95,3.65]],[100,130,124,255])
    return m
ids={}
for name,fn in [('nursery',nursery),('yard',yard)]:
    m=fn(0);ids[name]=p.make('r5-func-'+name,m,fn(1),{'kind':'solid furnishing on existing terrain','boxes':m.boxes,'terrainOwnsSupport':True,'authority':False},False,kind='repeated-static')
sel=load(BASE/'review-d-r3/selection.json');occupied=[]
for pkg,files in sel['packages'].items():
    if not pkg.startswith('sky/'):continue
    for f in files:
        c=load(ROOT/f['path']);A={x['assetId']:x for x in c['assets']}
        for i in c['instances']:
            if i['instanceId'].startswith('r5-func-'):continue
            a=A[i['assetId']];b=a['visual']['bounds'];t=i['transform'];q=t['rotation'];s=t['scale']
            box=aabb(b,t['position'],2*math.atan2(q[1],q[3]),(s[0],s[2],s[1]))
            # terrain slabs and bridge walking surface are not occupied space
            if box['max'][2]<=750.1 or '-terrain-' in i['instanceId']:continue
            occupied.append((i['instanceId'],box))
placements=[]
for name,candidates,origin in [('nursery',[(218,220),(220,256),(166,266),(164,286),(240,260)],(128,192)),('yard',[(338,48),(370,22),(420,44),(425,88),(386,104)],(320,0))]:
    count=0
    for e,n in candidates:
        pos=[e,n,750];b=aabb(p.assets[ids[name]]['visual']['bounds'],pos,0)
        # conservative inner octagon; never place at cliff edge
        x,y=e-origin[0],n-origin[1]
        if min(x,y,128-x,128-y)<10:continue
        hits=[k for k,c in occupied if all(c['min'][j]<b['max'][j]+.4 and c['max'][j]>b['min'][j]-.4 for j in [0,1])]
        if hits:print('skip',name,pos,hits[:5]);continue
        label='r5-func-'+name+'-'+str(count);p.place(ids[name],label,pos)
        occupied.append((label,b));placements.append({'id':label,'positionENH':pos,'kind':name});count+=1
        if count==2:break
    assert count==2,(name,count)
d['r5FunctionalDetail']={'placements':placements,'prototypeCount':2,'existingIslandsOnly':True,'newGameplay':False}
p.finish(d)
