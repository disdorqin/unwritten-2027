import {openSync,writeFileSync,fsyncSync,closeSync} from 'node:fs';import {randomUUID,createHash} from 'node:crypto';import {isAbsolute,dirname} from 'node:path';import {pathToFileURL} from 'node:url';import assert from 'node:assert/strict';import {gitManifest,verify} from './beta-first-screen.mjs';
const full=/^[a-f0-9]{40}$/,sig=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
export async function audit({file,sha,origin,load,request=fetch,mirror=()=>{}}){
 assert(isAbsolute(file)&&full.test(sha),'absolute new receipt path and immutable SHA required');
 const fd=openSync(file,'wx',0o600),run=randomUUID(),started=performance.now();
 function note(e){const line=JSON.stringify({v:1,run,sha,utc:new Date().toISOString(),...e})+'\n';writeFileSync(fd,line);fsyncSync(fd);mirror(line);}
 try{const dir=openSync(dirname(file),'r');try{fsyncSync(dir);}catch(e){/* Windows cannot fsync directory handles; each receipt line still fsyncs the file. Linux production must retain directory durability. */if(process.platform!=='win32'||e.code!=='EPERM'||e.syscall!=='fsync')throw e;}finally{closeSync(dir);}
  note({event:'begin',origin:new URL(origin).origin});const rows=load();assert(rows.length>0&&new Set(rows.map(x=>x.url)).size===rows.length);
  note({event:'manifest',files:rows.length,signature:sig(rows),manifestMs:Math.round(performance.now()-started)});
  const result=await verify(origin,rows,request,note);note({event:'complete',...result});return result;
 }catch(e){note({event:'stopped',kind:e.code??e.name});throw e;}finally{closeSync(fd);}
}
// An interrupted last line is not evidence. Only an intact, single-run sequence for every canonical resource can pass.
export function assess(text,sha,rows){
 const lines=text.split('\n');const tail=lines.pop();const ev=lines.map(x=>JSON.parse(x));const last=ev.at(-1),first=ev[0];
 const same=full.test(sha)&&first?.event==='begin'&&ev.every(e=>e.sha===sha&&e.run===first.run&&e.v===1);
 const good=ev.filter(e=>e.event==='verified');const ok=tail===''&&same&&ev[1]?.signature===sig(rows)&&good.length===rows.length&&good.every((e,i)=>e.url===rows[i].url&&e.status===200&&e.actualSha===rows[i].sha256&&e.bytes===rows[i].bytes)&&last?.event==='complete'&&!ev.some(e=>['failed','stopped'].includes(e.event));
 return {certified:!!ok,lastEvent:last?.event??null,lastUrl:ev.filter(e=>e.url).at(-1)?.url??null,verifiedInRun:same?good.length:0,required:rows.length};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){const [repo,sha,origin,file]=process.argv.slice(2);if(origin==='--assess'){const {readFileSync}=await import('node:fs');console.log(JSON.stringify(assess(readFileSync(file,'utf8'),sha,gitManifest(repo,sha))));}else await audit({file,sha,origin,load:()=>gitManifest(repo,sha),mirror:l=>process.stdout.write(l)});}
