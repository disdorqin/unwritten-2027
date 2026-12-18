import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createOriginalFarCableTowers,originalFarCableTowerPin} from '../../src/client/engine/world/original-far-cable-towers';
const next=()=>new Promise<void>(resolve=>setImmediate(resolve));
type Args=Parameters<typeof createOriginalFarCableTowers>;

function fixture(){
 let adds=0,makes=0,acquires=0,releases=0,destroys=0,now=0;
 const loads:{signal:AbortSignal;done:(v:unknown)=>void;fail:(e:Error)=>void}[]=[];
 const errors:unknown[]=[];
 const entry={instantiate:()=>{makes++;return {};}};
 const world={addChild:(entity:{name:string})=>{assert.equal(entity.name,'original-front-cable-far');adds++;}};
 const pool={
   load:(key:unknown,{signal}:{signal:AbortSignal})=>{
    assert.deepEqual((key as {verifiedPins:unknown[]}).verifiedPins,[originalFarCableTowerPin]);
    return new Promise((done,fail)=>loads.push({signal,done,fail}));
   },
   acquire:()=>{acquires++;return true;},
   release:()=>{releases++;},disposeInstance:()=>{destroys++;},
 };
 const view=createOriginalFarCableTowers(world as unknown as Args[0],pool as unknown as Args[1],e=>errors.push(e),()=>now);
 return {view,entry,loads,errors,setTime:(v:number)=>{now=v;},stats:()=>[adds,makes,acquires,releases,destroys]};
}
test('far towers are lazy, singleton and abort stale scope disposals',async()=>{
 const f=fixture();
 f.view.update(false);assert.equal(f.loads.length,0);
 f.view.update(true);f.view.update(true);assert.equal(f.loads.length,1);
 f.view.update(false);assert(f.loads[0]!.signal.aborted);
 f.view.update(true);
 f.loads[0]!.done(f.entry);await next();assert.deepEqual(f.stats(),[0,0,0,0,0]);
 f.loads[1]!.done(f.entry);await next();assert.deepEqual(f.stats(),[1,1,1,0,0]);
 f.view.update(true);assert.equal(f.loads.length,2);
 f.view.dispose();f.view.dispose();f.view.update(true);
 assert.equal(f.loads.length,2);assert.deepEqual(f.stats(),[1,1,1,1,1]);
 assert.deepEqual(f.errors,[]);
});
test('failed V retries only after a delay, and exit cancels it',async()=>{
 const f=fixture();f.view.update(true);f.loads[0]!.fail(Error('missing'));await next();
 assert.equal(f.errors.length,1);
 f.setTime(4999);f.view.update(true);assert.equal(f.loads.length,1);
 f.setTime(5000);f.view.update(true);assert.equal(f.loads.length,2);
 f.view.dispose();assert(f.loads[1]!.signal.aborted);
 f.loads[1]!.fail(Error('cancelled'));await next();assert.equal(f.errors.length,1);
});
