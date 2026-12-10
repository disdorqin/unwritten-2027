import test from 'node:test';import assert from 'node:assert/strict';import {mkdtempSync,readFileSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {createHash} from 'node:crypto';import {audit,assess} from './beta-first-screen-journal.mjs';
test('durable individual progress; no reuse of partial/chimeric receipts', async t=>{
 const d=mkdtempSync(join(tmpdir(),'f6-journal-'));t.after(()=>rmSync(d,{recursive:true,force:true}));
 const sha='a'.repeat(40),b=Buffer.from('{}'),sha256=createHash('sha256').update(b).digest('hex');const rows=['a','b'].map(k=>({url:'/'+k,mime:'application/json',bytes:2,sha256}));
 const args={sha,origin:'http://localhost',load:()=>rows},file=join(d,'red');let calls=0;
 await assert.rejects(audit({...args,file,request:()=>{if(++calls===2)throw Error('transport');return new Response(b,{headers:{'content-type':'application/json'}});}}));
 const red=readFileSync(file,'utf8');assert.deepEqual(assess(red,sha,rows),{certified:false,lastEvent:'stopped',lastUrl:'/b',verifiedInRun:1,required:2});await assert.rejects(audit({...args,file}));
 const green=join(d,'green'),log=[];calls=0;await audit({...args,file:green,request:()=>{calls++;return new Response(b,{headers:{'content-type':'application/json'}});},mirror:l=>log.push(l)});
 const text=log.join('');assert.equal(text,readFileSync(green,'utf8'));assert.equal(calls,2);assert(assess(text,sha,rows).certified);assert(!assess(text+'{incomplete',sha,rows).certified);
 assert(!assess(red+text,sha,rows).certified);assert(!assess(text,'b'.repeat(40),rows).certified);assert(!assess(text,sha,[...rows].reverse()).certified);
});
