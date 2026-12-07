"""Three additive detail packs, no new cells, no replacement of R5 accepted assets.
Only incremental GLBs and independent support. Verify the exact combined
selected R5 room, not the overlay in isolation. No authority."""
from pathlib import Path
import importlib.util,copy,math,sys
import numpy as np
import trimesh
s=importlib.util.spec_from_file_location('art',Path(__file__).with_name('underground-r5-art.py'));A=importlib.util.module_from_spec(s);s.loader.exec_module(A)
R,F,B,C,G=A.R,A.F,A.B,A.C,A.G
D=B.SRC/'c6-pre';L=R.L
SPECS=[('mine','r3-mine-west-warehouse','warehouse'),('city','warrior-wall-loop','upper-wall'),('palace','r5-palace-sealed-ship','ship'),('river','river-transfer','river-seam')]
def warehouse(m):
    # Distinct rack rows, each with real feet and shelves, keep the
    # full E/N rail axes and both 24m cross-aisles unobstructed.
    for e in (8,40):
        for n in (20.0,28.0):
            for x in (-2.6,0,2.6):
                for y in (-.48,.48):m.box('rack-uprights','iron',e+x,n+y,1.25,.12,.12,2.5,'blocker')
            for h in (.32,1.20,2.10):
                m.box('rack-shelves','wood',e,n,h,5.5,1.1,.12,'blocker')
                for k in (-1.6,0,1.6):
                    m.box('cargo-crates','wood',e+k,n,h+.31,.95,.82,.50,'blocker')
                    for x in (-.32,.32):m.box('cargo-crates','iron',e+k+x,n-.43,h+.31,.08,.035,.51,'decor',True)
        m.lamps.append([e,22.0,2.85])
    m.room('warehouse-access',[[3.5,18,0],[44.5,30,3.2]])
def upper(m):
    # Existing 2-stair wall-walk stays at H=3. Add actual carved parapet
    # caps, shield niches and sconces along rear (not across the stairs).
    for e in (6.0,9.0,12.0,15.0,18.0,21.0,24.0):
        m.box('parapet-coping','stone',e,19.95,4.45,.82,.43,.14,'decor')
        m.box('parapet-relief','goldtrim',e,19.81,3.75,.40,.07,.48,'decor',True)
    for e in (7.5,15.,22.5):
        m.box('rear-pilaster','stone',e,21.55,4.95,.55,.6,3.4,'blocker')
        m.box('rear-pilaster','stone',e,21.55,6.65,.86,.85,.25,'blocker')
        m.box('sconce','iron',e,21.0,4.65,.25,.4,.11,'decor')
        m.box('sconce','warm',e,20.9,4.83,.19,.23,.25,'decor')
        m.lamps.append([e,20.8,4.9])
def ship(m):
    # Rear faceted engine skirt and angular exhaust rings, all inside the
    # existing 48m room and outside the sole airlock and front walking axis.
    for n in (31.2,40.8):
        e=44.45
        for i in range(10):
            a=i*math.tau/10;b=(i+1)*math.tau/10
            # annular solid segments, axis E, rear silhouette stays <47m
            p=[[e,n+r*math.cos(t),2.75+r*math.sin(t)] for r,t in [(1.05,a),(1.42,a),(1.42,b),(1.05,b)]]
            q=[[46.15,v[1],v[2]] for v in p]
            G.solid(m,'engine-nozzle','slate',[p,q[::-1]]+[[p[j],q[j],q[(j+1)%4],p[(j+1)%4]] for j in range(4)],'blocker')
        m.box('engine-recess','iron',44.4,n,2.75,.24,1.8,1.8,'blocker')
        m.box('engine-emitter','cyan',44.56,n,2.75,.08,.7,.7,'decor')
    for n in (31.,41.):
        # sloped panel edges on existing roof, no added interior/permission
        A.beam(m,'hull-ridge-detail','goldtrim',[32.8,n,5.98],[40.3,n,5.98],.11,.12,'decor')
    for e in (31.3,35.0,39.0):
        m.box('ship-panel','slate',e,27.63,2.4,2.5,.18,1.1,'blocker')
        for h in (2.16,2.64):m.box('ship-panel','cyan',e,27.52,h,1.75,.05,.045,'decor',True)
def river_seam(m):
    # One coincident bank/bridge edge at E=10,N=20. Both directions
    # reproduce the exact edge exclusion; a real narrow metal joining
    # plate overlaps both existing floor meshes by 0.12m.
    # 1mm proud of deck avoids coplanar z-fighting; no added route/area.
    m.box('bridge-joint','iron',10,20,-.049,.24,1.8,.10,'floor')
def main(group,old,kind):
    original=C.read(F.SRC/old/'recipe.json')
    m=B.Model('c6-detail-'+kind, {'mine':'underground/mine','city':'underground/warrior-city','palace':'underground/palace','river':'underground/mine-2'}[group],original['source']);m.native=[]
    {'warehouse':warehouse,'upper-wall':upper,'ship':ship,'river-seam':river_seam}[kind](m)
    m.extra.update(candidateOnly=True,authority='unbound',detailOf=old,materialProfile=original['extra'].get('materialProfile',{}))
    F.emit(m)
    a=C.read(R.ROOT/(group+'-r5')/'assembly.json')
    p=next(p for p in a['placements'] if p['pack']==old);off=p.get('offsetENH',p.get('localOffset'))
    oldchunk=next(c for c in a['chunks'] if c['chunkId']==p['chunkId'])
    add,_,coll=R.placed_pack(m.name,off,'c6-detail-'+kind)
    for i in add['instances']:i['chunkId']=oldchunk['chunkId']
    base,man,r,c=L.load_pack(old,True);combined=B.Model('c6-detail-proof-'+kind,m.domain,original['source'])
    L.add_collision_model(combined,c,[0,0,0],'original');L.add_collision_model(combined,coll,[0,0,0],'detail')
    combined.routes=copy.deepcopy(original['routes'])
    n=B.validate(combined)
    def mesh(ch):
        assets={a['assetId']:a for a in ch['assets']}
        return [L.instance_mesh(assets[i['assetId']],i) for i in ch['instances'] if assets[i['assetId']]['kind']!='continuous-visual']
    overlay=C.read(F.OUT/m.name/(m.name+'.chunk.json'))
    full=trimesh.util.concatenate(mesh(man)+mesh(overlay))
    rays=F.ray_audit(full,combined.routes)
    stairs=0
    if kind=='upper-wall':
        stairs=R.CITY.audit_steps(full,[p for x in original['extra']['stairs'] for p in x['treads']])
    # Do not expand selected chunk bounds or alter any original dynamic leaf.
    for i in (0,1,2):
        assert add['bounds']['min'][i]>=oldchunk['bounds']['min'][i]-.001 and add['bounds']['max'][i]<=oldchunk['bounds']['max'][i]+.001,(kind,add['bounds'],oldchunk['bounds'])
    assert all(x['kind'] not in ('dynamic-interactive','continuous-visual') for x in add['assets'])
    assert sum(bool(x['collision']['supportRequired']) for x in add['assets'])==(1 if kind=='river-seam' else 0)
    if kind=='river-seam':
        # Independent exact mesh rays across the overlap and capsule width.
        pts=np.array([[x,.12,-n] for x in np.linspace(9.88,10.12,25) for n in np.linspace(19.3,20.7,15)])
        dirs=np.tile([0,-1,0],(len(pts),1)); hits,ids,_=full.ray.intersects_location(pts,dirs,multiple_hits=True)
        heights=np.full(len(pts),-np.inf)
        for hit,i in zip(hits,ids):heights[i]=max(heights[i],hit[1])
        assert np.isfinite(heights).all() and np.max(np.abs(heights))<=.002
        rays['jointRays']=len(pts);rays['jointMaxHeightDeviation']=float(np.max(np.abs(heights)))
    dest=D/'details'/kind;dest.mkdir(parents=True,exist_ok=True)
    C.dump(dest/'addition.json',dict(candidateOnly=True,mountAllowed=False,group=group,chunkId=oldchunk['chunkId'],sourcePack=old,detailPack=m.name,assets=add['assets'],instances=add['instances'],localProof=dict(pathSamples=n,rayAudit=rays,stairRays=stairs,oldGateUnchanged=True,allOriginalRoutesUnchanged=True,withinOriginalBounds=True),authority='unbound'))
    print('C6_DETAIL',kind,n,rays['rays'],stairs,flush=True)
if __name__=='__main__':
    for group,old,kind in SPECS:
        if not sys.argv[1:] or kind in sys.argv[1:]:main(group,old,kind)
