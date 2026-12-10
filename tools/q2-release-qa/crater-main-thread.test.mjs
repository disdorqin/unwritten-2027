import test from 'node:test';import assert from 'node:assert/strict';import vm from 'node:vm';
import {observeCraterMainThread} from './crater-main-thread.mjs';
test('unavailable observers are unknown, and partial main-thread overlap is not a GPU diagnosis',()=>{
 for(const types of [[],['longtask','long-animation-frame']]){
  let clean=0;
  class Observer{
   static supportedEntryTypes=types;
   observe({entryTypes}){this.type=entryTypes[0]}
   takeRecords(){return [{entryType:this.type,startTime:80,duration:70,scripts:this.type==='longtask'?[]:[{sourceFunctionName:'upload',startTime:70,duration:40}]}]}
   disconnect(){clean++}
  }
  const window={}, scope=vm.createContext({window,PerformanceObserver:Observer});
  vm.runInContext('('+observeCraterMainThread.toString()+')()',scope);
  const report=window.__q2MainThread.finish([{from:100,to:160},{from:160,to:200}]);
  assert.equal(report.supported.length,types.length);assert.equal(clean,types.length);
  assert.equal(report.frames[1].overlaps.length,0);
  assert.equal(report.frames[0].overlaps.length,types.length);
  if(types.length){assert.equal(report.frames[0].overlaps[0].ms,50);assert.equal(report.frames[0].overlaps[1].scripts[0].ms,10);}
 }
});
