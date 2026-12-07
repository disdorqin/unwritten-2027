/** Compile companion UW-WP metadata without rewriting accepted registry bytes.
 * Rooms are exact oriented volumes; portals are physical prefetch hints only. */
import fs from 'node:fs';import crypto from 'node:crypto';import assert from 'node:assert/strict';
const src='assets-source/world-v4/underground/c6-pre/',dir='public/models/world-v4/underground/runtime/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=p=>sha(fs.readFileSync(p));
const frozen=read(src+'registry-candidate.json'),overlay=read(src+'c12-closed-aggregate-light-r2.json').roomMetadata;
assert.equal(hash(src+'registry-candidate.json'),'0e0996eed7c713b7cc46a39944cac965ed976cf560bccc58be890d84c050d7c7');
const map=(t,p)=>t.rotation.map((row,i)=>row.reduce((s,v,j)=>s+v*p[j],t.translation[i]));
const corners=(lo,hi,t)=>[lo[0],hi[0]].flatMap(x=>[lo[1],hi[1]].flatMap(y=>[lo[2],hi[2]].map(z=>map(t,[x,y,z]))));
const sub=(a,b)=>a.map((x,i)=>x-b[i]),dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const box=(ps)=>({min:[0,1,2].map(i=>Math.min(...ps.map(p=>p[i]))),max:[0,1,2].map(i=>Math.max(...ps.map(p=>p[i])))});
function makeRoom(id,chunkId,domainId,cs,aliases,source){
 const origin=cs[0],edges=[cs[4],cs[2],cs[1]].map(p=>sub(p,origin)),size=edges.map(e=>Math.hypot(...e)),axes=edges.map((e,i)=>e.map(x=>x/size[i]));
 assert(size.every(n=>n>0));assert(Math.abs(dot(axes[0],axes[1]))<1e-8&&Math.abs(dot(axes[0],axes[2]))<1e-8&&Math.abs(dot(axes[1],axes[2]))<1e-8);
 return {id,chunkId,domainId,layerId:domainId+'@'+Number(origin[2].toFixed(6)),origin,axes,size,bounds:box(cs),aliases:[...new Set(aliases)],source};
}
const rooms=[],rawPortals=[];
for(const group of frozen.regions){
 const t=group.assemblyToWorld;
 for(const c of group.rooms){
  for(let i=0;i<c.rooms.length;i++){
   const r=c.rooms[i],cs=corners(...r.bounds,t),b=box(cs);
   for(const k of ['min','max'])assert(b[k].every((v,j)=>Math.abs(v-r.worldBounds[k][j])<1e-6),'source room frame changed');
   const base=c.chunkId+'/'+r.id,duplicate=c.rooms.filter(q=>q.id===r.id).length>1;
   rooms.push(makeRoom(duplicate?base+'@'+Number(cs[0][2].toFixed(6))+'#'+i:base,c.chunkId,c.domainId,cs,[base,c.pack+'/'+r.id],{group:group.group,pack:c.pack,sourceRoom:r.id}));
  }
 }
 for(let i=0;i<group.portals.length;i++){
  const p=group.portals[i];assert.equal(p.authority,'unbound');
  rawPortals.push({id:group.group+'/portal-'+i,a:p.a,b:p.b,point:p.worldPoint,width:p.width,height:p.height,kind:p.kind??'physical-review',authority:'none'});
 }
}
for(const r of overlay.rooms){
 const chunkId=r.id.slice(0,r.id.lastIndexOf('/')),c=frozen.registryPayload.chunks.find(c=>c.chunkId===chunkId);assert(c);
 rooms.push(makeRoom(r.id,chunkId,c.domainId,r.worldCorners,[r.id],{group:'closed-r2-overlay',sourceRoom:r.id}));
}
for(let i=0;i<overlay.portals.length;i++){const p=overlay.portals[i];assert(!p.enabled&&p.authority==='unbound');rawPortals.push({id:'overlay/portal-'+i,a:p.a,b:p.b,point:p.point,width:p.width,height:p.height,kind:'overlay-review',authority:'none'})}
assert.equal(new Set(rooms.map(r=>r.id)).size,rooms.length);
function endpoint(name,point,width,chunks,rs){
 if(chunks.has(name))return {chunkId:name,domainId:chunks.get(name).domainId};
 const choices=rs.filter(r=>r.aliases.includes(name));
 if(choices.length===1)return {roomId:choices[0].id,chunkId:choices[0].chunkId,domainId:choices[0].domainId};
 if(choices.length>1){
  const near=choices.filter(r=>{const p=sub(point,r.origin),q=r.axes.map(a=>dot(a,p));return q.every((v,i)=>v>=-(i===2?.1:width/2+.25)&&v<=r.size[i]+(i===2?.1:width/2+.25))});
  if(near.length===1)return {roomId:near[0].id,chunkId:near[0].chunkId,domainId:near[0].domainId};
 }
 return null;
}
for(const label of ['c-p01-closed','c-full-closed-r2']){
 const regPath=dir+label+'.registry.json',reg=read(regPath),chunks=new Map(reg.chunks.map(c=>[c.chunkId,c])),selected=rooms.filter(r=>chunks.has(r.chunkId));
 for(const r of selected)assert.equal(r.domainId,chunks.get(r.chunkId).domainId);
 const portals=[],unresolved=[];
 for(const p of rawPortals){
  const a=endpoint(p.a,p.point,p.width,chunks,selected),b=endpoint(p.b,p.point,p.width,chunks,selected);
  const close=e=>{const bound=chunks.get(e.chunkId).bounds;return p.point.every((v,i)=>v>=bound.min[i]-(i===2?.25:Math.max(1,p.width/2+.25))&&v<=bound.max[i]+(i===2?.25:Math.max(1,p.width/2+.25)))};
  if(a&&b&&close(a)&&close(b)){portals.push({...p,a,b,prefetchOnly:true,transferAllowed:false})}
  else if(a||b||label==='c-full-closed-r2')unresolved.push({id:p.id,a:p.a,b:p.b,reason:a&&b?'source-point-outside-endpoint-coverage':'missing-or-ambiguous-source-endpoint'});
 }
 const manifest={schemaVersion:1,selectionId:label,registrySha256:hash(regPath),sourceRegistrySha256:hash(src+'registry-candidate.json'),sourceOverlaySha256:hash(src+'c12-closed-aggregate-light-r2.json'),
 authority:'none',rooms:selected,portals,unresolved};
 const bytes=JSON.stringify(manifest)+'\n',name=label+'.partition.json';fs.writeFileSync(dir+name,bytes);
 console.log(JSON.stringify({selection:label,uri:'/models/world-v4/underground/runtime/'+name,sha256:sha(bytes),bytes:Buffer.byteLength(bytes),rooms:selected.length,portals:portals.length,unresolved:unresolved.length,crossDomain:portals.filter(p=>p.a.domainId!==p.b.domainId).length}));
}
