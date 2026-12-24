/** Explicit post-ring QA runner. On real date `reveal` uses the original same
 * isolated guest. Only the separate `rehearsal` mode uses the already-reviewed
 * local IPC clock, after byte-for-byte copying the *complete* legitimate
 * eleven-stone/goat-revealed guest ledger. No gameplay state is authored. */
import {spawn,execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';
import {basename,dirname,join,resolve,sep} from 'node:path';
import {mkdir,mkdtemp,realpath,readdir,readFile,copyFile,writeFile,stat} from 'node:fs/promises';
import assert from 'node:assert/strict';
const mode=process.argv[2],sourceArg=process.argv[3];assert(['reveal','rehearsal'].includes(mode)&&sourceArg,'usage: node tests/browser/d-natural-post-ring-isolated-run.mjs reveal|rehearsal <existing same natural isolated guest dir>');
const rehearsal=mode==='rehearsal',root=await realpath(tmpdir()),source=await realpath(sourceArg),sourceLedger=await realpath(join(source,'isolated-ledger'));
assert(dirname(source)===root&&basename(source).startsWith('uw4-natural-navigation-stage-'),'only explicitly handed off isolated natural QA directory');assert(dirname(sourceLedger)===source&&basename(sourceLedger)==='isolated-ledger');
const git=(...a)=>execFileSync('git',a,{encoding:'utf8'}).trim();const sha=git('rev-parse','HEAD');assert.equal(git('status','--porcelain'),'exact clean source required');
const built=await realpath(process.env.UW4_POST_RING_WEB_DIR??resolve('dist/client'));assert((await stat(join(built,'index.html'))).isFile(),'existing identified client build required');
const readJson=async f=>JSON.parse(await readFile(f,'utf8'));
const storageName='ordinary-guest-storage.json',sourceStorage=await realpath(join(source,storageName));assert(dirname(sourceStorage)===source);
const cookie=(await readJson(sourceStorage)).cookies?.find(c=>c.name==='unwritten_v4_preview_guest_v1');assert(typeof cookie?.value==='string'&&cookie.value,'existing same guest browser state required');
const digest=bytes=>createHash('sha256').update(bytes).digest('hex'),guestFile=digest(cookie.value)+'.json',guest=await readJson(join(sourceLedger,guestFile));
assert(/^[a-f0-9]{32}$/.test(guest.principal)&&guest.revoked===false&&guest.checkpoint?.domain==='town'&&guest.checkpoint?.foot&&!guest.checkpoint.tourRail,'same empty-handed actual town checkpoint required');if(rehearsal)assert(guest.expiresAt>Date.parse('2027-01-01T00:40:00+08:00'),'same legitimate guest must remain valid in isolated ceremony time, no auth alteration');
const ledgerFiles=await readdir(sourceLedger,{withFileTypes:true});assert(!ledgerFiles.some(x=>x.name==='.guest-writer.lock'),'source previous writer must be safely released; never open two writers');assert.equal(ledgerFiles.filter(x=>/^[a-f0-9]{64}\.json$/.test(x.name)).length,1,'single same guest only');
const natural=await readJson(join(sourceLedger,'zodiac-star-stones-v1.json')),all=['mouse','ox','tiger','rabbit','dragon','snake','horse','monkey','rooster','dog','pig'].sort();
assert.deepEqual(natural.stones.filter(x=>x.phase==='in-ring').map(x=>x.id).sort(),all,'eleven true original ring deposits required');assert(!natural.stones.some(x=>x.phase==='carried'),'empty hand required');if(rehearsal){assert.equal(natural.goatRevealed,true,'actual natural Xiaowei reveal required before rehearsal clock');assert(natural.stones.find(x=>x.id==='goat')?.phase==='sealed','sheep not yet installed');}
const bag=(await readJson(join(sourceLedger,'underground-inventory-v1.json'))).players[guest.principal];assert(bag?.navigationReceipt&&bag.cores?.stardust===4&&Number(bag.storedIce??0)+Number(bag.fragments?.['ice-crystal-shard']??0)===2&&!bag.boosterReceipt,'actual original same guest materials and navigation only');
const scratch=rehearsal?await mkdtemp(join(root,'uw4-post-ring-rehearsal-')):source;
let ledger=sourceLedger,storage=sourceStorage;
async function treeDigest(path){const h=createHash('sha256');for(const e of (await readdir(path,{withFileTypes:true})).sort((a,b)=>a.name.localeCompare(b.name))){assert(!e.isSymbolicLink());h.update(e.name);if(e.isDirectory())h.update(await treeDigest(join(path,e.name)));else{assert(e.isFile());h.update(await readFile(join(path,e.name)));}}return h.digest('hex');}
const sourceLedgerDigest=rehearsal?await treeDigest(sourceLedger):undefined,sourceStorageDigest=rehearsal?digest(await readFile(sourceStorage)):undefined;
if(rehearsal){
 // Clone only after all authentic preconditions are witnessed and only to a
 // newly allocated isolated temp directory. No writes to the source ledger.
 ledger=join(scratch,'isolated-ledger');storage=join(scratch,storageName);await mkdir(ledger);
 async function exactTree(from,to){for(const e of await readdir(from,{withFileTypes:true})){assert(!e.isSymbolicLink(),'isolated ledger must contain no symlinks');const a=join(from,e.name),b=join(to,e.name);if(e.isDirectory()){await mkdir(b);await exactTree(a,b);}else{assert(e.isFile(),'unexpected ledger file type');await copyFile(a,b);assert.equal(digest(await readFile(a)),digest(await readFile(b)),'exact full ledger copy');}}}
 await exactTree(sourceLedger,ledger);await copyFile(sourceStorage,storage);assert.equal(digest(await readFile(sourceStorage)),digest(await readFile(storage)));
 for(const n of ['beacon.json','weather.json']){try{await copyFile(join(source,n),join(scratch,n));}catch(e){if(e.code!=='ENOENT')throw e;}}
 assert.equal(await treeDigest(ledger),sourceLedgerDigest,'all original source ledger bytes cloned');assert.deepEqual(await readJson(join(ledger,'zodiac-star-stones-v1.json')),natural);assert.equal((await readJson(join(ledger,guestFile))).principal,guest.principal);
 await writeFile(join(scratch,'rehearsal-scope.json'),JSON.stringify({scope:'ISOLATED QA future calendar only; source complete same legitimate guest, actual eleven ring and already revealed; no state grant or production change',source,sourceSha:sha,ringCount:11,goatRevealed:true,materials:{stardust:4,ice:2,navigation:true},copied:true},null,2));
}
const evidence=await mkdtemp(join(scratch,`post-ring-${mode}-${sha.slice(0,8)}-`));
console.log(JSON.stringify({scope:rehearsal?'isolated simulated calendar, actual source gameplay on complete copy':'actual natural real date',source,guestDir:scratch,evidence,sha,clientBuilt:built}));
const env={...process.env,PRESENCE_HOST:'127.0.0.1',PRESENCE_PORT:'0',PRESENCE_SECURE_GUEST_COOKIE:'on',PRESENCE_PERSISTENT_GUESTS:'on',PRESENCE_UNIFIED_DOMAINS:'on',PRESENCE_WAKE_FRONT_ON_START:'on',PRESENCE_CANDIDATE_MOTION:'on',TEST_FIREWORKS:'off',UW4_MOUNTED_RELEASE:'on',UW4_PREVIEW_GUEST_COOKIE:'on',UW4_ORIGINAL_TOUR:'on',UW4_NATIVE_ICE_PUZZLE_CANDIDATE:'on',UW4_NATIVE_C_APERTURE_CANDIDATE:'off',UW4_NATIVE_C_APERTURE_DRAIN:'off',UW4_NATIVE_D07_CANDIDATE:'off',UW4_NATIVE_D07_SERVICE_CANDIDATE:'off',UW4_NATIVE_D09_EXPEDITION_CANDIDATE:'off',TOWN_RELEASE:sha,JA02_TAG:sha,DEVSPACE_MANAGED_TEMP:scratch,PRESENCE_LOCAL_WEB_DIR:built,PRESENCE_LOCAL_ASSET_DIR:await realpath('assets-source/world-v4/legacy'),PRESENCE_GUEST_LEDGER_DIR:ledger,TOWN_NIGHT_BEACON_RECEIPT:join(scratch,'beacon.json'),TOWN_WEATHER_WARNING_RECEIPT:join(scratch,'weather.json')};
delete env.UW4_NATIVE_C_APERTURE_VISITOR;
const server=spawn(process.execPath,['--import','tsx',...(rehearsal?['--import','./tests/browser/isolated-ceremony-server-clock.mjs']:[]),'tools/start-j-a02-v4-slice.ts'],{env,stdio:['ignore','pipe','pipe',...(rehearsal?['ipc']:[])]});
let origin,logs='',hostError='';server.stdout.on('data',d=>{const s=String(d);logs+=s;process.stdout.write(s);const m=logs.match(/J-A02 isolated formal presence: (http:\/\/127\.0\.0\.1:\d+)\//);if(m)origin=m[1];});server.stderr.on('data',d=>{hostError+=String(d);process.stderr.write(d);});
try{
 const deadline=Date.now()+150000;while(!origin&&server.exitCode===null&&Date.now()<deadline)await new Promise(r=>setTimeout(r,250));assert(origin,'isolated host not ready');
 const health=await fetch(origin+'/healthz',{signal:AbortSignal.timeout(8000)});assert(health.ok);assert.equal(await health.text(),`town-preview ${sha}`);assert.equal(health.headers.get('x-uw4-guest-cookie-mode'),'isolated-preview');
 if(rehearsal){const reply=once(server,'message',{signal:AbortSignal.timeout(5000)});server.send('arm-ceremony-after-resource-check');assert.equal((await reply)[0],'ceremony-clock-armed','private local clock arm before any game client');}
 const child=spawn(process.execPath,['node_modules/@playwright/test/cli.js','test','tests/browser/d-natural-post-ring-forge.spec.ts','--output',join(evidence,'test-results')],{env:{...env,JA02_BASE_URL:origin,JA02_EVIDENCE_DIR:evidence,UW4_NATURAL_MINE_STORAGE:storage,UW4_NATURAL_LEDGER:ledger,UW4_POST_RING_MODE:mode},stdio:'inherit'});
 const [code]=await once(child,'exit');process.exitCode=code??1;
 const after=(await readJson(join(ledger,'underground-inventory-v1.json'))).players[guest.principal],afterRing=await readJson(join(ledger,'zodiac-star-stones-v1.json'));
 console.log(JSON.stringify({mode,scope:rehearsal?'isolated rehearsal only':'natural real date',ring:afterRing.stones.filter(x=>x.phase==='in-ring').length,goatRevealed:afterRing.goatRevealed,booster:!!after.boosterReceipt,fuelSeconds:after.fuelSeconds??0,stardust:after.cores?.stardust,sourceUnaffectedByRehearsal:rehearsal}));
 if(rehearsal){assert.equal(await treeDigest(sourceLedger),sourceLedgerDigest,'original legitimate source ledger unchanged');assert.equal(digest(await readFile(sourceStorage)),sourceStorageDigest,'original source browser state unchanged');}
}finally{await writeFile(join(evidence,'host.out.log'),logs);await writeFile(join(evidence,'host.err.log'),hostError);if(server.exitCode===null){const exited=once(server,'exit');server.kill();await exited;}}
