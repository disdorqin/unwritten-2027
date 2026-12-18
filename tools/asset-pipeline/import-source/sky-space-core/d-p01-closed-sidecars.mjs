/** D-P01 source-only conversion. Emits data to stdout; the frozen source
 * remains unchanged. The C compiler/parser consumes the new revision.
 * Closed prep only; no door motion, access, mesh-body or gameplay grant. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {join,resolve,sep} from 'node:path';
import {ShapeUtils,Vector2} from 'three';
import {parseCollisionSidecar,toSupportColliders} from '../../../../src/client/engine/physics/collision-sidecar.ts';
const base='assets-source/world-v4/review-d6-pre/';
const out='assets-source/world-v4/sky/d-p01-closed-runtime-v1/';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const source=read(base+'registry-candidate.json'),receipt=read(base+'d06-entry-closure-receipt.json');
function readPinnedJsonBytes(path,expected){
  const raw=fs.readFileSync(path);if(sha(raw)===expected)return raw;
  const canonical=Buffer.from(raw.toString('utf8').replace(/\r\n/g,'\n'));
  assert.equal(sha(canonical),expected,path);
  return canonical;
}
readPinnedJsonBytes(base+'registry-candidate.json','e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16');
const annexDwellings=process.argv.includes('--annex-dwellings');
const annexNeighbourhood=process.argv.includes('--annex-neighbourhood');
const skyAnnex=annexDwellings||annexNeighbourhood;
const exclusiveAcademy=new Set(['uw.sky.vki.form_150','uw.sky.vki.table_small']);
const chunks=source.registryPayload.chunks.filter(c=>skyAnnex?c.chunkId.startsWith('sky-v4-annex-'):receipt.requiredWholeChunks.includes(c.chunkId));
const assets=[...new Map(chunks.flatMap(c=>c.assets.map(a=>[a.assetId,a]))).values()]
  .filter(a=>annexNeighbourhood?!a.assetId.startsWith('uw.sky.annex.terrain-')&&!a.assetId.startsWith('uw.sky.academy.')&&!exclusiveAcademy.has(a.assetId):
    !annexDwellings||a.assetId.startsWith('uw.sky.dwelling.')||a.assetId==='uw.sky.ircss.casement01')
  .sort((a,b)=>a.assetId.localeCompare(b.assetId));
const polygonArea=p=>Math.abs(p.reduce((s,v,i)=>s+v[0]*p[(i+1)%p.length][1]-v[1]*p[(i+1)%p.length][0],0))/2;
function triangulate(id,outline,holes=[],h=outline[0][2]){
  const contour=outline.map(v=>new Vector2(v[0],v[1])),inner=holes.map(p=>p.map(v=>new Vector2(v[0],v[1])));
  const triangles=ShapeUtils.triangulateShape(contour,inner),vertices=[...contour,...inner.flat()].map(p=>[p.x,p.y,h]);
  const area=triangles.reduce((s,t)=>s+polygonArea(t.map(i=>vertices[i])),0);
  assert(Math.abs(area-(polygonArea(outline)-holes.reduce((s,p)=>s+polygonArea(p),0)))<1e-6,id+' area');
  return {id,vertices,triangles};
}
const box=(c,s,yaw=0)=>({min:c.map((v,j)=>v-s[j]/2),max:c.map((v,j)=>v+s[j]/2),...(yaw?{yawRadians:yaw}:{})});
const guards=d=>(d.guardBoxes??d.guards??[]).map(b=>box(b.centerENH,b.sizeENH,b.yawRadians??b.yaw??0));
function wallBoxes(f,w){
  const [ax,ay]=w.a,[bx,by]=w.b,L=Math.hypot(bx-ax,by-ay),u=[(bx-ax)/L,(by-ay)/L],v=[-u[1],u[0]];
  const proj=(p,vec)=>(p[0]-ax)*vec[0]+(p[1]-ay)*vec[1],cuts=[];
  for(const o of f.openings){
    if(!['Entrance','Doorway','Door','Archway','Arch'].includes(o.kind))continue;
    if(Math.max(Math.abs(proj(o.a,v)),Math.abs(proj(o.b,v)))>w.thickness/2+.035)continue;
    const t=[proj(o.a,u),proj(o.b,u)].sort((a,b)=>a-b),lo=Math.max(0,t[0]),hi=Math.min(L,t[1]);
    if(hi-lo>=.015)cuts.push({lo,hi,o});
  }
  const xs=[...new Set([0,L,...cuts.flatMap(c=>[c.lo,c.hi])])].sort((a,b)=>a-b),out=[];
  for(let j=1;j<xs.length;j++){
    const lo=xs[j-1],hi=xs[j],mid=(lo+hi)/2;
    if(hi-lo<1e-5)continue;
    const active=cuts.filter(c=>c.lo<=mid&&mid<=c.hi).map(c=>c.o);
    let z=[[0,f.ceilingHeight]];
    if(active.length)z=[[0,Math.min(...active.map(o=>o.sill))],[Math.max(...active.map(o=>o.sill+o.height)),f.ceilingHeight]];
    for(const [zl,zh] of z)if(zh-zl>=1e-5)out.push(box([ax+u[0]*mid,ay+u[1]*mid,f.elevation+(zl+zh)/2],[hi-lo,w.thickness,zh-zl],Math.atan2(u[1],u[0])));
  }
  return out;
}
function convert(a){
  const path=a.collision.uri,header=read(path),ref=source.sidecarIndex[a.assetId];
  const bytes=readPinnedJsonBytes(path,header.schemaVersion===2?source.resourceIndex[path].sha256:ref.source.sha256),d=JSON.parse(bytes);
  if(d.schemaVersion===2){
    if(!annexNeighbourhood)return null;
    assert.equal(a.assetId,'uw.sky.magicschool.gothic-tower');
    const parsed=parseCollisionSidecar(d,a.assetId);
    assert(!parsed.surfaces?.length&&!parsed.floors.length&&parsed.colliders.length===1,'tower must remain closed and non-walkable');
    for(const i of chunks.flatMap(c=>c.instances).filter(i=>i.assetId===a.assetId))
      assert(!toSupportColliders(parsed,i.instanceId,i.transform,{domainId:i.domainId}).truncated);
    return {assetId:a.assetId,path:out+a.assetId+'.json',sha256:sha(bytes),sourceSha256:sha(bytes),
      method:'reuse exact original compiled non-walkable tower footprint',content:bytes.toString('utf8'),surfaces:0,triangles:0,blockers:1};
  }
  const s={schemaVersion:2,assetId:a.assetId,source:a.collision.uri+'#sha256='+sha(bytes),frame:{space:'instance-local',axes:'ENH'},floors:[],colliders:[],surfaces:[]};
  let method;
  if(d.kind==='exact-independent-support-triangles'){
    s.surfaces=[{id:'source-triangles',vertices:d.trianglesENH.flat(),triangles:d.trianglesENH.map((_,i)=>[3*i,3*i+1,3*i+2])}];
    s.colliders=guards(d);method='exact source triangles and guards';
  } else if(d.kind==='independent-stepped-bridge'){
    s.surfaces=d.surfaces.map(({e,n,h},i)=>triangulate('step-'+i,[[e[0],n[0],h],[e[1],n[0],h],[e[1],n[1],h],[e[0],n[1],h]]));
    s.colliders=guards(d);method='exact authored step rectangles and guards';
  } else if(['physical-bridge','planar-support-with-perimeter-guards'].includes(d.kind)){
    s.surfaces=[triangulate('deck',d.supportPolygon??d.polygon)];s.colliders=guards(d);method='exact authored deck polygon and guards';
  } else if(d.kind==='dwelling-analytic-support-v1'){
    for(const f of d.floors){
      s.surfaces.push(triangulate('floor-'+f.level,f.outline,f.floorVoids,f.elevation));
      s.colliders.push(...f.walls.flatMap(w=>wallBoxes(f,w)));
    }
    for(const st of d.stairs)for(const [i,t] of st.treads.entries())s.surfaces.push(triangulate('tread-'+st.fromLevel+'-'+i,t.polygon,[],t.height));
    method='source floor holes, treads and oriented wall prisms minus original openings; closed inspection, not full shell clearance';
  } else if(a.kind==='dynamic-interactive'&&d.closedYaw!==undefined){
    // The leaf is a separate source GLB at its already authored CLOSED transform.
    // Conservative solid source envelope; never walkable or dynamic permission.
    s.colliders=[a.visual.bounds];method='closed leaf source visual bounds (conservative)';
  } else if(d.kind==='furniture'||d.kind==='window'){
    s.colliders=[a.visual.bounds];method='source occupied envelope (conservative, not exact mesh)';
  } else throw Error('unmapped source '+a.assetId+' '+d.kind);
  if(a.collision.supportRequired)assert(s.surfaces.length>0,a.assetId+' missing S');
  const parsed=parseCollisionSidecar(s,a.assetId);
  for(const i of chunks.flatMap(c=>c.instances).filter(i=>i.assetId===a.assetId)){
    const x=toSupportColliders(parsed,i.instanceId,i.transform,{domainId:i.domainId});assert(!x.truncated,a.assetId);
  }
  const content=JSON.stringify(s)+'\n';
  return {assetId:a.assetId,path:out+a.assetId+'.json',sha256:sha(content),sourceSha256:sha(bytes),method,content,
    surfaces:s.surfaces.length,triangles:s.surfaces.reduce((n,x)=>n+x.triangles.length,0),blockers:s.colliders.length};
}
const converted=assets.map(convert).filter(Boolean);
if(annexNeighbourhood){
  assert.equal(converted.length,62,'all original residence shells, leaves, casements, furniture and closed tower');
}else if(annexDwellings){
  assert.equal(assets.filter(a=>a.assetId.endsWith('.d-r5-aligned')).length,8,'original dwelling count');
  assert.equal(converted.length,57,'eight houses, 48 closed door leaves and the shared window');
}else assert.equal(converted.length,41);
if(annexNeighbourhood&&process.argv.includes('--emit-annex-pins')){
  const scratch=process.env.DEVSPACE_MANAGED_TEMP;
  assert(scratch,'annex output must stay inside managed temp');
  const root=resolve(scratch),destination=resolve(root,'annex-neighbourhood-pins-v1');
  assert(destination.startsWith(root+sep));fs.mkdirSync(destination);
  const byId=new Map(converted.map(a=>[a.assetId,a]));
  const requiredVisual=new Map();
  const manifest={schemaVersion:1,scope:'original closed dwellings, windows, furnishing and tower; no travel or open-door authorization',
    sourceRegistry:'e4cbbc3a6c1b4cf805e57be6af94beec1ee812792894371fbb25fbf80c953a16',
    chunks:chunks.map(c=>{
      const instances=c.instances.filter(i=>byId.has(i.assetId)||
        (exclusiveAcademy.has(i.assetId)&&i.instanceId.startsWith('annex-house-')));
      return {domainId:c.domainId,chunkId:c.chunkId,bounds:c.bounds,
        assetIds:[...new Set(instances.map(i=>i.assetId))],instances};
    }),
    assets:assets.map(a=>{
      const s=byId.get(a.assetId),v=a.visual.lods.find(v=>v.level===0),pin=v&&source.resourceIndex[v.uri];
      assert(s&&v&&pin&&v.uri.startsWith('/models/world-v4/sky/')&&pin.path==='public'+v.uri);
      assert.deepEqual(pin.externalDependencies,[],'external visual dependency needs its own mount pin');
      const visual=requiredVisual.get(v.uri)??fs.readFileSync(pin.path);
      requiredVisual.set(v.uri,visual);
      assert.equal(visual.length,pin.bytes);assert.equal(sha(visual),pin.sha256);
      const file=a.assetId+'.json';assert(/^[a-zA-Z0-9_.-]+$/.test(file));
      fs.writeFileSync(join(destination,file),s.content,{flag:'wx'});
      return {id:a.assetId,visual:{uri:pin.uri,bytes:pin.bytes,sha256:pin.sha256},
        support:{file,bytes:Buffer.byteLength(s.content),sha256:s.sha256,sourceSha256:s.sourceSha256}};
    })};
  fs.writeFileSync(join(destination,'manifest.json'),JSON.stringify(manifest),{flag:'wx'});
}
const args=process.argv.slice(2).filter(a=>!['--annex-dwellings','--annex-neighbourhood','--emit-annex-pins'].includes(a));
const start=Number(args[0]??0),count=Number(args[1]??0);
if(count>0)console.log(JSON.stringify(converted.slice(start,start+count)));
else console.log(JSON.stringify(converted.map(({content,...x})=>x)));
