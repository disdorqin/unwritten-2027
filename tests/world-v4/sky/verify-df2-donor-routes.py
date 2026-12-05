"""DF2 two fixed donor houses: reuse the existing R4 exact geometry verifier.
No new physics runtime; source C street/threshold support loaded from pinned Git.
The old asset and the placed C floor/wall records are unchanged.
"""
from pathlib import Path
import importlib,json,io,math
import numpy as np,trimesh
from shapely.geometry import Polygon,Point
d=importlib.import_module('build-df2-fixed-donor-revision');m=d.m
# Reuse only the pure geometry functions before the old script's CLI/writes.
path=Path(__file__).with_name('verify-house-interiors-r4.py')
ns={'__file__':str(path),'__name__':'df2_reused_r4_geometry'}
exec(compile(path.read_text(encoding='utf8').split('\nresult=[]\n',1)[0],str(path),'exec'),ns)
check=ns['check'];floorgraph=ns['floorgraph'];near=ns['near'];route=ns['route'];pc=ns['pc']
def mesh_from_source(ref,uri):
    g=trimesh.load(io.BytesIO(m.blob(ref,'public'+uri)),file_type='glb',force='scene',process=False,skip_materials=True).to_mesh()
    return g
def annex_meshes(home):
    chunk=next(c for c in m.reg['registryPayload']['chunks'] if c['chunkId']=='uw.c.connected.annex')
    defs={x['assetId']:x for x in chunk['assets']}
    outer=home['outerTransformOnly'];R=m.rot(outer['rotation']);p=np.array(outer['position'])
    result=[]
    for x in chunk['instances']:
        a=defs[x['assetId']];uri=a['visual']['lods'][0]['uri'];g=mesh_from_source(m.C,uri)
        t=x['transform'];v=m.enh(g.vertices)*np.asarray(t['scale']);v=v@m.rot(t['rotation']).T+np.array(t['position'])
        v=(v-p)@R
        result.append((x['instanceId'],trimesh.Trimesh(pc(v),g.faces,process=False)))
    return result
def run():
    results=[]
    for home in m.reg['donor']['homes']:
        data=m.read(m.C,'assets-source/world-v4/underground/r4/donor-adapter/'+home['id']+'.json')
        parts=[]
        for c in home['components']:
            id=c['instanceId']
            if id not in d.rows:
                v,f=m.mesh(c);parts.append(trimesh.Trimesh(pc(v),f,process=False))
            else:
                a,b,_=d.create(id,False);best=d.rows[id]['best'];t=best['closedTransform'];p=np.array(t['position']);R=m.rot(t['rotation'])
                Q=trimesh.transformations.rotation_matrix(best['openDeltaRadians'],[0,0,1])[:3,:3]
                for raw,mat in [(a,R@Q),(b,R)]:
                    g=d.load(raw);v=m.enh(g.vertices)@mat.T+p;parts.append(trimesh.Trimesh(pc(v),g.faces,process=False))
        annex=annex_meshes(home)
        # C annex street and thresholds are needed for actual outside feet.
        # Rock and roof included in final clearance witness, never used as floor proxies.
        mesh=trimesh.util.concatenate(parts)
        walkmesh=trimesh.util.concatenate(parts+[g for _,g in annex])
        print('MESH',home['id'],len(mesh.faces),len(walkmesh.faces),flush=True)
        floors=[{'elevation':f['level']*3,'outline':f['outline'],'floorVoids':f['voids']} for f in data['floorPolygons']]
        stair=data['stairs'][0];steps=np.array([np.mean(x['polygon'],0) for x in stair['treads']]);up=np.array(stair['up'])
        portal=next(x for x in data['portals'] if x['kind']=='Entrance')
        p=(np.array(portal['a'])+np.array(portal['b']))/2
        direction=np.array(portal['b'])-np.array(portal['a']);direction/=np.linalg.norm(direction)
        inward=np.array([-direction[1],direction[0],0])
        if np.dot(inward,np.mean(np.array(floors[0]['outline']),0)-p)<0:inward=-inward
        inside=p+inward*.75;outside=p-inward*.75
        g0=floorgraph(mesh,floors[0]);g1=floorgraph(mesh,floors[1])
        en=near(g0,inside,.55);bot=near(g0,steps[0],1.8);upper=near(g1,steps[-1],1.5)
        low_conn=[];high_conn=[];errors=[]
        for b,pb in bot:
            if not any(g0['labels'][a]==g0['labels'][b] for a,_ in en):continue
            result,err=check(mesh,[[*pb,0.],*steps[:2].tolist()])
            if result:low_conn.append(b)
            elif len(errors)<4:errors.append(err)
        for c,pc1 in upper:
            result,err=check(mesh,[*steps[-2:].tolist(),[*pc1,3.]])
            if result:high_conn.append(c)
            elif len(errors)<8:errors.append(err)
        print('CONNECT',home['id'],len(en),len(low_conn),len(high_conn),flush=True)
        result=None;chosen=None;last_error=None;attempts=0
        for a,_ in en[:8]:
            for b in low_conn[:20]:
                low=route(g0,a,b)
                if not low:continue
                for c in high_conn[:12]:
                    lab=g1['labels'][c];nodes=np.argwhere(g1['labels']==lab)
                    if len(nodes)<20:continue
                    q=np.column_stack([g1['E'][nodes[:,0]],g1['N'][nodes[:,1]]])
                    order=np.argsort(np.linalg.norm(q-steps[-1,:2],axis=1))[::-1]
                    high=None
                    for k in order[:12]:
                        high=route(g1,c,tuple(nodes[k]))
                        if high:break
                    if not high:continue
                    trial=[outside.tolist(),inside.tolist(),*low,*steps.tolist(),*high]
                    attempts+=1
                    result,last_error=check(walkmesh,trial)
                    if result:chosen=trial;break
                    if attempts>=30:break
                if result or attempts>=30:break
            if result or attempts>=30:break
        stairs_proof,stair_error=check(mesh,steps.tolist())
        results.append({'house':home['id'],'outsideENH':outside.tolist(),'insideENH':inside.tolist(),'firstTread':steps[0].tolist(),'lastTread':steps[-1].tolist(),'exactGraphConnections':{'entry':len(en),'lower':len(low_conn),'upper':len(high_conn)},'route':chosen,'routePass':result is not None,'supportHeadPairsAndSweepRaysBothDirections':result,'stairOnlyExactProof':stairs_proof,'stairOnlyFailure':stair_error,'failure':last_error,'localErrors':errors,'attempts':attempts,'annexSourceCommit':m.C,'annexPlacements':[x for x,_ in annex],'scope':'actual pinned C annex street and threshold meshes, original shell/furniture, new open leaves and fixed brackets. R4 exact finite ray witnesses and step limits; not runtime controller or permission approval'})
        print('RESULT',home['id'],result,stairs_proof,last_error,flush=True)
    print('DF2_ROUTES '+json.dumps(results,separators=(',',':'),allow_nan=False))
if __name__=='__main__':run()
