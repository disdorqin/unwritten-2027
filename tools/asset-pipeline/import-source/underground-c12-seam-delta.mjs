import {closedReceiptHash} from './closed-receipt-pin.mjs';
/** C12: compose only previously verified source aperture candidates.
 * Pure data composition; default selection untouched. No host authorization. */
import fs from 'node:fs';import crypto from 'node:crypto';import assert from 'node:assert/strict';
const root='assets-source/world-v4/underground/',base=root+'c6-pre/',read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p)),digest=x=>sha(JSON.stringify(x));
const coord=(f,p)=>f.rotation.map((r,i)=>r.reduce((s,v,j)=>s+v*p[j],f.translation[i])),yaw=q=>2*Math.atan2(q[2],q[3]),qz=t=>[0,0,Math.sin(t/2),Math.cos(t/2)],rot=(p,t)=>[Math.cos(t)*p[0]-Math.sin(t)*p[1],Math.sin(t)*p[0]+Math.cos(t)*p[1],p[2]],pose=(f,off=[0,0,0])=>({position:coord(f,off),rotation:qz(Math.atan2(f.rotation[1][0],f.rotation[0][0])),scale:[1,1,1]}),compose=(p,t)=>({position:rot(t.position,yaw(p.rotation)).map((v,i)=>v+p.position[i]),rotation:qz(yaw(p.rotation)+yaw(t.rotation)),scale:t.scale});
const boundsTransform=(b,t)=>{const p=[b.min[0],b.max[0]].flatMap(e=>[b.min[1],b.max[1]].flatMap(n=>[b.min[2],b.max[2]].map(h=>rot([e,n,h],yaw(t.rotation)).map((v,i)=>v+t.position[i]))));return {min:[0,1,2].map(i=>Math.min(...p.map(v=>v[i]))),max:[0,1,2].map(i=>Math.max(...p.map(v=>v[i])))};};
export function seamDelta(closedChunks,reg,includeMine=false){
 const canonical=new Map(reg.registryPayload.chunks.flatMap(c=>c.assets.map(a=>[a.assetId,a]))),parent=read(base+'c12-closed-aggregate-light-r2.json'),out=[];
 assert.equal(closedChunks.length,94);for(const c of closedChunks)assert.equal(digest(c),parent.chunkDigests.find(x=>x.id===c.chunkId).sha256,'parent '+c.chunkId);
 for(const prefix of ['c08-seam','c08-palace-seam',...(includeMine?['c08-mine-seam']:[])]){
  const r=read(base+prefix+'-revision.json'),s=read(base+prefix+'-selection.json');assert.equal(closedReceiptHash(base+prefix+'-revision.json',s.revisionSha256),s.revisionSha256);assert(!r.mountAllowed&&!s.mountAllowed);
  for(const g of r.groups){const a=read(root+'r4/legacy-bridge/'+g.group+'/adapter.json'),e=s.results.find(x=>x.group===g.group),old=closedChunks.find(c=>c.chunkId===e.ownerChunk);assert(old&&e.closed.default&&!e.closed.route.pass&&e.open.route.pass&&e.open.route.blocked===0);assert.equal(digest(old),e.closed.originalChunkHash);assert.equal(closedReceiptHash(root+'r4/legacy-bridge/'+g.group+'/adapter.json',g.existingAdapterSha256),g.existingAdapterSha256);
   const c=structuredClone(old);c.assets=[];c.instances=[];c.bounds=null;const rooms=[],portals=[],sources=[];
   function append(m,t,semantic){
    assert.equal(closedReceiptHash(m.manifest,m.manifestSha256),m.manifestSha256);sources.push({path:m.manifest,sha256:m.manifestSha256});
    const v=read(m.manifest),assets=v.assets.map(a=>{const p=canonical.get(a.assetId);if(p){assert.deepEqual(p,a);return p;}const raw=read('public'+a.collision.uri);assert.equal(raw.schemaVersion,2);assert.deepEqual(raw.frame,{space:'instance-local',axes:'THREE'});return a;});
    for(const x of assets){const exists=c.assets.find(a=>a.assetId===x.assetId);if(exists)assert.deepEqual(exists,x);else c.assets.push(x);}
    c.instances.push(...v.instances.map(i=>({...i,instanceId:c.chunkId+'.'+i.instanceId,chunkId:c.chunkId,domainId:c.domainId,transform:compose(t,i.transform)})));
    const b=boundsTransform(v.bounds,t);c.bounds=c.bounds?{min:c.bounds.min.map((v,i)=>Math.min(v,b.min[i])),max:c.bounds.max.map((v,i)=>Math.max(v,b.max[i]))}:b;
    if(semantic){const p=root+'native-fusion/'+m.pack+'/recipe.json',recipe=read(p);sources.push({path:p,sha256:hash(p)});
     for(const q of recipe.rooms)rooms.push({id:c.chunkId+'/'+m.pack+'/'+q.id,layerId:c.domainId+'@'+(t.position[2]+q.bounds[0][2]),bounds:boundsTransform({min:q.bounds[0],max:q.bounds[1]},t),localBounds:q.bounds,transform:t,enabled:false});
     for(const q of recipe.portals){
      let from=q.a,sourceRoomCorrection=null;
      if(g.group==='mine'&&q.b==='legacy-connector'&&q.a==='room'){
       assert(!recipe.rooms.some(r=>r.id===q.a));const candidates=recipe.rooms.filter(r=>q.point.every((v,i)=>v>=r.bounds[0][i]-1e-8&&v<=r.bounds[1][i]+1e-8));assert.equal(candidates.length,1);assert.equal(candidates[0].id,'east-bay');from=candidates[0].id;sourceRoomCorrection={from:q.a,to:from,basis:'unique exact local room bounds at authored source aperture',originalRecipeUnchanged:true};
      }
      portals.push({a:c.chunkId+'/'+m.pack+'/'+from,b:c.chunkId+'/'+m.pack+'/'+q.b,point:compose(t,{position:q.point,rotation:[0,0,0,1],scale:[1,1,1]}).position,width:q.width,height:q.height,authority:'unbound',enabled:false,...(sourceRoomCorrection?{sourceRoomCorrection}:{})});
     }
    }
   }
   append(g.mouthManifest,pose(a.localToWorld,a.replacement.localOffset),true);
   append(g.sourcePatch,pose(g.oldFrame,g.sourcePatch.oldOrigin),false);
   append(g.connector,g.connector.reuse?pose(a.segments[0].world):pose(g.oldFrame,g.connector.oldOrigin),true);
   assert.equal(digest(c),e.open.chunkSha256,'exact prior isolated owner '+g.group);
   assert.equal(c.instances.length,e.open.instances);assert.equal(c.assets.length,e.open.assets);
   for(const x of e.open.resources)assert.equal(closedReceiptHash('public'+x.uri,x.sha256),x.sha256);
   const mouth=portals.find(p=>p.b.endsWith('/legacy-connector')),end=portals.find(p=>p.b===c.chunkId+'/'+g.connector.pack+'/'+(g.connector.reuse?'out':'new')),start=portals.find(p=>p.a===c.chunkId+'/'+g.connector.pack+'/'+(g.connector.reuse?'in':'old'));
   assert(mouth&&end&&start);const gap=Math.hypot(...mouth.point.map((v,i)=>v-end.point[i]));assert(gap<1e-8);
   const links=[{a:mouth.a,b:end.a,point:mouth.point,gapM:gap,width:Math.min(mouth.width,end.width),height:Math.min(mouth.height,end.height),replacesStubs:[mouth.b,end.b],enabled:false,authority:'unbound'},{a:'original/'+g.group+'/approved-source-aperture',b:start.b,point:start.point,oldSafeFoot:g.worldRoute[0],width:start.width,height:start.height,enabled:false,authority:'unbound',requiresExactSourceSelectors:true}];
   assert(links.every(l=>rooms.some(r=>r.id===l.b)));assert(rooms.some(r=>r.id===links[0].a));
   out.push({group:g.group,ownerChunk:c.chunkId,links,oldHash:digest(old),newHash:digest(c),oldInstances:old.instances.length,newInstances:c.instances.length,oldAssets:old.assets.length,newAssets:c.assets.length,sourceReplacement:g.sourcePatch.sourceReplacement,sourceSelectors:g.sourcePatch.selectors,sourceRevisionSha256:s.revisionSha256,selectionSha256:hash(base+prefix+'-selection.json'),sources,rooms,portals,worldRoute:g.worldRoute,resourceRefs:e.open.resources,chunk:c,requiresAtomicOldVAndSReplacement:true,defaultClosed:true,mountAllowed:false});
  }
 }
 assert.equal(out.length,includeMine?4:3);assert.equal(new Set(out.map(o=>o.ownerChunk)).size,out.length);
 return out;
}
