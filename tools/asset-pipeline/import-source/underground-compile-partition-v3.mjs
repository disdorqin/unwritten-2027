/** Recover only exact, selected source floor/portal identities; no invented
 * rooms, transfer rights or collider edits. Preserve every accepted v2 byte. */
import fs from 'node:fs';import crypto from 'node:crypto';import assert from 'node:assert/strict';
const dir='public/models/world-v4/underground/runtime/',src='assets-source/world-v4/underground/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8')),hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const frozen=read(src+'c6-pre/registry-candidate.json'),overlay=read(src+'c6-pre/c12-closed-aggregate-light-r2.json').roomMetadata;
assert.equal(hash(src+'c6-pre/registry-candidate.json'),'0e0996eed7c713b7cc46a39944cac965ed976cf560bccc58be890d84c050d7c7');
const full=read(dir+'c-full-closed-r2.partition-v2.json'),reg=read(dir+'c-full-closed-r2.registry.json');
assert.equal(hash(dir+'c-full-closed-r2.partition-v2.json'),'b814d3070db308e7c276fde097d0a139904e74dbfad69f013f5ecc26a265b077');
assert.equal(hash(dir+'c-full-closed-r2.registry.json'),full.registrySha256);
const chunks=new Map(reg.chunks.map(c=>[c.chunkId,c])),rooms=new Map(full.rooms.map(r=>[r.id,r])),added=[],zones=[];
const raw=new Map(frozen.regions.flatMap(g=>g.portals.map((p,i)=>[g.group+'/portal-'+i,{...p,id:g.group+'/portal-'+i,point:p.worldPoint,group:g}])));
for(let i=0;i<overlay.portals.length;i++)raw.set('overlay/portal-'+i,{...overlay.portals[i],id:'overlay/portal-'+i,kind:'overlay-review'});
const dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),delta=(a,b)=>a.map((v,i)=>v-b[i]);
const within=(room,p,tol=1e-6)=>room.axes.every((a,i)=>{const x=dot(a,delta(p,room.origin));return x>=-tol&&x<=room.size[i]+tol});
const end=(r,resolution)=>({roomId:r.id,chunkId:r.chunkId,domainId:r.domainId,resolution});
const chunkEnd=(c,resolution)=>({chunkId:c.chunkId,domainId:c.domainId,resolution});
function sourceFloor(c,assetSuffix){
 const matches=c.instances.filter(i=>i.assetId.endsWith(assetSuffix));assert.equal(matches.length,1,c.chunkId+assetSuffix);
 const instance=matches[0],a=reg.sharedAssets[instance.assetId],p='public'+a.collision.uri;
 assert.equal(hash(p),a.collision.sha256);assert.equal(fs.statSync(p).size,a.collision.byteLength);
 const s=read(p);assert.equal(s.schemaVersion,2);assert.deepEqual(s.frame,{space:'instance-local',axes:'THREE'});assert(s.floors.length);
 const t=instance.transform;assert.deepEqual(t.scale,[1,1,1]);assert.equal(t.rotation[0],0);assert.equal(t.rotation[1],0);
 const angle=2*Math.atan2(t.rotation[2],t.rotation[3]),cos=Math.cos(angle),sin=Math.sin(angle),axes=[[cos,sin,0],[-sin,cos,0],[0,0,1]];
 const map=p=>t.position.map((v,i)=>v+axes.reduce((s,a,j)=>s+a[i]*p[j],0));
 const local=p=>axes.map(a=>dot(a,delta(p,t.position)));
 const floors=s.floors.map(f=>({min:[f.min[0],-f.max[2],f.min[1]],max:[f.max[0],-f.min[2],f.max[1]]}));
 return {c,instance,a,s,floors,axes,map,local,proof:{assetId:a.assetId,instanceId:instance.instanceId,collisionUri:a.collision.uri,collisionSha256:a.collision.sha256,visualSha256:a.visual.lods.find(l=>l.level===0).sha256}};
}
function zone(f,id,height,source){
 assert.equal(f.floors.length,1);const {min,max}=f.floors[0],origin=f.map([min[0],min[1],max[2]]),size=[max[0]-min[0],max[1]-min[1],height];
 const corners=[0,1].flatMap(i=>[0,1].flatMap(j=>[0,1].map(k=>origin.map((v,a)=>v+i*size[0]*f.axes[0][a]+j*size[1]*f.axes[1][a]+k*size[2]*f.axes[2][a]))));
 const bounds={min:[0,1,2].map(i=>Math.min(...corners.map(p=>p[i]))),max:[0,1,2].map(i=>Math.max(...corners.map(p=>p[i])))};
 assert(bounds.min.every((v,i)=>v>=f.c.bounds.min[i]-1e-6)&&bounds.max.every((v,i)=>v<=f.c.bounds.max[i]+1e-6));
 const r={id,chunkId:f.c.chunkId,domainId:f.c.domainId,layerId:f.c.domainId+'@'+Number(origin[2].toFixed(6)),origin,axes:f.axes,size,bounds,aliases:[id],source:{kind:'open-support-prefetch-zone',notEnclosedRoom:true,notClearanceClaim:true,...f.proof,...source}};
 assert(!rooms.has(id));rooms.set(id,r);zones.push(r);return r;
}
function add(p,a,b,proof){
 assert(p.authority==='unbound'&&a&&b&&a.domainId===b.domainId);
 assert(!full.portals.some(x=>x.id===p.id)&&!added.some(x=>x.id===p.id));
 for(const e of [a,b]){const c=chunks.get(e.chunkId);assert(c&&p.point.every((v,i)=>v>=c.bounds.min[i]-(i===2?.25:p.width/2+.25)&&v<=c.bounds.max[i]+(i===2?.25:p.width/2+.25)),p.id+' endpoint outside actual chunk')}
 added.push({id:p.id,a,b,point:p.point,width:p.width,height:p.height,kind:p.kind,authority:'none',prefetchOnly:true,transferAllowed:false,sourceProof:proof});
}
// 13 real authored front door / porch floors. Exact placement identity from
// original source, not a nearest-room search. The open volume's vertical
// extent is the actual portal height, purely a prefetch envelope.
for(const u of full.unresolved.filter(p=>p.a.endsWith('/porch'))){
 const p=raw.get(u.id),name=p.a.split('/')[0],source=read(p.group.source.path);assert.equal(hash(p.group.source.path),p.group.source.sha256);
 const placements=source.placements.filter(x=>x.instance===name||x.pack===name);assert.equal(placements.length,1);
 const placement=placements[0],c=chunks.get(placement.chunkId),f=sourceFloor(c,'.shell.porch'),recipePath=src+'native-fusion/'+placement.pack+'/recipe.json',recipe=read(recipePath);
 const doors=recipe.portals.filter(x=>x.a==='porch'&&x.b===p.b.split('/')[1]);assert.equal(doors.length,1);
 const door=doors[0];assert.equal(door.kind,'dynamicDoor');assert.equal(door.width,p.width);assert.equal(door.height,p.height);
 assert(f.map(door.point).every((v,i)=>Math.abs(v-p.point[i])<1e-6));
 const part=recipe.parts.filter(x=>x.region==='porch'&&x.role==='floor');assert.equal(part.length,1);
 const floor=f.floors[0];for(let i=0;i<3;i++){assert(Math.abs(floor.min[i]-(part[0].c[i]-part[0].s[i]/2))<1e-5);assert(Math.abs(floor.max[i]-(part[0].c[i]+part[0].s[i]/2))<1e-5)}
 const r=zone(f,c.chunkId+'/porch',p.height,{recipePath,recipeSha256:hash(recipePath)});
 const inside=rooms.get(c.chunkId+'/'+door.b);assert(inside&&within(inside,p.point,.25));
 assert(within(r,p.point,.05));add(p,end(r,'exact-porch-support'),end(inside,'source-room'),f.proof);
}
// F1 overlay called original warehouse room "base-room"; original frozen
// source names it "room". Check each exact overlay point in both volumes.
for(let i=2;i<=5;i++){
 const p=raw.get('overlay/portal-'+i),a=rooms.get(p.a.replace(/\/base-room$/,'/room')),b=rooms.get(p.b);
 assert(a&&b&&a.chunkId===b.chunkId&&within(a,p.point,.15)&&within(b,p.point,.15));
 add(p,end(a,'exact-source-base-room'),end(b,'overlay-room'),{sourceOverlaySha256:full.sourceOverlaySha256});
}
const wall=chunks.get('uw.c.connected.wall'),walkway=sourceFloor(wall,'f1-upper-wall-loop.shell.walkway');
const gallery=rooms.get(wall.chunkId+'/upper-gallery');assert(gallery);
const walkZone=zone(walkway,wall.chunkId+'/retained-walkway',3.8,{sourceOverlaySha256:full.sourceOverlaySha256});
for(let i=6;i<=7;i++){
 const p=raw.get('overlay/portal-'+i);assert(within(gallery,p.point,.15)&&within(walkZone,p.point,.15));
 add(p,end(gallery,'overlay-room'),end(walkZone,'exact-selected-walkway-support'),walkway.proof);
}
// Each of two stair flights is a sloped support zone, NOT an invented
// rectangular room. Bind the exact chunk-level endpoint and tread proof.
for(const [bottom,top,suffix] of [[34,36,'4.1'],[35,37,'25.9']]){
 const f=sourceFloor(wall,'.shell.stair-'+suffix);assert.equal(f.floors.length,18);
 for(const [i,room,isBottom] of [[bottom,rooms.get(wall.chunkId+'/street'),true],[top,walkZone,false]]){
  const p=raw.get('city/portal-'+i),q=f.local(p.point),tread=isBottom?f.floors[0]:f.floors.at(-1);
  assert(q[0]>=tread.min[0]&&q[0]<=tread.max[0]&&q[1]>=tread.min[1]-1e-6&&q[1]<=tread.max[1]+1e-6);
  assert(Math.abs(tread.max[2]-q[2])<=.17&&within(room,p.point,.15));
  const stair=chunkEnd(wall,'exact-stair-tread-endpoint'),roomEnd=end(room,isBottom?'source-room':'exact-selected-walkway-support');
  add(p,isBottom?roomEnd:stair,isBottom?stair:roomEnd,{...f.proof,tread:isBottom?0:17,stepHeightM:tread.max[2]-q[2]});
 }
}
// R4 west terrace -> wall is a source-named connection; the exact point is
// on the shared boundary of the retained street and terrace.
{
 const p=raw.get('city/portal-11'),a=rooms.get(p.a),b=rooms.get(wall.chunkId+'/street');
 assert(a&&b&&within(a,p.point,.01)&&within(b,p.point,.01));
 add(p,end(a,'source-room'),end(b,'source-wall-street'),{sourceAssemblySha256:p.group.source.sha256});
}
// Original two mine link seam endpoints and terrace-to-annex street.
// Exact authored endpoint identities and shared room boundary, no distance
// heuristic or guessed donor-house permission.
for(const [id,aId,bId] of [
 ['mine/portal-7','uw.c.connected.mine-m1/haul-east','uw.c.connected.mine-camp-link/passage'],
 ['mine/portal-8','uw.c.connected.mine-camp-link/passage','uw.c.connected.camp-campus-return-linked/street'],
 ['city/portal-12','uw.c.connected.r4-city-core-east/terrace-1','uw.c.connected.annex/annex-street']
]){
 const p=raw.get(id),a=rooms.get(aId),b=rooms.get(bId);
 assert(a&&b&&within(a,p.point,.05)&&within(b,p.point,.05));
 add(p,end(a,'exact-source-seam-room'),end(b,'exact-source-seam-room'),{sourceAssemblySha256:p.group.source.sha256});
}
// Six earlier labels describe exactly the same physical apertures as
// already admitted canonical records. Keep only one runtime portal each.
const aliases=[];
for(const [id,canonicalId] of [
 ['mine/portal-13','mine/portal-27'],['mine/portal-20','mine/portal-27'],['mine/portal-21','mine/portal-28'],
 ['palace/portal-3','palace/portal-11'],['palace/portal-4','palace/portal-11'],['palace/portal-5','palace/portal-12']
]){
 const p=raw.get(id),canonical=full.portals.find(x=>x.id===canonicalId);
 assert(canonical&&p.kind==='walk'&&p.authority==='unbound');
 assert.deepEqual(p.point,canonical.point);assert.equal(p.width,canonical.width);assert.equal(p.height,canonical.height);
 aliases.push({id,canonicalId,sourceEndpoints:[p.a,p.b],sourceAssemblySha256:p.group.source.sha256,authority:'none'});
}
for(const label of ['c-p01-closed','c-full-closed-r2']){
 const prior=read(dir+label+'.partition-v2.json'),ids=new Set(read(dir+label+'.registry.json').chunks.map(c=>c.chunkId));
 const recovered=added.filter(p=>ids.has(p.a.chunkId)&&ids.has(p.b.chunkId));
 const sourceAliases=aliases.filter(a=>prior.portals.some(p=>p.id===a.canonicalId)&&prior.unresolved.some(u=>u.id===a.id));
 const all={...prior,rooms:[...prior.rooms,...zones.filter(r=>ids.has(r.chunkId))],portals:[...prior.portals,...recovered],sourceAliases,
  unresolved:prior.unresolved.filter(u=>!recovered.some(p=>p.id===u.id)&&!sourceAliases.some(a=>a.id===u.id)),sourcePartitionV2Sha256:hash(dir+label+'.partition-v2.json')};
 const out=dir+label+'.partition-v3.json';fs.writeFileSync(out,JSON.stringify(all)+'\n');
 console.log(JSON.stringify({label,sha256:hash(out),rooms:all.rooms.length,openZones:all.rooms.length-prior.rooms.length,portals:all.portals.length,recovered:recovered.map(p=>p.id),aliases:sourceAliases,unresolved:all.unresolved.length}));
}
