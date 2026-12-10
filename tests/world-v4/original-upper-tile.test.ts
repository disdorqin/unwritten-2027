import test from 'node:test';import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {readFile} from 'node:fs/promises';import {Entity} from 'playcanvas';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';import {SupportIndex} from '../../src/client/engine/physics/support';
import {createWestCraterStatic} from '../../src/server/west-crater-static';
import {loadOriginalWestCraterWalk} from '../../src/client/engine/world/original-west-crater-walk';
test('ordinary west L0 original cut, approach and bend keep a single floor; closed bore blocks walking',async()=>{
const canonical=await createWestCraterStatic('public/models');
const bytes=async(u:string)=>{const row=await canonical.read(u.split('?')[0]);assert(row,u);return Uint8Array.from(row.bytes).buffer;};
const r=await loadOriginalWestCraterWalk({fetchBytes:bytes});
const support=new SupportIndex(),app={root:new Entity('probe')},containers={currentGeneration:0,load:async(k:any)=>{const b=await bytes(k.uri);assert.equal(createHash('sha256').update(new Uint8Array(b)).digest('hex'),k.contentHash);return {key:k,instantiate:(n:string)=>new Entity(n)}},acquire:()=>true,release:()=>{},disposeInstance:(_:any,e:Entity)=>e.destroy()};
const loader=new DomainLoader({app:app as never,planner:new ChunkStreamPlanner(),containers:containers as never,support,assetBaseUrl:'/',fetchSidecarBytes:bytes,yieldFrame:async()=>{}});
loader.indexVerifiedSelection(r);
const owner='original-west/q1-crater/0:1',pin={uri:'/models/world-v4/legacy/original-crater-workshops-r1/turnout.json',sha256:'9ffe7f60b53a8010314e20fb6003710f66e5baa54293eb56621980caf30ca2f3',bytes:24250};
const v=loader.reserveScopedVisual(owner,pin);assert.equal(loader.scopedVisualBudgetDiagnostics.visualBytes,pin.bytes);
assert.throws(()=>loader.reserveScopedVisual(owner,{...pin,uri:pin.uri+'2',bytes:256*1024}),/budget denied/);v.release();assert.equal(loader.scopedVisualBudgetDiagnostics.visualBytes,0);
const sm=JSON.parse((await readFile('public/models/world-v4/legacy/original-return-r1/upper-support-r1.json')).toString());
const feet=[sm.axis,sm.approach,sm.bend];
const chunks=r.registry.chunks.filter(c=>c.domainId==='west'&&feet.some(p=>p.east>=c.bounds.min[0]&&p.east<=c.bounds.max[0]&&p.north>=c.bounds.min[1]&&p.north<=c.bounds.max[1]));
const lease=await loader.stageWorkset(chunks.map(c=>c.chunkId));try{assert(lease.ready());const owners=chunks.find(c=>c.chunkId==='original-west/q1-crater/0:-1')!;assert.equal(owners.instances.length,2);
 for(let i=0;i<feet.length;i++){const p=feet[i];const hit=support.query({...p,domainId:'west',heightH:p.height+.43,maxDrop:.8});const blocked=support.bodyBlocked({...p,domainId:'west',standH:p.height,radius:.27,bodyHeight:1.8});
 if(!i){assert.equal(hit,null);assert.equal(blocked,true);}else{assert(hit);assert(Math.abs(hit.topH-p.height)<.001);assert.equal(blocked,false);}}
}finally{lease.release();}
});
