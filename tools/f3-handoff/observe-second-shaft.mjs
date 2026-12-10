// Attach before the human/ordinary input runner starts walking. Read-only, no browser launch, no injected inputs or tickets.
import {chromium} from 'playwright';import assert from 'node:assert/strict';
const port=process.env.F3_CDP,url=process.env.F3_ENTRY;
if(!port||!url)throw Error('Set F3_CDP and F3_ENTRY to the existing isolated browser and normal candidate entry URL.');
const endpoint=new URL(port),entry=new URL(url);for(const u of [endpoint,entry])assert.ok(['127.0.0.1','localhost','[::1]'].includes(u.hostname),'local candidate only');assert.ok(!entry.search&&!entry.hash,'normal entry only');
const br=await chromium.connectOverCDP(port);const p=br.contexts().flatMap(c=>c.pages()).find(p=>p.url()===url);assert.ok(p,'open the normal candidate and do not refresh');
let id,previous,step=0,rev=-1,ride,mid=false,receipt=false,last=-1,started,downId,trace='';const now=()=>performance.now(),limit=now()+30*60_000;
try{while(now()<limit&&step<4){const v=await p.evaluate(()=>{const s=window.__uw4Slice;if(!s?.presence?.id)return;const n=s.presence,f=s.sim.pose,slot=s.loader.getSlot('original-second-shaft-arrival-r1');return {id:n.id,domain:n.currentDomain,rev:n.domainRevisionValue,foot:[f.east,f.north,f.height],ground:f.grounded,trip:n.undergroundProtectedTrip,arrival:n.protectedArrival,mounted:slot?.state==='mounted'&&slot.mounted?.roots.some(r=>r.name==='original-second-shaft-arrival-r1.station'&&r.enabled)}});
if(!v){await p.waitForTimeout(100);continue}if(!id){assert.equal(v.domain,'town','must start ordinary town');id=v.id}assert.equal(v.id,id,'visitor changed');const mine='underground/mine',low=mine+'-2',from=step<2?mine:low,to=step<2?low:mine;
const sig=[step,v.domain,v.rev,v.trip?.tripId,!!v.arrival,v.mounted].join('|');if(trace!==sig){console.log(JSON.stringify({step,domain:v.domain,rev:v.rev,foot:v.foot,mounted:v.mounted,trip:v.trip?.tripId}));trace=sig}
const t=v.trip,a=v.arrival;const at=(f,h)=>Math.hypot(f[0]-7.485619423135674,f[1]-149.0702106298357)<=.5&&Math.abs(f[2]-h)<=.2;
if(step%2===0&&t?.kind==='lift'&&t.targetDomain===to){assert.equal(v.domain,from);assert.equal(t.sourceDomain,from);assert.equal(t.sourceRevision,v.rev);assert.equal(t.travelMs,25000);assert.ok(t.elapsedMs>=0&&t.elapsedMs<2000,'boarding not observed');assert.ok(previous?.domain===from&&at(previous.foot,step===0?-91:-140),'boarding foot missing');if(step===2)assert.notEqual(t.tripId,downId);else downId=t.tripId;
ride=t.tripId;rev=v.rev;started=now();mid=false;receipt=false;last=-1;step++}
if(step%2===1){if(t?.tripId===ride){assert.ok(t.elapsedMs>=last&&t.elapsedMs<=25000);last=t.elapsedMs;if(last>=5000&&last<=20000)mid=true}
if(a?.receipt?.kind==='lift'&&a.receipt.tripId===ride&&a.targetDomain===to&&a.sourceRevision===rev){assert.ok(at([a.foot.east,a.foot.north,a.foot.height],to===low?-140:-91));receipt=true}
if(v.domain===to&&v.ground){assert.equal(v.rev,rev+1);assert.ok(mid&&receipt&&now()-started>=22750,'missing 25s trip/arrival evidence');assert.ok(at(v.foot,to===low?-140:-91));if(to===low)assert.ok(v.mounted,'no rendered lower station');step++}}
previous=v;await p.waitForTimeout(75)}assert.equal(step,4,'incomplete, last stage '+step);console.log('PASS observed same-guest two-way second lift');}finally{await br.close()}
