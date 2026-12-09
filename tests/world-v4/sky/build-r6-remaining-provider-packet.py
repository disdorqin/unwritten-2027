"""R6 remaining source provider packet. Frozen resources only, stdout JSON.
No world mount, no new collision runtime; original planes/meshes remain authority.
"""
from pathlib import Path
import hashlib,json,sys,collections
import numpy as np,trimesh
from scipy.spatial import cKDTree
ROOT=Path(__file__).resolve().parents[3]; BASE=ROOT/'assets-source/world-v4/review-d6-pre'
def read(p):return json.loads(Path(p).read_text(encoding='utf8'))
def sha(p):return hashlib.sha256(Path(p).read_bytes()).hexdigest()
def enh(v):return np.asarray(v)[...,[0,2,1]]*[1,-1,1]
r=read(BASE/'registry-candidate.json')
a=read(BASE/'ab-planar-75a6f8c7.json');b=read(BASE/'ab-room-scope-fb73264e.json');c=read(BASE/'ab-dwelling-s-fb73264e.json');d=read(BASE/'ab-static-blockers-fb73264e.json')
extra={x['assetId'] for x in b['fixtures']+c['perPlacement']}|set(d['assets'])
left={id:s for id,s in r['sidecarIndex'].items() if not(s['v2Candidate'] or s['category']=='heightfield-provider-required' or s['kind']=='real guard deck with exact triangle supports' or s['kind'] in a['byKind'] or id in extra)}
assert collections.Counter(x['category'] for x in left.values())=={'exact-provider-required':14,'obstacle-provider-required':50,'dynamic-closed-provider-required':52,'bsp-provider-required':59}
def resource(uri):
    x=r['resourceIndex'][uri];p=ROOT/x['path'];assert p.is_file() and sha(p)==x['sha256'] and p.stat().st_size==x['bytes'],uri
    return p,x['sha256']
def mesh(uri):
    p,h=resource(uri);m=trimesh.load(p,force='scene',process=False,skip_materials=True).to_mesh()
    v=enh(m.vertices);f=np.asarray(m.faces)
    assert len(v)>0 and len(f)>0 and np.isfinite(v).all() and f.min()>=0 and f.max()<len(v),uri
    return v,f,h
def indexed(v,f):
    v=np.asarray(v,float);f=np.asarray(f,int)
    assert v.ndim==2 and v.shape[1]==3 and f.ndim==2 and f.shape[1]==3 and len(f)>0 and len(v)>0
    assert np.isfinite(v).all() and f.min()>=0 and f.max()<len(v)
    return v,f
def geom_record(v,f,h,uri):
    return {'uri':uri,'sha256':h,'vertices':len(v),'triangles':len(f),'boundsLocalENH':[v.min(0).tolist(),v.max(0).tolist()],'decodedGeometrySha256':hashlib.sha256(np.asarray(v,dtype='<f8').tobytes()+np.asarray(f,dtype='<i8').tobytes()).hexdigest()}
def bsp_context():
    root='assets-source/world-v4/space/usstremor-v1/'
    names={'planes':root+'collision.json','supportCells':root+'spatial-v1/support-cells.json','leafLookup':root+'spatial-v1/bsp-leaf-lookup.json','machineDeck':root+'spatial-v1/machine-deck-support.json','dynamicGeometry':root+'spatial-v1/dynamic-geometry.json'}
    files={k:dict(path=v,sha256=sha(ROOT/v)) for k,v in names.items()}
    for k,v in names.items():assert resource(v)[1]==files[k]['sha256']
    coll,sc,leaf,deck,dyn=[read(ROOT/names[k]) for k in names]
    planes=np.asarray(coll['planes']);assert planes.shape==(29860,4) and np.isfinite(planes).all()
    models={x['model']:x['brushes'] for x in coll['models']};assert len(models)==22
    for model,brushes in models.items():
        assert len({x['brush'] for x in brushes})==len(brushes)
        assert all(x['planes'] and min(x['planes'])>=0 and max(x['planes'])<len(planes) for x in brushes)
    world={x['brush'] for x in models[0]};cells={tuple(x['cell']):x['brushIds'] for x in sc['cells']}
    assert all(set(v)<=world for v in cells.values())
    nodes=leaf['nodes'];leaves=leaf['leaves']
    assert all(0<=x[0]<len(planes) and all(0<=j<len(nodes) if j>=0 else 0<=-j-1<len(leaves) for j in x[1:]) for x in nodes)
    dv,df=indexed(deck['verticesENH'],deck['triangles'])
    moves={x['model']:x for x in dyn['doors']};moves[dyn['cargoLift']['model']]=dyn['cargoLift']
    for m,x in moves.items():assert set(x['brushIds'])=={y['brush'] for y in models[m]}
    ctx=dict(files=files,planeCount=len(planes),brushCount=sum(len(x) for x in models.values()),worldBrushes=len(world),modelCount=len(models),supportCellCount=len(cells),nodes=len(nodes),leaves=len(leaves),machineDeckVertices=len(dv),machineDeckTriangles=len(df),sourceBspSha256=leaf['sourceBspSha256'],outerAssemblyTransform=r['packages']['space/weiyang-tremor-r2']['frame']['outerAssemblyTransform'],frameRule='absolute original source ENH planes: static/dynamic CLOSED brush world placement uses outer assembly once; moving brushes apply authoritative motion delta only then assembly; never add visual cell/model origin twice',machineDeckRule=deck['useRule'],supportCellsRule=sc['query'],invisibleModels=[x['model'] for x in read(ROOT/'assets-source/world-v4/space/weiyang-tremor-r2/index.json')['invisibleBrushModels']],unbound=True)
    return ctx,cells,models,moves
def main():
    name=sys.argv[1];category={'exact':'exact-provider-required','obstacle':'obstacle-provider-required','dynamic':'dynamic-closed-provider-required','bsp':'bsp-provider-required'}[name]
    rows=[];bycat=collections.Counter();ctx=None
    if name=='bsp':ctx,cells,models,moves=bsp_context()
    selected=[(id,s) for id,s in left.items() if s['category']==category]
    start=int(sys.argv[2]) if len(sys.argv)>2 else 0
    end=min(int(sys.argv[3]),len(selected)) if len(sys.argv)>3 else len(selected)
    for id,s in selected[start:end]:
        p,h=resource(s['source']['uri']);assert h==s['source']['sha256'];raw=read(p)
        ids=[k for k,x in r['placements'].items() if x['assetId']==id];assert ids
        defn=r['assetDefinitions'][id];uri=raw.get('geometryUri') or raw.get('mesh') or defn['visual']['lods'][0]['uri']
        v,f,gsha=mesh(uri)
        if raw.get('sourceSha256'):assert gsha==raw['sourceSha256'],id
        if raw.get('sourceGlbSha256'):assert gsha==raw['sourceGlbSha256'],id
        row={'assetId':id,'kind':s['kind'],'source':s['source']['path'],'sourceSha256':h,'geometry':geom_record(v,f,gsha,uri),'placementCount':len(ids),'placementRef':'registry-candidate.json#/placements (assetId filter; compiledTransform once)','candidateOnly':True,'mountAllowed':False}
        if name=='exact':
            subset=raw.get('lowSupport') or raw.get('supportTriangles')
            if subset:
                sv,sf=indexed(subset['verticesENH'],subset['triangles']);assert subset['sourceSha256']==gsha
                err=float(cKDTree(v).query(sv,k=1)[0].max());assert err<2e-5,(id,err)
                normal=np.cross(sv[sf[:,1]]-sv[sf[:,0]],sv[sf[:,2]]-sv[sf[:,0]])
                mag=np.linalg.norm(normal,axis=1);nz=np.divide(abs(normal[:,2]),mag,out=np.zeros(len(mag)),where=mag>1e-10)
                row['supportInput']={'field':'lowSupport' if raw.get('lowSupport') else 'supportTriangles','vertices':len(sv),'triangles':len(sf),'sourceVertexMaxErrorM':err,'nonVertical':int((nz>1e-5).sum()),'nearHorizontal':int((nz>.99999).sum()),'rule':'source-authored low structural candidates, NOT all walkable; select reachable slope/face layer and test actual mesh obstacles before registration'}
            elif 'verticesENH' in raw:
                sv,sf=indexed(raw['verticesENH'],raw['triangles'])
                row['supportInput']={'field':'verticesENH + triangles','vertices':len(sv),'triangles':len(sf),'state':raw['state'],'rule':'register only after original deployment state accepted; use same candidate assembly transform exactly once'}
            else:raise ValueError(id)
        elif name=='obstacle':
            row['obstacleInput']={'field':'verticesENH + triangles' if 'verticesENH' in raw else 'geometry.uri decoded full triangles','support':False,'rule':'two-sided exact source triangle or reviewed convex mesh blocker; no visual AABB, never register as walkable'}
            if 'verticesENH' in raw:
                sv,sf=indexed(raw['verticesENH'],raw['triangles'])
                row['obstacleInput'].update(vertices=len(sv),triangles=len(sf),sourceDoorQuadRemoved=raw.get('sourceDoorQuadRemoved'),twoSided=raw.get('twoSided'))
            for k in ['protectedCabinLocalENH','pressureSeal','clearanceBelowMetres','glassCollision','travel','collision','damageZones','floorOwner']:
                if k in raw:row['obstacleInput'][k]=raw[k]
        elif name=='dynamic':
            row['stateInput']={'closedDefault':True,'enabled':False,'sourceSpec':{k:raw[k] for k in ['pivotENH','boundsENH','hinge','hingePc','closedYaw','openYaw','openYawRadians','width','height','level','opening','hingeAxisEN','runtime','liftEvidence'] if k in raw},'bindingRef':'registry-candidate.json#/dynamic; original placement and source open state evidence; no action or authorization'}
            if 'supportVerticesENH' in raw:
                sv,sf=indexed(raw['supportVerticesENH'],raw['triangles'])
                row['stateInput']['supportInput']={'field':'supportVerticesENH + triangles','vertices':len(sv),'triangles':len(sf),'stateRule':'stowed by default; no support lease until accepted deployment'}
            row['stateInput']['rule']='use actual leaf mesh and original closed placement; no open state until authoritative transition; R5 stateVariants must override historical source angle only where reviewed'
        else:
            assert raw['brushAuthority']==ctx['files']['planes']['path']
            if s['kind']=='source-bsp-cell':
                assert raw['sourceBspSha256']==ctx['sourceBspSha256']
                q=[tuple(x) for x in raw['supportCells']];assert all(x in cells for x in q)
                ids2=sorted({y for x in q for y in cells[x]})
                row['brushInput']={'model':0,'sourceCells':raw['supportCells'],'uniqueBrushCount':len(ids2),'brushIdDigest':hashlib.sha256(json.dumps(ids2,separators=(',',':')).encode()).hexdigest(),'query':'union exact cell brush IDs; preserve shared source brush identity and source halfspace planes'}
            else:
                m=raw['model'];assert m in models
                ids2=sorted(x['brush'] for x in models[m])
                row['brushInput']={'model':m,'brushIds':ids2,'sourceMove':raw['sourceMove'],'dynamicGeometryRef':ctx['files']['dynamicGeometry']['path'],'motionRecord':moves.get(m),'enabled':False,'query':'source absolute closed planes; apply accepted motion delta once, not closed visual origin'}
        rows.append(row);bycat[s['kind']]+=1
    result={'candidateOnly':True,'mountAllowed':False,'category':category,'sourceRegistrySha256':sha(BASE/'registry-candidate.json'),'referenceAB':'053d5b81f6c99351cfb000e0696b443a1f879343','count':len(rows),'placements':sum(x['placementCount'] for x in rows),'visualTriangles':sum(x['geometry']['triangles'] for x in rows),'byKind':dict(bycat),'bspSharedSource':ctx,'assets':rows,'scope':'verified exact source geometry references + payload selectors; not a physical runtime acceptance. Original source assets are not copied or mutated.'}
    # compact chunked output so callers can save complete verified payload
    result['range']=[start,end];result['categoryTotal']=len(selected)
    print('R6_PROVIDER_PACKET '+json.dumps(result,separators=(',',':'),allow_nan=False),flush=True)
if __name__=='__main__':main()
