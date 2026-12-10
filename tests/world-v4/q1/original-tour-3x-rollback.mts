import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {mkdtempSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
if(!process.env.F1_3X_ROOT)throw Error('supply exact 3.x release checkout F1_3X_ROOT; never target a live save directory');
const {createAnonymousGuestLedger:three}=await import(pathToFileURL(process.env.F1_3X_ROOT+'/src/presence/anonymous-guest-ledger.ts').href);
const {createAnonymousGuestLedger:four}=await import(pathToFileURL((process.env.F1_LEDGER_ROOT||process.cwd())+'/src/presence/anonymous-guest-ledger.ts').href);
const dir=mkdtempSync(join(tmpdir(),'f1-rollback-synthetic-'));
const options={secureCookie:false};let db=three(dir,options),cookie='',owner={};
db.respond({method:'POST',url:'/presence/guest',headers:{'x-unwritten-guest':'1'}},{setHeader(k:string,v:string){if(k==='Set-Cookie')cookie=v.split(';')[0]},writeHead(){return this},end(){}});
const req={headers:{cookie}},old=db.bind(req,owner),cp={domain:'town',revision:old.checkpoint.revision,foot:{east:473.5,north:224,height:19.18,yaw:.2}};
assert(db.commit(old.principal,owner,old.checkpoint,cp));db.close();
db=four(dir,options);owner={};let b=db.bind(req,owner);assert.equal(b.principal,old.principal);assert.deepEqual(b.checkpoint,cp);
const ticket={id:'c'.repeat(32),stop:'coaster-station',revision:cp.revision,boardedAt:1796800000000},aboard={...cp,tourRail:ticket};
assert(db.commitTourRail(b.principal,owner,cp,aboard,()=>true));db.close();
// Roll back while occupied: 3.x does not treat the train ticket as a cable lease.
// Its restored checkpoint is the unchanged certified boarding platform, not a moving seat.
db=three(dir,options);owner={};b=db.bind(req,owner);assert.equal(b.principal,old.principal);assert.deepEqual(b.checkpoint.foot,cp.foot);assert(!b.checkpoint.ride);
const next={domain:cp.domain,revision:cp.revision,foot:{...cp.foot,north:cp.foot.north+.15}};
assert(db.commit(b.principal,owner,b.checkpoint,next));db.close();
db=four(dir,options);b=db.bind(req,{});assert.equal(b.principal,old.principal);assert.deepEqual(b.checkpoint,next);assert(!b.checkpoint.tourRail);db.close();
console.log('actual 3.x→4.0 train→3.x while aboard→old walk commit→4.0: same principal, original station, new foot, no invented cable/stranded ride');
