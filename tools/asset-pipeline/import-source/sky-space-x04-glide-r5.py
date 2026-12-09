"""X04 gated south launch notch in the existing R4 island. Original
baked GLB and receipt retained; replace only its selected instance.
No new authority, no terrain changes, no additional world."""
from sky_space_r2_common import *
METAL=[87,104,114,255];TRIM=[186,153,80,255];DARK=[47,62,73,255]
folder=BASE/'alien/x04-garden-pillar-sanctuary';d=load(folder/'index.json')
p=Pack('alien',folder.name,d['domainId'])
for f in d['chunks']:
    c=load(folder/f);p.reuse(c['assets'])
    kept=[i for i in c['instances'] if i['instanceId']!='r4-raised-island' and not i['instanceId'].startswith('r5-glide-')]
    p.cells[c['chunkId']]=kept;p.placed.extend(kept)
p.stats=load(folder/'asset-stats.json')
def island(lod):
    m=Mesh();colors=[[72,94,92,255],[91,118,101,255],[107,128,105,255]]
    rings=[(0,8,6),(-3.5,7.3,5.5),(-9,3.2,2.4),(-13,.35,.3)]
    count=12 if lod==0 else 8
    for k in range(3):
        z,r,t=rings[k];zz,rr,tt=rings[k+1]
        for j in range(count):
            a=2*math.pi*j/count;b=2*math.pi*(j+1)/count
            m.face([[r*math.cos(a),t*math.sin(a),z],[r*math.cos(b),t*math.sin(b),z],[rr*math.cos(b),tt*math.sin(b),zz],[rr*math.cos(a),tt*math.sin(a),zz]],colors[(j+k)%3])
    m.box([0,0,-.18],[16,12,.36],[115,139,113,255],obstacle=False)
    for s in [-1,1]:
        m.box([s*7.85,0,.55],[.15,12,1.10],METAL)
        m.box([s*5.7,2.2,.35],[2.6,2.8,.70],[76,113,91,255])
    m.box([-5,-5.85,.55],[6,.15,1.10],METAL)
    # keep the original 4m ramp aperture, preserve all other guard runs;
    # new 3.4m aperture is guarded by two independent closed leaves.
    for a,b in [(2,3.3),(6.7,8)]:
        m.box([(a+b)/2,-5.85,.55],[b-a,.15,1.10],METAL)
    m.box([0,5.85,.55],[16,.15,1.10],METAL)
    for x in [-5.5,5.5]:
        for n in [1.,3.]:
            m.box([x,n,.85],[.28,.28,1.15],[112,86,55,255])
            m.box([x,n,1.65],[1.65,1.65,.7],[67,132,86,255])
    # non-raised floor inlays (not support owner). Keep the staged lane clear.
    for e in [3.55,6.45]:
        m.face([[e-.08,-5.65,.008],[e+.08,-5.65,.008],[e+.08,-2.6,.008],[e-.08,-2.6,.008]],TRIM)
    return m
m=island(0);id=p.make('r5-glide-island',m,island(1),{'kind':'actual R4 rock shell and deck with revised south guard, independent closed gate leaves','polygonENH':[[-8,-6,0],[8,-6,0],[8,6,0],[-8,6,0]],'guardBoxes':m.boxes,'closedGateIds':['r5-glide-left','r5-glide-right'],'floorUnchanged':True,'launchPermission':False},True)
p.place(id,'r5-glide-island',[270,286,48])
for poi in d['pois']:
    if poi['id']=='r4-raised-island':poi['instanceId']='r5-glide-island'
# Leaf pivots lie at the edge of the opening. Closed both wings meet;
# inward open leaves run along opposite sides of the lane.
m=Mesh()
m.box([.85,0,.55],[1.70,.12,1.10],METAL)
m.box([.85,0,.97],[1.70,.17,.11],TRIM)
m.box([.07,0,.55],[.12,.20,1.10],DARK)
id=p.make('r5-glide-leaf',m,m,{'kind':'independent actual gate leaf local pivot at origin','boxes':m.boxes,'closedByDefault':True,'permission':'unbound; do not authorize flight from geometry'},False,kind='dynamic-interactive')
poses=d['openLeafPoses'];default={}
for name,e,closed,op in [('left',273.3,0,math.pi/2),('right',276.7,math.pi,math.pi/2)]:
    label='r5-glide-'+name;pos=[e,280.15,48]
    r=p.place(id,label,pos,closed,state='candidate.x04.glide.'+name)
    default[label]=r['transform'];poses[label]={'position':pos,'rotation':yawq(op),'scale':[1,1,1]}
d['routes']=[r for r in d['routes'] if r['id']!='r5-glide-staging']+[{'id':'r5-glide-staging','pointsENH':[[270,286,48],[270,283,48],[275,283,48],[275,280.4,48]],'return':'same ramp; geometry only; gate closed in production candidate'}]
d['r4GlideCandidate']={'stagingENH':[275,280.4,48],'edgeENH':[275,280,48],'headingRadians':math.pi,'landingSurveyENH':[275,164,28],'minimumDrop':20,'guardClosed':True,'defaultGatePoses':default,'testOpenGatePoses':{k:poses[k] for k in default},'status':'new physical gated lane; only offline flight witness, no domain or launch authority','retiredAsset':'uw.alien.x04-garden-pillar-sanctuary.r4-raised-island'}
p.finish(d)
