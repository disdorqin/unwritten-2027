import assert from 'node:assert/strict';
import fs from 'node:fs';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld} from '../../../src/presence/world-domain-registry.ts';
import {readRecord,RECORD_BYTES} from '../../../src/presence/protocol.ts';
import {writePresencePose} from '../../../tools/voxel-tavern/town-blockout/town-presence-motion.ts';
const base='assets-source/world-v4/',B=base+'review-d6-pre/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8'));
const a=read(B+'activities-candidate.json'),R=read(B+'registry-candidate.json'),old=read(B+'r6-old-return-receipt.json'),strip=read(B+'r6-candidate-return-strip.json');
const oldRegistry=validatePresenceWorldDomains(defaultPresenceWorldDomains);
let maxError=0;const p=(x:number[])=>({east:x[0],north:x[1],height:x[2]});
function round(f:any,w:any){
 const l=worldFootToPresenceLocal(f,w);assert(l,f.id+JSON.stringify(w));
 const v=new DataView(new ArrayBuffer(RECORD_BYTES));writePresencePose({...l,yaw:.5},19,v);
 const r=readRecord(new Uint8Array(v.buffer));assert(r&&r.seq===19);
 const out=presenceLocalFootToWorld(f,{east:r.east/100,north:r.north/100,height:r.height/100});assert(out);
 for(const k of ['east','north','height'] as const){const e=Math.abs(w[k]-out[k]);assert(e<=.0051);maxError=Math.max(maxError,e);}
}
const rows=[];
for(const d of a.candidateLandings){
 const idx=read(base+d.package+'/index.json'),o=old.results.find((x:any)=>x.domain===d.oldReferenceDomain),s=strip.rows.find((x:any)=>x.candidateDomain===d.candidateDomain),legacy=oldRegistry.get(d.oldReferenceDomain)!;
 const chunks=R.registryPayload.chunks.filter((c:any)=>c.domainId===d.candidateDomain),bottom=Math.floor(Math.min(...chunks.map((c:any)=>c.bounds.min[2])))-1,top=Math.ceil(Math.max(...chunks.map((c:any)=>c.bounds.max[2])))+1;
 assert(!oldRegistry.has(d.candidateDomain)&&!oldRegistry.has(d.candidateDomain+'/frame-local-v1'));
 const f=[...validatePresenceWorldDomains([{id:d.candidateDomain+'/frame-local-v1',width:512,depth:512,height:top-bottom,origin:{east:0,north:0,height:bottom}}]).values()][0];
 let samples=0;
 for(const route of [...idx.routes,{pointsENH:[d.candidateLandingENH,s.candidateAtOldReturnLocalENH]}])for(let j=0;j<route.pointsENH.length-1;j++){
  const x=route.pointsENH[j],y=route.pointsENH[j+1],n=Math.max(1,Math.ceil(Math.hypot(...x.map((v:number,k:number)=>y[k]-v))/.25));
  for(let i=0;i<=n;i++){round(f,p(x.map((v:number,k:number)=>v+(y[k]-v)*i/n)));samples++;}
 }
 for(const point of [d.candidateLandingENH,d.candidateReturnENH,s.candidateAtOldReturnLocalENH,...idx.pois.map((x:any)=>x.positionENH)]){round(f,p(point));samples++;}
 for(const point of [o.oldEntryLocalENH,o.oldReturnLocalENH]){
  const oldWorld=presenceLocalFootToWorld(legacy,p(point));assert(oldWorld);round(legacy,oldWorld);
 }
 assert.deepEqual([legacy.origin!.east,legacy.origin!.north],d.oldOriginEN);assert.deepEqual(o.oldReturnLocalENH.slice(0,2),[80,64]);
 assert(Math.abs(o.oldReturnLocalENH[2]-s.candidateAtOldReturnLocalENH[2])>15);
 // Same bytes do not select a domain; a matching authorized frame generation
 // must accompany wire interpretation. No claim legacy decoder can enforce it.
 assert.equal(worldFootToPresenceLocal(f,{east:513,north:64,height:0}),undefined);
 rows.push({candidateDomain:d.candidateDomain,frame:f,routeAndPoiCoordinateSamples:samples,oldDomain:d.oldReferenceDomain,oldOrigin:legacy.origin,oldEntry:o.oldEntryLocalENH,oldReturn:o.oldReturnLocalENH,newLanding:d.candidateLandingENH,newReturnCandidate:d.candidateReturnENH,newSurveyStripEnd:s.candidateAtOldReturnLocalENH,heightDifferenceM:s.heightDifferenceM,portalAuthority:null,frameGenerationAuthority:null});
}
assert.equal(rows.length,6);assert.equal(RECORD_BYTES,12);
console.log('D12_FRAME '+JSON.stringify({rows,oldAnchorRoundtrips:12,maxErrorM:maxError,recordBytes:RECORD_BYTES,notNewRegisteredDomains:true,mountAllowed:false}));
