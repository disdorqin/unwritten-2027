import {readFile,mkdir,writeFile,rm,mkdtemp} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import type {createAnonymousGuestLedger} from '../../src/presence/anonymous-guest-ledger';
/**
 * TEST ONLY: create a copy of the exact current GC ledger with the narrowly
 * proposed cache integration. Never rewrites or installs GC's production file.
 * Checked replacements fail on source drift; runtime source is removed after
 * test. No durability operations, authorization checks, or CAS are replaced.
 */
export async function loadGDLedgerCacheCandidate(extra?:(source:string)=>string){
 const file=fileURLToPath(new URL('../../src/presence/anonymous-guest-ledger.ts',import.meta.url));
 const original=(await readFile(file,'utf8')).replace(/\r\n/g,'\n');
 // Once the reviewed transport patch is installed, exercise the actual
 // ledger instead of overlaying the same patch a second time.
 if(original.includes('committed.publish(hash,row);')&&original.includes('return committed.read(hash,()=>readDisk(hash));')){
  if(extra&&!original.includes('function commitWing('))throw Error('Installed ledger is missing the reviewed wing integration');
  const m=await import('../../src/presence/anonymous-guest-ledger') as {createAnonymousGuestLedger:typeof createAnonymousGuestLedger};
  return {createAnonymousGuestLedger:m.createAnonymousGuestLedger,original,candidate:original,dispose:async()=>{}};
 }
 let s=original;
 function edit(old:string,next:string){
  if(s.split(old).length!==2)throw Error('GC ledger changed; re-review proposed cache hunk: '+old);
  s=s.replace(old,next);
 }
 edit("import {validGoalBFlightRuntimeSnapshot} from '../shared/goal-b-flight-wire.js';",
 "import {validGoalBFlightRuntimeSnapshot} from '../shared/goal-b-flight-wire.js';\nimport {createCommittedGuestRowCache} from './committed-guest-row-cache.js';");
 edit(' const principalIndex=new Map<string,string>();',' const principalIndex=new Map<string,string>();\n const committed=createCommittedGuestRowCache<GuestRow>();');
 edit(' function read(hash:string):GuestRow|undefined{\n  if(closed||!existsSync(path(hash)))return;',
 ' function read(hash:string):GuestRow|undefined{\n  if(closed)return;\n  return committed.read(hash,()=>readDisk(hash));\n }\n function readDisk(hash:string):GuestRow|undefined{\n  if(closed||!existsSync(path(hash)))return;');
 edit("  try{try{writeFileSync(fd,JSON.stringify(row));fsyncSync(fd);}finally{closeSync(fd);}renameSync(temp,path(hash));}catch(e){try{unlinkSync(temp);}catch{}throw e;}","  try{try{writeFileSync(fd,JSON.stringify(row));fsyncSync(fd);}finally{closeSync(fd);}renameSync(temp,path(hash));}catch(e){try{unlinkSync(temp);}catch{}throw e;}\n  committed.publish(hash,row);");
 edit('close(){if(closed)return;closed=true;active.clear();closeSync(lock);unlinkSync(lockPath);}',
 'close(){if(closed)return;closed=true;active.clear();committed.clear();closeSync(lock);unlinkSync(lockPath);}');
 if(extra)s=extra(s);
 // Explicit source-equivalent candidate. Rewrite only relative module specifiers
 // for the temporary isolated module's directory; tsx resolves local .ts files.
 const root=fileURLToPath(new URL('../../.evidence/',import.meta.url));await mkdir(root,{recursive:true});
 const dir=await mkdtemp(resolve(root,'gd-ledger-cache-'));
 const modulePath=resolve(dir,'candidate.ts');
 const code=s.replace(/from '((?:\.\.?\/)[^']+)'/g,(_match,spec:string)=>{
  const path=resolve(dirname(file),spec.replace(/\.js$/,'.ts'));return 'from '+JSON.stringify(pathToFileURL(path).href);
 });
 await writeFile(modulePath,code,'utf8');
 try{
  const m=await import(pathToFileURL(modulePath).href) as {createAnonymousGuestLedger:typeof createAnonymousGuestLedger};
  return {createAnonymousGuestLedger:m.createAnonymousGuestLedger,original,candidate:s,dispose:()=>rm(dir,{recursive:true,force:true})};
 }catch(e){await rm(dir,{recursive:true,force:true});throw e;}
}
