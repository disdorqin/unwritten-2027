"""C06 targeted follow-up: the original centreline is not aligned with the
two retained stairwell apertures. Derive the common lateral corridor from the
actual fixed-donor polygons, and independently test offset paths against
unchanged real shell/furniture/DF2 leaf+jamb and C annex meshes.
No source mesh modification and no authority."""
from pathlib import Path
import importlib.util,json,subprocess,math
import numpy as np,trimesh
s=importlib.util.spec_from_file_location('retest',Path(__file__).with_name('underground-f1-donor-retest.py'))
F=importlib.util.module_from_spec(s);s.loader.exec_module(F)
Q=F.Q;ROOT,BASE=F.ROOT,F.BASE
D='bc573f2833bbfc31a540a5831db208d831adaae7'
# Reuse D's reviewed exact ray/graph implementation, not a competing provider.
script='tests/world-v4/sky/verify-house-interiors-r4.py'
src=F.blob(D,script)
raw=src.decode()
ns={'__file__':str(Path(__file__).resolve()),'__name__':'c06_reused_d'}
prefix=raw[:raw.index('D=read(S/')]
geometry=raw[raw.index('# Exact finite Moller-Trumbore'):raw.index('\nresult=[]\n')]
exec(compile(prefix+geometry.replace('@njit(cache=True)','@njit(cache=False)'),str(Path(__file__).resolve()),'exec'),ns)
check,floorgraph,near,route,pc=ns['check'],ns['floorgraph'],ns['near'],ns['route'],ns['pc']
d=F.read(F.D,'assets-source/world-v4/review-d6-pre/df2-fixed-donor-doors.json')
r=Q.read(BASE/'registry-candidate.json')
originals={a['assetId']:a for a in r['donor']['assets']}
def meshes(home):
    parts=[]
    for c in home['components']:
        if c.get('sourceStateBinding'):
            x=next(x for x in d['doors'] if x['id']==c['instanceId'])
            for key,t,angle in [('V',x['closedTransform'],x['openDeltaRadians']),('jamb',x['fixedJamb']['transform'],0)]:
                item=x['V'] if key=='V' else x['fixedJamb']['V']
                g=F.transform(F.load(F.D,item['uri'],item['sha256'],item['bytes']),t,angle)
                parts.append(trimesh.Trimesh(pc(g.vertices),g.faces,process=False))
        else:
            a=originals[c['assetId']];g=F.transform(F.load(F.C,a['visual']['lods'][0]['uri']),c['transform'],old=True)
            parts.append(trimesh.Trimesh(pc(g.vertices),g.faces,process=False))
    annex=next(c for c in r['registryPayload']['chunks'] if c['chunkId']=='uw.c.connected.annex');defs={a['assetId']:a for a in annex['assets']}
    outer=home['outerTransformOnly'];q=outer['rotation'];R=trimesh.transformations.quaternion_matrix([q[3],q[0],q[1],q[2]])[:3,:3]
    extra=[]
    for i in annex['instances']:
        a=defs[i['assetId']];p=ROOT/('public'+a['visual']['lods'][0]['uri']);mesh=trimesh.load(p,force='scene',process=False,skip_materials=True).to_mesh()
        g=F.transform(mesh,i['transform']);v=(g.vertices-np.array(outer['position']))@R
        extra.append(trimesh.Trimesh(pc(v),g.faces,process=False))
    return trimesh.util.concatenate(parts),trimesh.util.concatenate(parts+extra)
def one(home):
    data=Q.read(ROOT/'assets-source/world-v4/underground/r4/donor-adapter'/(home['id']+'.json'))
    mesh,full=meshes(home)
    floors=[{'elevation':f['level']*3,'outline':f['outline'],'floorVoids':f['voids']} for f in data['floorPolygons']]
    stair=data['stairs'][0];u=np.array(stair['up']);lat=np.array([-u[1],u[0]])
    steps=np.array([np.mean(x['polygon'],axis=0) for x in stair['treads']])
    st=np.array(stair['treads'][0]['polygon'])[:,:2]@lat
    doors=[next(p for p in data['portals'] if p['level']==level and p['kind']=='Doorway' and p['travel']) for level in (0,1)]
    ranges=[(float(st.min()),float(st.max()))]+[(float(min(np.array(p['a'])[:2]@lat,np.array(p['b'])[:2]@lat)),float(max(np.array(p['a'])[:2]@lat,np.array(p['b'])[:2]@lat))) for p in doors]
    lo=max(x[0] for x in ranges);hi=min(x[1] for x in ranges)
    R=.27;lo+=R+.015;hi-=R+.015
    if hi<lo:return dict(house=home['id'],passRoute=False,reason='no common physical radius corridor',ranges=ranges)
    portal=next(p for p in data['portals'] if p['kind']=='Entrance')
    p=(np.array(portal['a'])+np.array(portal['b']))/2;t=np.array(portal['b'])-np.array(portal['a']);t/=np.linalg.norm(t);inward=np.array([-t[1],t[0],0])
    if np.dot(inward,np.mean(np.array(floors[0]['outline']),0)-p)<0:inward=-inward
    inside=p+inward*.75;outside=p-inward*.75
    g0=floorgraph(mesh,floors[0]);g1=floorgraph(mesh,floors[1]);en=near(g0,inside,.55)
    errors=[];attempts=0
    for coord in [float((lo+hi)/2),float(lo+.025),float(hi-.025)]:
        new=steps.copy();new[:,:2]+=(coord-new[:,:2]@lat)[:,None]*lat
        # The stair end landing is on the other side of the retained wall.
        # Explicitly extend along the stair direction, then choose reachable
        # floor nodes; do not cut a stair wall or invent a floor.
        bot=new[0].copy();bot[:2]-=u*.68;bot[2]=0
        top=new[-1].copy();top[:2]+=u*.68;top[2]=3
        bp=near(g0,bot,.65);tp=near(g1,top,.65)
        step_proof,step_err=check(mesh,[bot.tolist(),*new.tolist(),top.tolist()])
        if step_proof is None:errors.append({'coord':coord,'stage':'offset-step-landing','detail':step_err});continue
        low=[];high=[]
        for b,pb in bp:
            if not any(g0['labels'][a]==g0['labels'][b] for a,_ in en):continue
            z,err=check(mesh,[[*pb,0],bot.tolist(),*new[:2].tolist()])
            if z:low.append(b)
            elif len(errors)<12:errors.append({'coord':coord,'stage':'lower','detail':err})
        for c,pc1 in tp:
            z,err=check(mesh,[*new[-2:].tolist(),top.tolist(),[*pc1,3]])
            if z:high.append(c)
            elif len(errors)<12:errors.append({'coord':coord,'stage':'upper','detail':err})
        for a,_ in en[:8]:
            for b in low[:10]:
                ll=route(g0,a,b)
                if not ll:continue
                for c in high[:8]:
                    lab=g1['labels'][c];nodes=np.argwhere(g1['labels']==lab);pp=np.column_stack([g1['E'][nodes[:,0]],g1['N'][nodes[:,1]]]);order=np.argsort(np.linalg.norm(pp-new[-1,:2],axis=1))[::-1]
                    for j in order[:8]:
                        hh=route(g1,c,tuple(nodes[j]))
                        if not hh:continue
                        points=[outside.tolist(),inside.tolist(),*ll,bot.tolist(),*new.tolist(),top.tolist(),*hh];attempts+=1
                        proof,err=check(full,points)
                        if proof:
                            return dict(house=home['id'],passRoute=True,commonCorridor=ranges,clearCentreRange=[lo,hi],lateralCoordinate=coord,offsetFromOriginalCentre=coord-float(steps[0,:2]@lat),stepLandingProof=step_proof,lowerConnections=len(low),upperConnections=len(high),actualFullProof=proof,route=points,attempts=attempts)
                        if len(errors)<20:errors.append({'coord':coord,'stage':'full','detail':err})
                        if attempts>=40:break
                    if attempts>=40:break
                if attempts>=40:break
            if attempts>=40:break
    return dict(house=home['id'],passRoute=False,commonCorridor=ranges,clearCentreRange=[lo,hi],attempts=attempts,errors=errors)
if __name__=='__main__':
    import sys
    if '--verify-controller' in sys.argv:
        ns['H']=1.8
        report=Q.read(BASE/'c06-donor-controller.json');original=Q.read(BASE/'c06-donor-offset-route.json');rows=[]
        for h in r['donor']['homes']:
            _,mesh=meshes(h);rr=next(x for x in report['rows'] if x['house']==h['id']);o=next(x for x in original['rows'] if x['house']==h['id'])
            a,e=check(mesh,o['route']);b,f=check(mesh,rr['replacementRoute'])
            rows.append(dict(house=h['id'],originalOffsetPathProof=a,originalOffsetPathFailure=e,ABFlatLegPathProof=b,ABFlatLegPathFailure=f,bodyHeight=1.8,radius=.27))
        print(json.dumps(dict(candidateOnly=True,mountAllowed=False,sourceD=F.D,verifierD=D,controllerReceiptSha256=Q.sha((BASE/'c06-donor-controller.json').read_bytes()),offsetReceiptSha256=Q.sha((BASE/'c06-donor-offset-route.json').read_bytes()),rows=rows,scope='actual real mesh exact finite sweep at 1.8m body height; preserves D previous 1.7m evidence'),allow_nan=False))
        sys.exit(0)
    rows=[one(h) for h in r['donor']['homes']]
    print(json.dumps(dict(candidateOnly=True,mountAllowed=False,sourceD=F.D,verifierD=D,verifierSha256=Q.sha(src),sourceOriginal=F.C,registrySha256=Q.sha((BASE/'registry-candidate.json').read_bytes()),rows=rows,scope='targeted shifted tread path based on actual aperture overlap; exact finite D mesh verifier with original shell and revised donor doors; no mount or actual authority'),allow_nan=False))
