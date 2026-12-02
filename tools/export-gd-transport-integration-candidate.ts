/**
 * Generate an exact review-only Git patch of C's current common source.
 * No production source is overwritten. Candidate compiler reads are
 * overlaid in memory, and fail closed on source drift or TS diagnostics.
 */
import {readFile,writeFile,mkdtemp,rm,mkdir} from 'node:fs/promises';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
import ts from 'typescript';
import {loadGDTransportCandidate} from '../tests/server/gd-goal-b-transport-candidate';
const root=fileURLToPath(new URL('../',import.meta.url));
const src=await loadGDTransportCandidate();
const edits=new Map<string,{original:string;candidate:string}>();
edits.set('src/presence/anonymous-guest-ledger.ts',{original:src.ledgerOriginal,candidate:src.ledgerCandidate});
edits.set('src/presence/server.ts',{original:src.original,candidate:src.candidate});
await src.dispose();
async function modify(path:string,changes:[string,string][]){
 const original=(await readFile(resolve(root,path),'utf8')).replace(/\r\n/g,'\n');let candidate=original;
 for(const [old,next] of changes){if(candidate.split(old).length!==2)throw Error('C source drift: '+path+' '+old.slice(0,100));candidate=candidate.replace(old,next);}
 edits.set(path,{original,candidate});
}
await modify('src/presence/mounted-cable-policy.ts',[
 ["import type {MountedFlightFactory} from './mounted-flight-port.js';","import type {MountedFlightFactory} from './mounted-flight-port.js';\nimport type {MountedGoalBTransportFactory} from './mounted-goal-b-transport-port.js';"],
 [" createFlightRuntime?:MountedFlightFactory;"," createFlightRuntime?:MountedFlightFactory;\n createGoalBTransport?:MountedGoalBTransportFactory;\n prepareAcceptedDomains?:(domains:Iterable<string>)=>Promise<boolean>;"],
]);
await modify('src/presence/start.ts',[
 ["dawnEpoch:number;water?:UndergroundWaterState;","dawnEpoch:number;guestDirectory?:string;water?:UndergroundWaterState;"],
 ["dawnEpoch:townNight!.dawnEpoch!,water,forgePolicy:","dawnEpoch:townNight!.dawnEpoch!,guestDirectory,water,forgePolicy:"],
 ["  let mountedFlight:MountedFlightRuntime|undefined;",`  if(guestLedger&&cablePolicy?.prepareAcceptedDomains&&!await cablePolicy.prepareAcceptedDomains(guestLedger.acceptedDomains()))throw Error('Persisted expedition geometry not ready');
  let mountedFlight:MountedFlightRuntime|undefined;
  let mountedGoalB:import('./mounted-goal-b-transport-port.js').MountedGoalBTransport|undefined;
  const goalBFactory=cablePolicy?.createGoalBTransport;
  const wingTransfer:WorldTransferPolicy={accepts:(s,t)=>s==='sky'&&['town','mountain','west','summit'].includes(t),
    resolve:(r,id)=>mountedGoalB?.transfer.resolve(r,id)??{kind:'rejected',reason:'locked'}};`],
 ["...(flightFactory?[flightTransfer]:[])],authenticatedPrincipal:true}):undefined;","...(flightFactory?[flightTransfer]:[]),...(goalBFactory?[wingTransfer]:[])],authenticatedPrincipal:true}):undefined;"],
 ["    ...(mountedZodiac?{mountedZodiac}:{}),","    ...(mountedZodiac?{mountedZodiac}:{}),\n    ...(goalBFactory?{mountedGoalBTransport:async ports=>mountedGoalB=await goalBFactory(ports)}:{}),"],
]);
await modify('tools/start-d-j01-mounted-local.ts',[
 ["import {createMountedPresenceCablePolicy} from './voxel-tavern/town-blockout/mounted-presence-cable-policy';","import {createGoalBMountedPolicy} from './voxel-tavern/town-blockout/goal-b-mounted-policy';"],
 ["const mounted=await createMountedPresenceCablePolicy(context);","const mounted=await createGoalBMountedPolicy(context);"],
]);
const normalize=(p:string)=>resolve(root,p).replace(/\\/g,'/').toLowerCase();
const mapped=new Map([...edits].map(([p,v])=>[normalize(p),v.candidate]));
function verify(config:string,extra:string[]=[]){
 const configPath=resolve(root,config),loaded=ts.readConfigFile(configPath,ts.sys.readFile);
 if(loaded.error)throw Error(ts.flattenDiagnosticMessageText(loaded.error.messageText,'\n'));
 const parsed=ts.parseJsonConfigFileContent(loaded.config,ts.sys,dirname(configPath));
 const options={...parsed.options,noEmit:true},host=ts.createCompilerHost(options),old=host.getSourceFile.bind(host);
 host.getSourceFile=(file,languageVersion,onError,shouldCreateNewSourceFile)=>{
  const candidate=mapped.get(normalize(file));
  return candidate===undefined?old(file,languageVersion,onError,shouldCreateNewSourceFile):ts.createSourceFile(file,candidate,languageVersion,true);
 };
 const program=ts.createProgram({rootNames:[...parsed.fileNames,...extra.map(x=>resolve(root,x))],options,host});
 const problems=ts.getPreEmitDiagnostics(program).filter(d=>d.category===ts.DiagnosticCategory.Error);
 if(problems.length)throw Error(ts.formatDiagnosticsWithColorAndContext(problems,{getCanonicalFileName:f=>f,getCurrentDirectory:()=>root,getNewLine:()=> '\n'}));
 console.log('candidate typecheck PASS',config);
}
verify('tsconfig.server.json');
verify('tools/voxel-tavern/town-r30-check-tsconfig.json',['tools/start-d-j01-mounted-local.ts']);
const temp=await mkdtemp(resolve(root,'.evidence/gd-patch-'));
try{
 let patch='';
 for(const [path,{original,candidate}] of edits){
  const a=resolve(temp,'old.ts'),b=resolve(temp,'new.ts');
  await writeFile(a,original);await writeFile(b,candidate);
  const result=spawnSync('git',['diff','--no-index','--no-ext-diff','--text','--',a,b],{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024});
  if(result.status!==1||!result.stdout)throw Error('git candidate diff failed for '+path);
  patch+=result.stdout.replace(/^diff --git .*$/m,'diff --git a/'+path+' b/'+path).replace(/^--- .*$/m,'--- a/'+path).replace(/^\+\+\+ .*$/m,'+++ b/'+path);
 }
 const out=resolve(root,process.argv[2]??'.evidence/gd-goal-b-transport-integration.patch');
 await mkdir(dirname(out),{recursive:true});await writeFile(out,patch,'utf8');
 const result=spawnSync('git',['apply','--check',out],{cwd:root,encoding:'utf8',windowsHide:true});
 if(result.status!==0)throw Error(result.stderr||'git apply --check failed');
 console.log('exact review patch generated; git apply --check PASS:',out);
}finally{await rm(temp,{recursive:true,force:true});}
