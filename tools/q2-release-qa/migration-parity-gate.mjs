/** Minimum frozen legacy coverage gate. Existing original ledger, not file
 * counts or newly exported assets, defines the starting checklist. An audited
 * release-specific evidence manifest is required; this is a completeness gate,
 * not automated image quality or proof of a human's playthrough. */
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
export const sourceRevision='dbd2c6e018a0fa989d333f3818a748050cdfc37b';
export const frozenInventory='9d657049171018d600c02c730113879347891ecc';
const sha=/^[a-f0-9]{40}$/;
export function legacyRequired(ledger,q1,activities){
 const assets=ledger.objects.map(a=>({id:'asset:'+a.assetId,source:a.sourcePath,scope:a.domainId,warnings:a.warnings.filter(w=>/headless-export|ShaderMaterial|onBeforeCompile|CanvasTexture/.test(w))}));
 const builders=q1.builders.map(b=>({id:'builder:'+b.symbol,source:b.source.path,scope:b.associatedChunks.join(',')}));
 const actions=activities.bindings.map(b=>({id:'activity:'+b.semanticId,source:b.source,scope:b.port}));
 // Runtime semantics not represented by one GLB or original builder entry.
 const runtime=['terrain-continuous-vs','original-material-and-instance-colors','day-night-lights','water-snow-weather','transparent-emissive-effects','desktop-and-mobile-input','persistent-guest-identity','domain-entry-and-return','all-original-activity-state'];
 return [...assets,...builders,...actions,...runtime.map(id=>({id:'runtime:'+id,source:'3.6 formal viewer/runtime',scope:'cross-domain'}))];
}
export function evaluateParity(required,receipt,candidate){
 const validRevision=sha.test(candidate)&&receipt?.candidate===candidate&&receipt?.baseline===sourceRevision;
 const items=Array.isArray(receipt?.items)?receipt.items:[],byId=new Map(),duplicates=[];
 for(const row of items){if(byId.has(row.id))duplicates.push(row.id);else byId.set(row.id,row);}
 const gaps=required.flatMap(r=>{
  const p=byId.get(r.id);
  // Explicit evidence and replacement identity prevent "file exists" from
  // counting as parity. Human review of evidence remains independently required.
  if(validRevision&&p?.status==='verified'&&typeof p.owner==='string'&&p.owner.trim()&&typeof p.replacement==='string'&&p.replacement.trim()&&
     p.defaultEntry===true&&p.sourcePreserved===true&&Array.isArray(p.evidence)&&p.evidence.length>0&&p.evidence.every(e=>typeof e==='string'&&e.trim()))return [];
  return [{...r,reason:!validRevision?'no exact candidate receipt':!p?'missing receipt':'incomplete evidence'}];
 });
 return {candidate,baseline:sourceRevision,minimumRequired:required.length,verified:required.length-gaps.length,gaps,duplicates,pass:validRevision&&gaps.length===0&&duplicates.length===0};
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const candidate=execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim();
 const load=p=>JSON.parse(execFileSync('git',['show',frozenInventory+':assets-source/world-v4/legacy/'+p],{maxBuffer:16*1024*1024}));
 const required=legacyRequired(load('runtime/object-region-ledger.json'),load('q1/q1-current-ledger.json'),load('runtime/b-activity-port-map.json'));
 const i=process.argv.indexOf('--receipt'),receipt=i<0?undefined:JSON.parse(readFileSync(process.argv[i+1],'utf8'));
 const result=evaluateParity(required,receipt,candidate);console.log(JSON.stringify(result,null,2));
 if(process.argv.includes('--require-complete')&&!result.pass)process.exitCode=1;
}
