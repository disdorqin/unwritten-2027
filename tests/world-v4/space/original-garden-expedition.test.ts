import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {Entity,Vec3,Application,NullGraphicsDevice} from 'playcanvas';
import pins from '../../../src/shared/world-v4/space/original-garden-expedition-pins.json';
import {loadOriginalGardenExpedition,originalGardenDomains} from '../../../src/client/engine/world/original-garden-expedition';
import {DomainLoader} from '../../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../../src/client/engine/world/streaming';
import {SupportIndex} from '../../../src/client/engine/physics/support';
import {loadGoalBMountedGardenRooms} from '../../../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';
const read=(uri:string)=>readFile('public'+uri.split('?')[0]);
const readBytes=async(uri:string)=>Uint8Array.from(await read(uri)).buffer;
test('real original Garden assets produce the same client S, trees, stairs and return gate; regions receive no transfer',async()=>{
 const old=await loadGoalBMountedGardenRooms(read);
 try{
  for(const domain of originalGardenDomains){
   const source=old.getRoom(domain)!,terrain=old.terrain[domain],{east:E,north:N}=source.origin;
   const r=await loadOriginalGardenExpedition(domain,{fetchBytes:readBytes}),c=r.registry.chunks[0],s=r.sourceGridSurfaces.get(c.chunkId)!;
   const support=new SupportIndex();
   const loader=new DomainLoader({app:{root:new Entity(domain+'-check')} as unknown as Application,support,containers:{} as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/models'});
   loader.indexVerifiedSelection(r);assert.equal(loader.getSlot(c.chunkId)?.state,'indexed');assert.deepEqual(loader.getPortals(domain),[]);
   const release=support.registerSurface(s);
   const samples:number[][]=[];
   for(const e of [0,63.99,64,64.01,80,127.25,191.99,212.3,250,320,511.9,512])for(const n of [0,63.99,64,64.01,128,192,210,280,350,511,512])samples.push([e,n]);
   const b=old.sourceBodies()[domain];
   const saved=JSON.parse((await read(pins[domain].pins.bodies.uri)).toString('utf8'));
   for(const [name,value] of Object.entries(b))assert.deepEqual(saved[name],value,'all authored body descriptors survive packaging');
   for(const v of [...b.grove,...b.wetland])samples.push([(v.minE+v.maxE)/2,(v.minN+v.maxN)/2]);
   let elevated=0,blocked=0;
   if('floating' in b&&b.floating){
    const {stairStart:start,stairEnd:end,treadCount,rise,supportedStartHeight}=b.floating;
    for(let i=0;i<treadCount;i++){
     const t=(i+.45)/treadCount;samples.push([start.east+(end.east-start.east)*t,start.north+(end.north-start.north)*t,supportedStartHeight+rise*(i+1)]);
    }
    samples.push([250,280,72],[265,280,72]);
   }
   try{
    for(const [a,b,alt] of samples){
     const e=E+a-E,n=N+b-N,base=terrain.supportAt(e,n)!;assert(Number.isFinite(base));
     const supportBelow=support.query({domainId:domain,east:E+e,north:N+n,heightH:base+1e-5,maxDrop:.01});
     assert.ok(supportBelow&&Math.abs(supportBelow.topH-base)<1e-8,'ground remains available under authored elevated V');
     const fact=source.scene.surfaceAt(e,n,alt??base),from=alt??base;
     const expected=fact&&Math.abs(fact.height-from)<=.22+1e-8&&!source.scene.blocked(e,n,fact.height,.28,1.7)?fact.height:null;
     assert.equal(s.walkSupport?.({east:E+e,north:N+n,standH:from,radius:.28,maxStep:.22}),expected,`ground step: ${domain}/${e},${n},${from}`);
     const body=source.scene.blocked(e,n,from,.28,1.7);if(body)blocked++;
     assert.equal(s.blocksBody?.({east:E+e,north:N+n,standH:from,radius:.28,bodyHeight:1.7}),body,`body: ${domain}/${e},${n},${from}`);
     if(alt!==undefined&&alt>base+.1&&fact?.height===alt&&expected!==null){
      assert.equal(support.query({domainId:domain,east:E+e,north:N+n,heightH:alt+1e-5,maxDrop:.01})?.topH,alt);elevated++;
     }
    }
    assert(blocked>0,'verify real obstacles, not an empty floor');if(domain==='alien-garden-isles')assert(elevated>=2,'verify multiple original above-ground treads/landing');
    assert.equal(s.sample(E-.05,N+64),null);assert.equal(s.sample(E+512.05,N+64),null);
   console.log(JSON.stringify({domain,footQueries:samples.length,bodyQueries:samples.length,negativeBodyProbes:blocked,elevatedProbes:elevated}));
   }finally{release();}
  }
 }finally{old.dispose();}
});

for(const domain of originalGardenDomains)test(domain+' activates one original tree tier per exported group',async()=>{
 const r=await loadOriginalGardenExpedition(domain,{fetchBytes:readBytes});
 const b=await read(pins[domain].pins.visual.uri),n=b.readUInt32LE(12),j=JSON.parse(b.toString('utf8',20,20+n));
 function tree(i:number):Entity{
  const node=j.nodes[i],e=new Entity(node.name??'');
  for(const k of node.children??[])e.addChild(tree(k));
  return e;
 }
 const root=tree(j.scenes[0].nodes[0]),camera=new Vec3();
 const canvas={id:domain,width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect:()=>({width:64,height:64,left:0,top:0})} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});app.root.addChild(root);
 try{
  const tiers=r.bindTreeLod([root],camera);assert.equal(tiers.count,domain==='alien-garden-dome'?68:73);
  function counts(){const by=[0,0,0];const walk=(e:Entity)=>{
   const m=/^ez-tree-(?:4101|4102|4103|4104)-lod([012])$/.exec(e.name);
   if(m&&e.enabled)by[Number(m[1])]++;
   for(const c of e.children)walk(c as Entity);
  };walk(root);return by;}
  assert.deepEqual(counts(),[tiers.count,0,0]);
  tiers.update(camera.set(79.99,0,0));assert.deepEqual(counts(),[tiers.count,0,0]);
  tiers.update(camera.set(80,0,0));assert.deepEqual(counts(),[0,tiers.count,0]);
  tiers.update(camera.set(199.99,0,0));assert.deepEqual(counts(),[0,tiers.count,0]);
  tiers.update(camera.set(200,0,0));assert.deepEqual(counts(),[0,0,tiers.count]);
 }finally{root.destroy();app.destroy();}
});
