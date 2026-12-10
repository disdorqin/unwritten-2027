import {openSync,writeFileSync,fsyncSync,closeSync} from 'node:fs';import {isAbsolute,join} from 'node:path';import {randomUUID,createHash} from 'node:crypto';import assert from 'node:assert/strict';
export function browserReceipts(dir,sha,arm,mirror=line=>process.stdout.write(line)){
 assert(isAbsolute(dir)&&/^[a-f0-9]{40}$/.test(sha)&&['normal','recovery'].includes(arm),'explicit durable browser evidence directory, SHA and arm required');
 const run=randomUUID(),base=sha.slice(0,12)+'-'+arm+'-'+run,path=join(dir,base+'.jsonl');
 function save(file,bytes,mode){const fd=openSync(file,mode,0o600);try{writeFileSync(fd,bytes);fsyncSync(fd);}finally{closeSync(fd);}}
 function note(stage,fields={}){const line=JSON.stringify({...fields,sha,arm,run,utc:new Date().toISOString(),stage})+'\n';save(path,line,stage==='begin'?'wx':'a');mirror('F6_BROWSER_STAGE '+line);}
 function photo(stage,png){assert(['grounded','reconnected'].includes(stage));const name=base+'-'+stage+'.png';save(join(dir,name),png,'wx');note(stage+'-image',{file:name,sha256:createHash('sha256').update(png).digest('hex'),bytes:png.length});}
 note('begin');return {note,photo,path};
}