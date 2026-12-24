import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import {Entity,type Asset,type Application} from 'playcanvas';
import {ContainerRegistry} from '../../../src/client/engine/assets/registry';
import {createOriginalMineCreatureScope,createOriginalSnakeArt,originalCreatureIds,type SnakeView,type OriginalSnakeId} from '../../../src/client/engine/world/original-r30-snake';

test('original pinned mine poses stop steady writes and off-mine instances return to the shared LRU',async()=>{
 const fetchBefore=globalThis.fetch, priorDocument=Object.getOwnPropertyDescriptor(globalThis,'document'), priorLocation=Object.getOwnPropertyDescriptor(globalThis,'location');
 Object.defineProperty(globalThis,'document',{value:{baseURI:'http://loopback/'},configurable:true});
 Object.defineProperty(globalThis,'location',{value:new URL('http://loopback/'),configurable:true});
 globalThis.fetch=async input=>{
  const url=new URL(typeof input==='string'?input:input instanceof URL?input.href:input.url,'http://loopback/');
  assert.match(url.pathname,/^\/models\/world-v4\/legacy\/original-mine-encounter-r1\/[\w-]+\.(glb|json)$/);
  return new Response(Uint8Array.from(await readFile('public'+url.pathname)));
 };
 let decodes=0,writes=0;
 const app={assets:{
  add:()=>{},remove:()=>{},on:()=>{},off:()=>{},
  load(a:Asset){
   const src=Buffer.from((a.file as {contents:ArrayBuffer}).contents);
   const j=JSON.parse(src.subarray(20,20+src.readUInt32LE(12)).toString()) as {nodes:{name?:string}[]};
   // A Node render stand-in; production registry verified the real GLB
   // before dispatch. Track PlayCanvas entities, not claimed GPU bytes.
   decodes++;
   Object.defineProperty(a,'resource',{value:{instantiateRenderEntity:({name}:{name:string})=>{
    const root=new Entity(name),position=root.setPosition.bind(root) as (x:number,y:number,z:number)=>void;
    root.setPosition=((x:number,y:number,z:number)=>{writes++;return position(x,y,z);}) as Entity['setPosition'];
    for(const n of j.nodes)if(n.name&&n.name!==name)root.addChild(new Entity(n.name,app));
    return root;
   }}});
   a.unload=()=>{};a.fire('load');
  }
 }} as unknown as Application;
 const pool=new ContainerRegistry(app),root=new Entity('mine-source-root',app),warnings:unknown[]=[];
 (root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 const actors=new Map(originalCreatureIds.map(id=>[id,createOriginalSnakeArt(id,root,pool,e=>warnings.push(e))]));
 const scope=createOriginalMineCreatureScope(actors);
 const sample=(id:OriginalSnakeId)=>({id,east:-50,north:150,hits:1,phase:'rest',pickaxe:true}) satisfies SnakeView;
 let roster=new Set<OriginalSnakeId>(),change=0;
 const frame=()=>scope.sync(true,true,id=>roster.has(id)?{a:{...sample(id),east:-50+change},h:-91}:{});
 try{
  // Visit each small group instead of assuming the full roster can be
  // seen together in a real mine camera.
  for(let i=0;i<originalCreatureIds.length;i+=4){
   roster=new Set(originalCreatureIds.slice(i,i+4));
   frame();
   const end=performance.now()+1500;
   while(![...roster].every(id=>actors.get(id)?.visible())&&performance.now()<end){
    await delay(3);frame();
   }
   assert([...roster].every(id=>actors.get(id)?.visible()),JSON.stringify({decodes,writes,stats:pool.residencyDiagnostics,warnings:warnings.map(String)}));
  }
  assert.equal(pool.residencyDiagnostics.liveInstances,28);
  assert.equal(pool.residencyDiagnostics.leaseReferences,28);
  assert.equal(decodes,4);
  const before=writes;for(let i=0;i<600;i++)frame();
  assert.equal(writes-before,0,'still snapshots write no redundant world transforms');
  change=.33;frame();
  assert.equal(writes-before,roster.size,'new real positions still update once');
  scope.sync(true,false,()=>({}));
  assert.equal(pool.residencyDiagnostics.leaseReferences,28,'temporary mine cover does not drop the cache');
  frame();
  assert.equal(decodes,4);
  scope.sync(false,false,()=>({}));
  assert.equal(root.children.length,0);
  assert.equal(pool.residencyDiagnostics.liveInstances,0);
  assert.equal(pool.residencyDiagnostics.leaseReferences,0);
  assert.equal(pool.residencyDiagnostics.loadedContainers,4,'existing budgeted hot cache retains shared decoded sources');
  const id=originalCreatureIds[0]!;
  roster=new Set([id]);frame();
  const nextEnd=performance.now()+1500;
  while(!actors.get(id)?.visible()&&performance.now()<nextEnd){await delay(3);frame();}
  assert(actors.get(id)?.visible(),'a re-entering still actor reapplies pose and becomes visible');
  assert.equal(decodes,4,'ordinary near-term return reuses the shared cache');
  assert.deepEqual(warnings,[]);
  console.log('MINE_NATIVE_LIFECYCLE '+JSON.stringify({visited:28,offDomainInstances:0,offDomainLeaseRefs:0,encodedBytes:pool.residencyDiagnostics.encodedResourceBytes,nearbyIdleActors:originalCreatureIds.length%4||4,quietFrames:600,quietWrites:0,decodesWithReentry:decodes}));
 }finally{scope.dispose();pool.clear();root.destroy();globalThis.fetch=fetchBefore;if(priorDocument)Object.defineProperty(globalThis,'document',priorDocument);else Reflect.deleteProperty(globalThis,'document');if(priorLocation)Object.defineProperty(globalThis,'location',priorLocation);else Reflect.deleteProperty(globalThis,'location');}
});
