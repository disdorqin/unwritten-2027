/* R6 first-piece read-only assembly closure. No registration/mount or new authority. */
import fs from 'node:fs';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {defaultPresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld} from '../../../src/presence/world-domain-registry.ts';
const B='assets-source/world-v4/review-d6-pre/';
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const hash=p=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const r=read(B+'registry-candidate.json'),q=read(B+'room-streaming-candidate.json'),a=read(B+'activities-candidate.json');
const uniq=v=>[...new Set(v)].sort();
const refs={},verify=(ref)=>{if(!refs[ref.path]){assert.equal(hash(ref.path),ref.sha256,ref.path);if(ref.bytes!==undefined)assert.equal(fs.statSync(ref.path).size,ref.bytes);refs[ref.path]=ref.sha256;}};
const chunks=Object.fromEntries(r.registryPayload.chunks.map(c=>[c.chunkId,c]));
const dyn=Object.fromEntries(r.dynamic.map(d=>[d.instanceId,d]));
const pp=Object.fromEntries(q.portals.map(p=>[p.id,p]));
function resources(ids,overrides=[]){
 const near=new Set(),supports=new Set(),assets=new Set(),seen=new Set();
 const refsByAsset={};const visualOverride=new Map(overrides.map(x=>[x.placementId,x]));
 function uri(u,set){if(set.has(u))return;const f=r.resourceIndex[u];assert(f,'resource '+u);verify(f);set.add(u);for(const d of f.externalDependencies??[])uri(d,set);}
 function asset(id,visual=true){const d=r.assetDefinitions[id];assert(d,id);assets.add(id);if(visual)uri(d.visual.lods[0].uri,near);
  if(seen.has(id))return;seen.add(id);const s=r.sidecarIndex[id];assert(s,id);verify(s.source);supports.add(s.source.path);
  for(const ref of s.sourceReferences??[]){if(typeof ref==='object'&&ref.path){verify(ref);supports.add(ref.path);}else if(typeof ref==='string'&&r.resourceIndex[ref])uri(ref,supports);else if(typeof ref==='string'){assert(fs.existsSync(ref),ref);supports.add(ref);refs[ref]??=hash(ref);}}
  if(s.v2Candidate?.path){verify(s.v2Candidate);supports.add(s.v2Candidate.path);}
  if(d.collision?.uri&&r.resourceIndex[d.collision.uri])uri(d.collision.uri,supports);
  for(const dep of d.dependencies??[])asset(typeof dep==='string'?dep:dep.assetId);
  refsByAsset[id]={source:s.source.path,category:s.category,requiredSupport:s.requiredSupport,mountAllowed:false};
 }
 for(const id of ids){const p=r.placements[id];assert(p,id);const i=chunks[p.sourceChunk].instances.find(i=>i.instanceId===id||i.instanceId===p.sourceInstanceId);assert(i,id);assert.equal(i.assetId,p.assetId);assert.deepEqual(i.transform,p.compiledTransform);asset(p.assetId,!visualOverride.has(id));if(dyn[id]){assert.equal(dyn[id].enabled,false);assert.equal(dyn[id].approvedBinding,null);}}
 for(const v of overrides){assert(ids.includes(v.placementId)||v.replacementOnly);uri(v.uri,near);}
 const bytes=set=>[...set].reduce((n,u)=>n+(r.resourceIndex[u]?.bytes??fs.statSync(u).size),0);
 return {placementIds:uniq(ids),assetIds:uniq(assets),visualUris:uniq(near),supportReferences:uniq(supports),visualBytes:bytes(near),supportBytes:bytes(supports),sidecarByAsset:refsByAsset,closedDynamicIds:ids.filter(id=>dyn[id]).sort(),mountAllowed:false};
}
function wire(domain,points){const d=defaultPresenceWorldDomains.find(x=>x.id===domain);assert(d);return points.map(p=>{const local=worldFootToPresenceLocal(d,{east:p[0],north:p[1],height:p[2]});assert(local,domain+' '+p);const back=presenceLocalFootToWorld(d,local);assert(Math.max(...[back.east,back.north,back.height].map((x,i)=>Math.abs(x-p[i])))<1e-7);return {world:p,local};});}
const skyChunks=['main-island-r2-1-0-0','sky-v4-annex-0-0'];
const skyIds=skyChunks.flatMap(k=>chunks[k].instances.map(x=>x.instanceId));
const houseGroups=['annex-house-25','annex-house-89'].map(id=>{
 const ids=skyIds.filter(i=>i===id||i.startsWith(id+'-'));
 const s=r.sidecarIndex[r.placements[id].assetId];const d=read(s.source.path);
 const doors=d.dynamicDoors.map(x=>{const inst='annex-'+x.instanceId;assert(ids.includes(inst)&&dyn[inst],inst);return {instanceId:inst,level:x.level,opening:x.opening,enabled:false};});
 const portals=d.portals.map(x=>({level:x.level,opening:x.opening,kind:x.kind,rooms:x.rooms,sourceA:x.a,sourceB:x.b,travelGeometryOnly:x.travel,visibility:x.visibility,dynamic:x.dynamic,leaf:doors.find(y=>y.level===x.level&&y.opening===x.opening)?.instanceId??null,enabled:false}));
 for(const p of portals.filter(p=>p.dynamic))assert(p.leaf,id+' missing door '+p.opening);
 return {id,body:id,allComponents:ids,roomsByFloor:d.floors.map(f=>({level:f.level,rooms:f.rooms})),stairs:d.stairs,portals,doors,supportSource:s.source.path,prewarm:'whole original house shell, furniture, windows, closed leaves and exact S; source room metadata does not yet authorize streaming or travel'};
});
const skyBase=skyIds.filter(id=>!houseGroups.some(g=>g.allComponents.includes(id)));
assert.deepEqual(uniq(skyBase),['annex-terrain-0-0','main-residential-bridge','main-terrain-1-0']);
assert.equal(skyIds.length,new Set(skyIds).size);
const skyWalk=[[101,32,750],[120,32,750],[128,32,750],[131.6,32,750],[131.6,60,750],[144,50,750],[176,50,750]];
const core=['sealed-canonical-approach','deck--6','expedition-outfit','expedition-outfit-airlock','port-common'];
const ship=q.ships.find(s=>s.id==='expedition');
const nearGroups=ship.sourceGroups;
assert.deepEqual(nearGroups,['exterior-expedition','corridor-expedition','habitat-expedition','cockpit-expedition']);
const stationIds=core.flatMap(k=>q.groups[k].instances);
const pending=nearGroups.flatMap(k=>q.groups[k].instances);
const groupSets=Object.fromEntries([...core,...nearGroups,'sealed-tremor-approach'].map(k=>[k,{role:q.groups[k].role,instances:q.groups[k].instances,P:q.groups[k].P,nearVisual:q.groups[k].nearVisual.map(x=>({placementId:x.placementId,uri:x.uri})),support:q.groups[k].support,mountAllowed:false}]));
const active=new Set(core);
const boundaries=uniq(core.flatMap(k=>q.groups[k].P).filter(k=>!active.has(k)));
const selectedPortals=q.portals.filter(p=>active.has(p.from)||active.has(p.to)||p.id.startsWith('sealed-'));
const boundaryLeaves=uniq(selectedPortals.flatMap(p=>[...(p.leafPlacementIds??[]),...(p.leafPlacementId?[p.leafPlacementId]:[]),...(p.leaves??[]).map(l=>l.id)]));
for(const p of q.portals){assert.equal(p.closedDefault,true);assert.equal(p.enabled,false);assert.equal(p.authority,null);}
for(const id of boundaryLeaves){assert(dyn[id]&&!dyn[id].enabled,id);}
const extraLeaves=boundaryLeaves.filter(id=>!stationIds.includes(id));
for(const id of ['r4-canonical-cap','r4-tremor-cap']){let p=r.placements[id],s=read(r.sidecarIndex[p.assetId].source.path);assert.equal(s.openable,false);assert(!dyn[id]);}
assert.equal(pp['sealed-canonical'].traversalEdge,false);assert.equal(pp['sealed-tremor'].traversalEdge,false);
const star=a.legacyActions.find(x=>x.id==='original-starport-S1');assert(star&&!star.enabled&&star.approvedActionId===null);
assert(a.stationProtectedInterfaces.canonical.originalFiveCabinsUnchanged);
const packet={version:'R6-first-piece-offline-v1',candidateOnly:true,mountAllowed:false,sourceHashes:Object.fromEntries(['registry-candidate.json','room-streaming-candidate.json','activities-candidate.json'].map(f=>[B+f,hash(B+f)])),
 sky:{domainReference:'sky',chunks:skyChunks,wholeChunks:true,atomicReplacementRequired:'full main island + functional annexes; this small fixture alone is not authorized to replace old city',basePlacements:skyBase,houses:houseGroups,resourceClosure:resources(skyIds),coordinateRoundtrip:wire('sky',skyWalk),routeWaypointsGeometryOnly:skyWalk.slice(0,5),houseThresholdsGeometryOnly:skyWalk.slice(5),unmountedBoundaryPolicy:'all omitted neighbor seams incl annex E192/N64 and main tile west/north/south remain fail-closed; no new collision wall or traversal claim; bridge only inside offline fixture',entry:'original sky transfer only; no new starport or registration'},
 station:{domainReference:'weiyang-hub',coreGroups:core,groupSets,coreResourceClosure:resources(stationIds),boundaryClosedLeafResourceClosure:resources(extraLeaves),deferredShipNear:resources(pending),deferredShipFar:resources(ship.exteriorFar.filter(x=>!x.replacementOnly).map(x=>x.placementId),ship.exteriorFar),ship:'expedition',farPolicy:'replacement visual only; full cockpit near restored exclusively; S independent; no eager traversal/preload',blockedNeighborGroups:boundaries,portalRecords:selectedPortals,protected:a.stationProtectedInterfaces,coordinateRoundtrip:wire('weiyang-hub',[[256,296.8,-6],[256,320,-6],[256,371,-6],[256,387,-6],[256,409.24,-6],[256,419.34,-6],[256,422,-6],...ship.actualRouteAssemblyENH]),sealedTremorGroup:'deferred; original source wall and cap retained; no traversal',authority:'original docking cabin and story permission only; all new gates unbound; no new entry; no recursive P loading'},
 originalStarportReference:star,allOriginalPortalStatesPreserved:true,readyToMount:false,blockers:['global provider actual obstacle/hull/BSP/dynamic runtime admission remains HOLD','real host room streaming, shared S lease, approved transfer authority and closed seam integration not tested','sky source package requires atomic full replacement; isolated piece is diagnostic only','all new openings disabled; omitted neighbor regions inaccessible until independently admitted']};
packet.verifiedResourceHashes=refs;
// Store selectors into the verified authoritative source rather than duplicating
// every polygon, furniture plan and every sidecar description into this packet.
for(const h of packet.sky.houses){h.roomsByFloor=h.roomsByFloor.map(f=>({level:f.level,count:f.rooms.length,sourceRef:h.supportSource+'#/floors/'+f.level+'/rooms'}));h.stairs={sourceRef:h.supportSource+'#/stairs'};}
for(const x of [packet.sky.resourceClosure,packet.station.coreResourceClosure,packet.station.boundaryClosedLeafResourceClosure,packet.station.deferredShipNear,packet.station.deferredShipFar])delete x.sidecarByAsset;
for(const [key,g] of Object.entries(packet.station.groupSets)){delete g.nearVisual;delete g.support;g.sourceRef=B+'room-streaming-candidate.json#/groups/'+key;}
packet.station.portalRecords=selectedPortals.map(p=>({id:p.id,from:p.from??null,to:p.to??null,closedDefault:p.closedDefault,enabled:false,sourceRef:B+'room-streaming-candidate.json#/portals/'+q.portals.indexOf(p)}));
packet.station.protected={canonical:a.stationProtectedInterfaces.canonical,endpoints:a.stationProtectedInterfaces.endpoints,sourceRef:B+'activities-candidate.json#/stationProtectedInterfaces'};
const part=process.argv[2];
if(part==='--verify-receipts'){
 const common={version:packet.version,candidateOnly:true,mountAllowed:false,sourceHashes:packet.sourceHashes};
 assert.deepEqual(read(B+'r6-first-piece-sky.json'),{...common,...packet.sky});
 assert.deepEqual(read(B+'r6-first-piece-station.json'),{...common,...packet.station});
 assert.deepEqual(read(B+'r6-first-piece-admission.json'),{...common,originalStarportReference:packet.originalStarportReference,allOriginalPortalStatesPreserved:packet.allOriginalPortalStatesPreserved,readyToMount:packet.readyToMount,blockers:packet.blockers,verifiedResourceHashes:refs});
 console.log('R6 first-piece receipt replay PASS');
 process.exit(0);
}
const json=JSON.stringify(packet);if(part!==undefined){const start=Number(part)*12000;console.log('R6_PART '+JSON.stringify({part:Number(part),total:Math.ceil(json.length/12000),data:json.slice(start,start+12000)}));}else console.log('R6_SUMMARY '+JSON.stringify({sky:packet.sky.resourceClosure.placementIds.length,station:packet.station.coreResourceClosure.placementIds.length,boundaryLeaves:extraLeaves.length,houseRooms:houseGroups.map(h=>h.roomsByFloor.map(f=>f.count)),resources:Object.keys(refs).length,skyVisualBytes:packet.sky.resourceClosure.visualBytes,stationVisualBytes:packet.station.coreResourceClosure.visualBytes,shipFarBytes:packet.station.deferredShipFar.visualBytes,shipNearBytes:packet.station.deferredShipNear.visualBytes,parts:Math.ceil(json.length/12000)}));
