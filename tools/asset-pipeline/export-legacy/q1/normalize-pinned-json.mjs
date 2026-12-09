/** Repair only checkout-induced CRLF in tracked Q1 JSON. Never regenerate or
 * overwrite genuine edits. Git blob is the source of truth; new checkouts use
 * .gitattributes LF. Run without --repair for a read-only audit. */
import {execFileSync} from 'node:child_process';
import {readFileSync,writeFileSync} from 'node:fs';
const roots=['assets-source/world-v4/legacy/q1','public/models/world-v4/legacy/q1'];
const paths=execFileSync('git',['ls-files','-z','--',...roots],{maxBuffer:16*1024*1024}).toString('utf8').split('\0').filter(p=>p.endsWith('.json'));
const fix=process.argv.includes('--repair');
let checked=0,drift=0,realChanges=0;
for(const p of paths){
 const raw=readFileSync(p);
 const canonical=execFileSync('git',['show','HEAD:'+p],{maxBuffer:32*1024*1024});
 checked++;
 if(raw.equals(canonical))continue;
 const normalized=Buffer.from(raw.toString('utf8').replace(/\r\n/g,'\n'),'utf8');
 if(!normalized.equals(canonical)){realChanges++;console.error('real change, untouched:',p);continue;}
 drift++;
 if(fix)writeFileSync(p,canonical);
}
console.log(JSON.stringify({checked,checkoutDrift:drift,realChanges,repaired:fix?drift:0}));
if(realChanges||(!fix&&drift))process.exitCode=1;
