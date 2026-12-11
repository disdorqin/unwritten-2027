import {test} from 'node:test';
import assert from 'node:assert/strict';
import {evaluateParity,sourceRevision,legacyRequired} from './migration-parity-gate.mjs';
test('original asset, builder, activity and non-GLB semantics are separately required',()=>{
 const rows=legacyRequired({objects:[{assetId:'old',sourcePath:'a',domainId:'town',warnings:['headless-export: 2 texture maps']}]},{builders:[{symbol:'oldBuilder',source:{path:'b'},associatedChunks:['town']}]},{bindings:[{semanticId:'oldAction',source:'c',port:'d'}]});
 assert(rows.some(r=>r.id==='asset:old'&&r.warnings.length===1));assert(rows.some(r=>r.id==='builder:oldBuilder'));assert(rows.some(r=>r.id==='activity:oldAction'));assert(rows.some(r=>r.id==='runtime:terrain-continuous-vs'));
});
test('missing, stale, incomplete or duplicate release receipts cannot pass',()=>{
 const candidate='a'.repeat(40),required=[{id:'asset:original'}];
 const good={id:'asset:original',status:'verified',owner:'owner',replacement:'native model',defaultEntry:true,sourcePreserved:true,evidence:['actual-reviewed-receipt']};
 const r={candidate,baseline:sourceRevision,items:[good]};
 assert(!evaluateParity(required,undefined,candidate).pass);
 assert(!evaluateParity(required,{...r,candidate:'b'.repeat(40)},candidate).pass);
 assert(!evaluateParity(required,{...r,items:[{...good,evidence:[]}]},candidate).pass);
 assert(!evaluateParity(required,{...r,items:[good,good]},candidate).pass);
 assert(evaluateParity(required,r,candidate).pass);
});
