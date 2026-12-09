/** Full dock -> real authored site -> dock using existing 20Hz integrator.
 * Near-body point segments must lie entirely in union of actual checked
 * GLB corridors. Existing relief envelope is a candidate, not global proof.
 * No live host, hull, permission or player state writes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createHash} from 'node:crypto';
import {createSystem,getFlightSite,SITES} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import type {BodyId,FlightSite,SystemModel,ENH} from '../../../tools/asset-pipeline/import-source/sky-space-core/system.ts';
import {PHYSICAL_PLANETS} from '../../../tools/asset-pipeline/import-source/sky-space-core/physical-expedition.ts';
import {newFlight,launch,stepFlight,planRoute,guidance,reached,capture,disembark,walk,board,DT} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type {Flight,SurfaceProvider} from '../../../tools/asset-pipeline/import-source/sky-space-core/flight.ts';
import type {Vec3} from '../../../tools/asset-pipeline/import-source/sky-space-core/vendor/inertialref/spatial/index.ts';
type V=[number,number,number];
type Box={min:V,max:V};
const B='assets-source/world-v4/review-d6-pre/',read=(p:string)=>JSON.parse(fs.readFileSync(p,'utf8')),sha=(p:string)=>createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const permit={device:'pc',scope:'offline-candidate',allow:true} as const;
const dot=(a:V,b:V)=>a.reduce((s,x,i)=>s+x*b[i],0);
function clip(a:V,b:V,box:Box):[number,number]|undefined{
 let l=0,r=1;
 for(let i=0;i<3;i++){const d=b[i]-a[i];if(Math.abs(d)<1e-12){if(a[i]<box.min[i]||a[i]>box.max[i])return;continue;}const u=(box.min[i]-a[i])/d,v=(box.max[i]-a[i])/d;l=Math.max(l,Math.min(u,v));r=Math.min(r,Math.max(u,v));if(l>r)return;}
 return [l,r];
}
function unionClear(a:V,b:V,boxes:Box[]){
 const intervals=boxes.map(x=>clip(a,b,x)).filter((x):x is [number,number]=>!!x).sort((a,b)=>a[0]-b[0]);let end=0;
 for(const [l,r] of intervals){if(l>end+1e-10)return false;end=Math.max(end,r);if(end>=1-1e-10)return true;}return false;
}
test('D19 full physical voyage to six real composed sites, same graph',()=>{
 const seam=read(B+'d18-authored-site-seams-receipt.json'),composed=read(B+'d18-c17-composed-route-receipt.json'),pads=read(B+'d18-pad-column-receipt.json'),R=read(B+'registry-candidate.json');
 const verified=new Set<string>();
 const data=SITES.filter(s=>s.kind==='candidate').map(s=>{
  const c=read(B+'d19-approach-'+s.id+'.json'),r=seam.rows.find((x:any)=>x.candidate===s.id),m=composed.rows.find((x:any)=>x.site===s.id),p=pads.rows.find((x:any)=>x.site===s.id);
  assert(c.noTriangleOverlap&&c.sourceDigest===m.sourceDigest&&c.meshHash===m.meshHash&&!c.mountAllowed);
  for(const [uri,h] of Object.entries(c.resourceHashes)){if(!verified.has(uri)){assert.equal(sha('public'+uri),h);verified.add(uri);}assert.equal(R.resourceIndex[uri].sha256,h);}
  assert.deepEqual(c.padENH,s.entry);assert.deepEqual(p.padENH,s.entry);assert.equal(dot(r.rigidAnchor,r.basis.up),m.bodyFixedAnchorRadius);
  const boxes:Box[]=[{min:[c.narrow.min[0],c.narrow.min[1],s.entry[2]-.002],max:c.narrow.max},c.wide];
  return {s,c,r,m,p,boxes,site:{id:s.id,planet:s.planet,entry:s.entry,return:s.return,lat:s.lat,lon:s.lon,bodyFixedAnchorRadius:m.bodyFixedAnchorRadius} as FlightSite};
 });
 const local=(d:typeof data[number],p:Vec3):V=>{const r=d.r,rel=[p.x-r.rigidAnchor[0],p.y-r.rigidAnchor[1],p.z-r.rigidAnchor[2]] as V;return [dot(rel,r.basis.east)+64,dot(rel,r.basis.north)+64,dot(rel,r.basis.up)];};
 let segmentChecks=0,rejections=0,lastReject:unknown=null;
 const segmentClear=(body:BodyId,a:Vec3,b:Vec3)=>{
  segmentChecks++;
  const ds=data.filter(d=>d.s.planet===body),ok=ds.some(d=>unionClear(local(d,a),local(d,b),d.boxes));
  if(!ok){rejections++;lastReject={body,sites:ds.map(d=>({id:d.s.id,a:local(d,a),b:local(d,b),boxes:d.boxes}))};}return ok;
 };
 const model:SystemModel={revision:'d19-six-site-voyage-offline-v1',starMu:2e12,starRadius:100000,dockOrbit:2800000,planets:PHYSICAL_PLANETS,sites:data.map(d=>d.site),physical:{planeY:1600000,cruiseSpeed:6000,approachSpeed:1800,segmentClear}};
 const g=createSystem(model),rows=[];
 const travel=(s:Flight,dest:string)=>{let count=0;for(const [i,w] of planRoute(g,s,dest).entries()){
  let n=0;while(!reached(g,s,w)&&n++<500000){s=stepFlight(g,s,guidance(g,s,w));if(s.phase==='failed')throw Error('failed '+JSON.stringify({dest,leg:i,tick:s.tick,site:s.site,lastReject}));assert(s.fuel>0,'fuel exhausted '+dest);}
  assert(n<500000,'waypoint timeout '+dest+' '+i);count+=n;
 }return {s,count};};
 for(let i=0;i<data.length;i++){
  const d=data[i],site=getFlightSite(g,d.s.id),h=site.entry[2];if(process.env.UW_D19_SITE&&site.id!==process.env.UW_D19_SITE)continue;
  const hostTick=0,before=segmentChecks;
  const surface:SurfaceProvider={sample:(id,e,n)=>id===site.id&&Math.abs(e-64)<=1&&Math.abs(n-64)<=1?{height:h,clear:true,revision:d.m.sourceDigest+':'+d.p.actualPad.supportSha256}:null,walk:(id,from,to)=>id===site.id&&[from,to].every(p=>Math.abs(p[0]-64)<=1&&Math.abs(p[1]-64)<=1&&Math.abs(p[2]-h)<.002)};
  let f=launch(g,newFlight('expedition',hostTick),permit);
  const out=travel(f,site.id);f=capture(g,out.s,site.id,permit,surface);
  assert.equal(f.phase,'landed');f=disembark(f,permit,surface,g);
  for(const [e,n] of [[64.25,64],[64.5,64],[64.5,64.25],[64.5,64.5],[64.25,64.5],[64,64.5],[64,64.25],[64,64]])f=walk(f,[e,n,h],surface);
  f=launch(g,board(f,permit,g),permit);
  const back=travel(f,'dock');f=capture(g,back.s,'dock',permit);
  assert.equal(f.phase,'docked');assert(f.fuel>0);assert.equal(rejections,0);
  const row={site:site.id,hostTick,outTicks:out.count,returnTicks:back.count,totalTicks:out.count+back.count,simSeconds:(out.count+back.count)*DT,remainingFuel:f.fuel,segmentChecks:segmentChecks-before,walkSteps:8,sourceDigest:d.m.sourceDigest,meshHash:d.m.meshHash};
  rows.push(row);console.log('D19_VOYAGE_ROW '+JSON.stringify(row));
 }
 assert(rows.length>0);assert.equal(rejections,0);
 // Negative union tests prevent a segment crossing outside between boxes.
 assert(!unionClear([64,64,30],[200,64,30],data[0].boxes));
 assert(!unionClear([64,64,50],[64,64,0],data[0].boxes));
 console.log('D19_VOYAGE '+JSON.stringify({rows,segmentChecks,rejections,uniqueGeometryResources:verified.size,sharedGraph:true,pointOnly:true,candidateOnly:true,mountAllowed:false,scope:'independent dock roundtrip trials on one graph, each starts tick 0; local geometry verified near-body corridors; global relief envelope is assumed candidate and hull/actual host unverified'}));
});
