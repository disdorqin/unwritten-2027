/** Run from repo root under DevSpace managed_temp. Keep full failure output
 * even when the transport drops or a child exits nonzero. No production I/O. */
import {spawn,execFileSync} from 'node:child_process';
import {mkdir,writeFile} from 'node:fs/promises';
import {createWriteStream} from 'node:fs';
import {once} from 'node:events';
import {join} from 'node:path';
const scratch=process.env.DEVSPACE_MANAGED_TEMP;
if(!scratch)throw Error('managed temp required');
const files=process.argv.slice(2);
if(!files.length||files.some(f=>!/^tests\/server\/[a-zA-Z0-9_.-]+\.test\.(?:ts|mjs)$/.test(f)))throw Error('explicit server test files required');
const sha=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
if(execFileSync('git',['status','--porcelain','--untracked-files=no'],{encoding:'utf8'}).trim())throw Error('clean tracked candidate required');
const dir=join(scratch,'evidence');
await mkdir(dir,{recursive:true});
const log=createWriteStream(join(dir,'server-regression.log'),{flags:'wx'});
const started=Date.now(),args=['--import','tsx','--test','--test-concurrency=2','--test-reporter=spec',...files];
const child=spawn(process.execPath,args,{stdio:['ignore','pipe','pipe']});
let tail='';
for(const stream of [child.stdout,child.stderr]){
 stream.on('data',b=>{log.write(b);tail=(tail+b.toString()).slice(-24000);});
}
let code=null,signal=null,launchError=null;
try{[code,signal]=await once(child,'close');}catch(e){launchError=String(e);}
log.end();await once(log,'finish');
const receipt={sha,node:process.version,files,code,signal,launchError,elapsedMs:Date.now()-started};
await writeFile(join(dir,'server-regression.json'),JSON.stringify(receipt,null,2));
console.log(tail);console.log(JSON.stringify(receipt));
process.exitCode=code===0&&!signal&&!launchError?0:1;
