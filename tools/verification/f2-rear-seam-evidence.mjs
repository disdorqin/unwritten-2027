/** Verify a real ordinary-player seam trace offline; does not start a browser, seed a save or grant entry. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const t=JSON.parse(readFileSync(process.argv[2],'utf8'));
assert.deepEqual(t.errors,[]);
const checks=[[300,662.5,'mountain'],[300,678,'summit'],[344,752,'summit'],[300,675,'summit'],[300,662.5,'mountain']];
let next=0; const selected=[];
for(const c of t.checkpoints){if(next===checks.length)break;const [e,n,d]=checks[next];
 if(c.e!==e||c.n!==n||c.d!==d)continue;
 assert(c.ground&&c.supported&&!c.cover&&['connected','polling'].includes(c.transport));
 assert(Math.hypot(c.p.east-e,c.p.north-n)<(e===344?.9:n===678?.4:.45));assert(c.p.grounded&&Number.isFinite(c.p.height));
 selected.push(c);next++;
}
if(next<checks.length){const p=t.steps?.at(-1)?.cur;throw Error('Missing ordinary checkpoint '+JSON.stringify(checks[next])+'; last actual foot '+JSON.stringify(p&&{east:p.p.east,north:p.p.north,height:p.p.height,domain:p.d,revision:p.rev,blocked:p.blocked}));}
const [front,back,high,backReturn,frontReturn]=selected;
assert.deepEqual([back.rev,high.rev,backReturn.rev,frontReturn.rev],[front.rev+1,front.rev+1,front.rev+1,front.rev+2]);
assert(high.p.height>=370&&high.p.height-back.p.height>20);
const receipts=t.receipts.filter(x=>x.kind==='accepted'&&x.revision>=front.rev&&x.revision<=frontReturn.rev);
assert.deepEqual(receipts.map(x=>[x.revision,x.domain]),[[front.rev,'mountain'],[back.rev,'summit'],[frontReturn.rev,'mountain']]);
for(const {landing} of receipts)assert(Math.hypot(landing.east-300,landing.north-668)<.65&&Math.abs(landing.height-347)<.2);
console.log(JSON.stringify({passed:true,crossings:receipts.length,high:high.p.height,scope:'captured foot and inbound receipts only; not four sectors or fence identity'}));
