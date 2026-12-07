/** Probe ALL existing flat route segments on exact pinned AB SupportIndex.
 * Not a movement controller or permission proof. Locked/dynamic sites remain
 * closed. Results are diagnosis, not a blanket assertion of traversability. */
import fs from 'node:fs';import path from 'node:path';import assert from 'node:assert/strict';import {pathToFileURL} from 'node:url';import crypto from 'node:crypto';import {execFileSync} from 'node:child_process';
const root=process.cwd(),src=path.join(root,'assets-source/world-v4/underground/c6-pre'),read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const reg=read(path.join(src,'registry-candidate.json')),ref=execFileSync('git',['rev-parse',process.argv[2]??reg.referenceAB],{encoding:'utf8'}).trim(),original=ref===reg.referenceAB,pin=original?path.join(root,'.evidence/c6-pre-ab-pinned',ref):path.join(root,'.evidence/c6-walk-pinned',ref);
const pinned=original?reg.pinnedAB:read(path.join(src,'walk-replay-'+ref.slice(0,9)+'-all.json')).sources;
for(const x of pinned){const b=fs.readFileSync(path.join(pin,x.path));assert.equal(crypto.createHash('sha256').update(b).digest('hex'),x.sha256);assert.ok(b.equals(execFileSync('git',['show',ref+':'+x.path])))}
const {SupportIndex}=await import(pathToFileURL(path.join(pin,'src/client/engine/physics/support.ts')).href);
const {parseCollisionSidecar,toSupportColliders}=await import(pathToFileURL(path.join(pin,'src/client/engine/physics/collision-sidecar.ts')).href);
const groups=[];const contacts=[];
for(const d of reg.domainPartitions){
 const r={group:d.domainId.split('/').at(-1),domainId:d.domainId,rooms:reg.regions.flatMap(g=>g.rooms).filter(c=>c.domainId===d.domainId)};
 const index=new SupportIndex(),candidates=reg.registryPayload.chunks.filter(c=>c.domainId===r.domainId),byId=new Map();
 for(const c of candidates){const assets=new Map(c.assets.map(a=>[a.assetId,a]));for(const i of c.instances){
  const a=assets.get(i.assetId),raw=read(path.join(root,'public',a.collision.uri.slice(1))),res=toSupportColliders(parseCollisionSidecar(raw,a.assetId),i.instanceId,i.transform);
  for(const x of [...res.floors,...res.blockers]){index.insert(x);byId.set(x.id,x)}
 }}
 let samples=0,supported=0,blocked=0,unsupported=0,nonflatSegments=0,routeCount=0,raisedThreshold=0,closedDoor=0;const problems=[];
 const dynamic=new Map(reg.dynamic.map(x=>[x.instanceId,x]));
 const dynamicIds=[...dynamic.keys()];
 function blockersAt(p,standH){
  const hits=[];
  for(const c of byId.values()){
   const f=c.footprint;if(f.east<p[0]-.27||f.west>p[0]+.27||f.north<p[1]-.27||f.south>p[1]+.27||c.topH<=standH+.025||c.bottomH>=standH+1.775)continue;
   const one=new SupportIndex();one.insert(c);
   if(one.bodyBlocked({east:p[0],north:p[1],standH,radius:.27,bodyHeight:1.8}))hits.push({id:c.id,walkable:c.walkable,topH:c.topH,bottomH:c.bottomH,dynamic:dynamicIds.some(i=>c.id.startsWith(i+':'))});
  }return hits;
 }
 for(const c of r.rooms)for(const q of c.routes){
  if(q.id==='inside-inspection-only')continue;
  routeCount++;let n=0,bad=0,first;
  for(let k=1;k<q.worldPoints.length;k++){
   const a=q.worldPoints[k-1],b=q.worldPoints[k];
   if(Math.abs(a[2]-b[2])>1e-5){nonflatSegments++;continue}
   const length=Math.hypot(b[0]-a[0],b[1]-a[1]);if(length<1e-7)continue;
   const count=Math.ceil(length/.25);
   for(let j=0;j<=count;j++){
    const p=a.map((v,i)=>v+(b[i]-v)*j/count);n++;samples++;
    let h=index.query({east:p[0],north:p[1],heightH:p[2]+.025,maxDrop:.06});
    let floor=!!h&&Math.abs(h.topH-p[2])<=.025,standH=p[2],adjusted=false;
    // Actual R5 porch floor is 3.5cm above the earlier route datum.
    // Only the named authored porch is accepted for this diagnostic.
    if(!floor){const up=index.query({east:p[0],north:p[1],heightH:p[2]+.045,maxDrop:.06});
     if(up&&up.colliderId.includes('.shell.porch.')&&Math.abs(up.topH-p[2]-.035)<1e-5){h=up;floor=true;standH=up.topH;adjusted=true;raisedThreshold++}
    }
    const body=index.bodyBlocked({east:p[0],north:p[1],standH,radius:.27,bodyHeight:1.8});
    if(floor&&!body){supported++;continue}
    const hits=body?blockersAt(p,standH):[];
    if(!floor)unsupported++;else {blocked++;if(hits.length&&hits.every(x=>x.dynamic))closedDoor++}
    bad++;const finding={point:p,kind:!floor?'support-miss':'body-blocked',hit:h,raisedThreshold:adjusted,blockers:hits};first??=finding;contacts.push({domainId:r.domainId,chunkId:c.chunkId,pack:c.pack,routeId:q.id,segment:k,sample:j,standH,...finding});
   }
  }
  if(bad)problems.push({chunkId:c.chunkId,pack:c.pack,routeId:q.id,samples:n,failed:bad,first});
 }
 groups.push({group:r.group,domainId:r.domainId,routeCount,samples,supported,blocked,unsupported,raisedThreshold,closedDoor,nonflatSegments,problems,scope:'flat route samples in closed-state selected assembly; D external S not inserted; no authorized movement or domain transfer'});
 console.log('C6_ROUTE_PROBE',r.group,samples,supported,blocked,unsupported,problems.length);
}
fs.writeFileSync(path.join(src,original?'support-route-probe.json':'support-route-probe-'+ref.slice(0,9)+'.json'),JSON.stringify({candidateOnly:true,mountAllowed:false,referenceAB:ref,groups,contacts,meaning:'Actual pinned AB queries. Miss/block counts retained; nonflat ramps require exact provider, dynamic doors and external donor not opened/mounted. No traversal guarantee.'},null,2)+'\n');
