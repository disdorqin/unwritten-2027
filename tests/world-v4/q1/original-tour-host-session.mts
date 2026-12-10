import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {readFileSync,mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import {originalTourHostSession} from '../../../src/presence/policy/original-tour-host-session.ts';
const root=process.env.F1_ORIGINAL_ROOT||process.cwd(),ledgerRoot=process.env.F1_LEDGER_ROOT||process.cwd();
const {createAnonymousGuestLedger}=await import(pathToFileURL(ledgerRoot+'/src/presence/anonymous-guest-ledger.ts').href);
const {createTourRailRide}=await import(pathToFileURL(root+'/src/client/engine/world/tour-rail-ride.ts').href);
const {tourRailClock}=await import(pathToFileURL(root+'/src/shared/world-v4/tour-rail-clock.ts').href);
const j=JSON.parse(readFileSync(root+'/assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json','utf8'));
const stops=j.stops.map((s:any)=>({...s,distance:tourRailClock.distances[s.id]}));let ms=Date.UTC(2026,0,1);
const clock=()=>createTourRailRide(j.route.samples,stops,tourRailClock.length,()=>ms);
let c=clock(),l=createAnonymousGuestLedger(mkdtempSync(join(tmpdir(),'tour-guest-chain-')),{secureCookie:false}),cookie='';
l.respond({method:'POST',url:'/presence/guest',headers:{'x-unwritten-guest':'1'}},{setHeader(k:string,v:string){if(k==='Set-Cookie')cookie=v.split(';')[0]},writeHead(){return this},end(){}});
const request={headers:{cookie}};let owner={},binding=l.bind(request,owner),cp=binding.checkpoint;
const first=stops[0],second=stops[1];
let state={domainId:'town',revision:cp.revision,connected:true,grounded:true,fresh:true,busy:false,foot:{east:first.east,north:first.north,height:first.ground,yaw:0}};
const certify=(e:number,n:number,h:number)=>stops.some((s:any)=>Math.hypot(s.east-e,s.north-n)<=2.26&&Math.abs(s.ground-h)<.001);
function session(){return originalTourHostSession(c,{checkpoint:()=>cp,accepted:()=>state,wallMs:()=>ms,newId:()=>'d'.repeat(32),certify,
 commitWalk:(from,to)=>{if(!l.commit(binding.principal,owner,from,to))return false;cp=to;return true},
 commitTicket:(from,to,guard)=>{if(!l.commitTourRail(binding.principal,owner,from,to,guard))return false;cp=to;return true}})}
let a=session();state.grounded=false;assert(!a.board());state.grounded=true;assert(a.board());assert(cp.tourRail);assert(a.owns());
ms+=15000;c.update(15);assert(!c.currentStop);assert(!a.exit());const seat=a.seat();assert(seat);
l.release(binding.principal,owner);owner={};binding=l.bind(request,owner);cp=binding.checkpoint;c=clock();a=session();
assert(!a.board());assert(!a.seat());assert(a.resume());assert.deepEqual(a.seat(),seat);assert(!a.exit());
for(let i=0;i<200&&c.currentStop?.id!==second.id;i++){ms+=500;c.update(.5);}
assert.equal(c.currentStop.id,second.id);assert(a.exit());assert(!a.owns()&&!a.seat());assert(!cp.tourRail);
assert(Math.hypot(cp.foot.east-second.east,cp.foot.north-second.north)<=2.26);l.close();
console.log('original first leg at natural timetable coordinates: authenticated ledger boarding, rider disconnected in motion, same seat after owner rebind, off-platform refusal, atomic second-stop exit');
