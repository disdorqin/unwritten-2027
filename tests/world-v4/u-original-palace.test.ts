import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {loadOriginalPalace,originalPalaceChunk,originalPalacePins,originalPalaceRequiredNodes,originalPalaceDynamicRoot,originalGuardianBlocks,syncOriginalPalaceArt} from '../../src/client/engine/world/original-palace';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';
import type {DeepGameplayView} from '../../src/client/engine/network/underground-deep-gameplay';
import {r30DeepFrames,r30LayerLocal,r30LayerWorld} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
import {createTownC2R30DeepBridge} from '../../tools/voxel-tavern/town-blockout/town-c2-r30-deep-bridge';
import {mountR30PalaceCa02Props} from '../../tools/voxel-tavern/town-blockout/town-c-r30-palace-ca02-props';
import {guardianTargets,type GuardianView} from '../../src/shared/vault-guardian-protocol';
const frame=r30DeepFrames.minus190,domain='underground/palace';
const get=async(u:string)=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer;
const guardian:GuardianView={pose:'fighting',stage:1,stageRemaining:30,stageHealth:30,handCue:false,coreWindow:'stone',vaultDoorOpen:false,coreChamberDoorOpen:false};
const view=(open:boolean,g?:GuardianView):DeepGameplayView=>({heldPickaxe:true,vault:{open,navigationClaimed:false},...(g?{guardian:g}:{})});
const localFloor=(n:number)=>-Math.min(16,Math.max(0,Math.floor(n+1e-9)))*.15;
const at=(e:number,n:number)=>({...r30LayerWorld(frame,{east:e,north:n,height:localFloor(n)}),domainId:domain});
test('exact original palace V/S, closed gate, all original stairs and core round trip',async()=>{
 let accepted:DeepGameplayView|undefined,open=false,sourceGuardian:GuardianView|undefined;
 const signal=new AbortController().signal,selection=await loadOriginalPalace(signal,()=>accepted,get);
 await assert.rejects(loadOriginalPalace(signal,()=>accepted,async()=>new ArrayBuffer(1)),/support pin mismatch/);
 const root=new Entity('test-root');(root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 const support=new SupportIndex(),loaded=new Set<string>();let failUri:string|undefined;
 const containers={currentGeneration:0,async load(k:LoadKey){
  const uri=k.uri.split('?')[0]!;if(uri===failUri)throw Error('missing palace sector');
  const b=await readFile('public'+uri);assert.equal(b.length,k.byteLength);assert.equal(createHash('sha256').update(b).digest('hex'),k.contentHash);loaded.add(uri);
  return {key:loadKeyOf(k),instantiate:(n:string)=>new Entity(n)};
 },acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app:{root} as unknown as Application,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',requireCompleteChunks:new Set([originalPalaceChunk]),yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(selection);
 const lease=await loader.stageWorkset([originalPalaceChunk]);
 const bridge=createTownC2R30DeepBridge({readVaultOpen:()=>open,readGuardian:()=>sourceGuardian}),scene=bridge.mountLayer('minus190',frame)!;
 const props=mountR30PalaceCa02Props(scene.group,{...frame,yaw:0,worldOffset:{east:0,north:0,height:0}},scene.passageLocal);
 assert(props.kind==='ready');const {blocks}=props;
 const sync=scene.sync,navigationSocket=scene.navigationSocket;assert(sync&&navigationSocket);
 assert(props.kind==='ready');
 try{
  assert(lease.ready());assert.equal(loaded.size,5);assert.equal(loader.getSlot(originalPalaceChunk)?.mounted?.roots.length,5);
  assert(loader.getSlot(originalPalaceChunk)?.mounted?.roots.some(r=>r.name===originalPalaceDynamicRoot));
  const expected=[3985,4028,5668,1748,3836];
  for(const [i,p] of originalPalacePins.visual.entries()){
   const b=await readFile('public'+p.uri),j=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString());
   const n=j.nodes.reduce((sum:number,x:any)=>sum+(x.mesh===undefined?0:x.extensions?.EXT_mesh_gpu_instancing?j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count:1),0);assert.equal(n,expected[i]);
   if(p.id==='dynamic')for(const name of originalPalaceRequiredNodes)assert(j.nodes.some((x:any)=>x.name===name),name);
  }
  const surface=selection.sourceGridSurfaces.get(originalPalaceChunk)!;
  const sim=new LocalWalkSim(at(0,.5),support);sim.setDomainId(domain);
  const core=at(0,142.8),gate=at(0,126.5);
  assert.equal(surface.sample(core.east,core.north),null);assert.equal(surface.sample(gate.east,gate.north),null);
  let frames=0,metres=0;
  function walk(e:number,n:number){
   const target=at(e,n);
   for(let k=0;k<1000;k++){
    const p=sim.pose,de=target.east-p.east,dn=target.north-p.north,d=Math.hypot(de,dn);if(d<.001)break;
    const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60))),q=sim.update(1/60,{forward:dn/d*m,right:de/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
    const local=r30LayerLocal(frame,q);
    assert(q.grounded&&sim.blockedCount===0,'palace blocked '+JSON.stringify(local));
    const p0=scene.passageLocal(local.east,local.north,.27,1.8);
    assert(p0&&Math.abs(p0.floor-local.height)<1e-6&&!blocks(local.east,local.north,local.height,.27,1.8),'source denied '+JSON.stringify(local));
    frames++;metres+=Math.hypot(q.east-p.east,q.north-p.north);
   }
   assert(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.001);
  }
  const W=222,H=835,step=.2,x0=-22.2;
  const ix=(e:number,n:number)=>Math.floor(n/step+1e-8)*W+Math.floor((e-x0)/step+1e-8);
  const en=(i:number)=>[x0+(i%W+.5)*step,(Math.floor(i/W)+.5)*step] as const;
  function walkable(e:number,n:number){
   const p=at(e,n);return !!surface.sample(p.east,p.north)&&!surface.blocksBody?.({...p,standH:p.height,radius:.27,bodyHeight:1.8});
  }
  function route(e:number,n:number){
   const current=r30LayerLocal(frame,sim.pose),start=ix(current.east,current.north),goal=ix(e,n),parent=new Int32Array(W*H);parent.fill(-1);parent[start]=start;const q=[start];
   const allowed=new Uint8Array(W*H);
   for(let k=0;k<q.length&&parent[goal]===-1;k++){
    const i=q[k]!,x=i%W,y=Math.floor(i/W),[a,b]=en(i);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){
     const xx=x+dx!,yy=y+dy!,j=yy*W+xx;if(xx<0||xx>=W||yy<0||yy>=H||parent[j]!==-1)continue;
     const [c,d]=en(j);if(allowed[j]===2)continue;if(!allowed[j])allowed[j]=walkable(c,d)?1:2;
     if(allowed[j]!==1||!walkable((a+c)/2,(b+d)/2))continue;
     parent[j]=i;q.push(j);
    }
   }
   assert(parent[goal]!==-1,'no real palace route '+e+'/'+n);
   const path:number[]=[];for(let i=goal;;i=parent[i]!){path.push(i);if(i===start)break;}path.reverse();
   for(const i of path){const [a,b]=en(i);walk(a,b);}walk(e,n);
  }
  // No guardian snapshot = closed; navigate all original room stations.
  const stations=[[0,8.5],[0,17],[0,38],[0,50],[12,50],[12,64],[8,64],[8,74],[8,89],[0,93],[0,101.5],[0,112],[0,125.4]];
  for(const [e,n] of stations)route(e!,n!);
  // Test live authority presentation with fixture snapshots, not a claimed
  // real account win. Closed guardian blocks centre, opened guardian yields.
  accepted=view(false,guardian);sourceGuardian=guardian;sync();
  assert(originalGuardianBlocks(accepted,0,123,.27));assert.equal(surface.sample(at(0,123).east,at(0,123).north),null);
  accepted=view(true,{...guardian,pose:'yielded',vaultDoorOpen:true});sourceGuardian=accepted.guardian;open=true;sync();
  assert(!originalGuardianBlocks(accepted,0,123,.27));assert(originalGuardianBlocks(accepted,5,123,.27));
  assert(surface.sample(core.east,core.north));route(0,142.8);assert(navigationSocket());route(0,125.4);
  accepted=undefined;sourceGuardian=undefined;open=false;sync();
  assert.equal(surface.sample(core.east,core.north),null);
  for(const [e,n] of stations.slice(0,-1).reverse())route(e!,n!);route(0,.5);
  console.log('U_PALACE_WALK '+JSON.stringify({frames,metres,blocked:sim.blockedCount,stations:stations.length+1,assets:loaded.size}));
 }finally{lease.release();props.dispose();bridge.dispose();}
 assert.equal(support.diagnostics.analyticSurfaces,0);
 failUri=originalPalacePins.visual[4]!.uri;
 await assert.rejects(loader.stageWorkset([originalPalaceChunk]));assert.equal(support.diagnostics.analyticSurfaces,0,'partial palace must not publish S');
});
test('real named guardian art uses accepted open/closed, warning and stage states; missing nodes deny initialization',()=>{
 const rows=new Map<string,any>(originalPalaceRequiredNodes.map(n=>[n,{enabled:true,pos:[] as number[],scale:[] as number[],angles:[] as number[],setLocalPosition(...x:number[]){this.pos=x},setLocalScale(...x:number[]){this.scale=x},setLocalEulerAngles(...x:number[]){this.angles=x}}]));
 const root={findByName:(n:string)=>rows.get(n)??null};
 const bright={id:'source-core'},dark={id:'source-dark'};rows.get('guardian/hip').render={meshInstances:[{material:dark}]};
 for(const id of ['guardian/stone-core','guardian/ice-core'])rows.get(id).render={meshInstances:[{material:bright}]};
 assert(!syncOriginalPalaceArt({findByName:()=>null},undefined));
 assert(syncOriginalPalaceArt(root,undefined));assert(rows.get('palace-vault-blind-backing').enabled);assert(!rows.get('r30-vault-interior').enabled);assert(!rows.get('vault-guardian').enabled);
 const fighting=view(false,{...guardian,warning:{id:'1',kind:'sweep',readyAt:10}});
 assert(syncOriginalPalaceArt(root,fighting));assert(rows.get('guardian/joint-left').enabled);assert(!rows.get('guardian/armour-left').enabled);assert(rows.get('guardian/sweep-warning').enabled);
 const stage2=view(false,{...guardian,stage:2,warning:{id:'2',kind:'throw',readyAt:11,impact:[4,113,-2.4]}});
 assert(syncOriginalPalaceArt(root,stage2));assert(!rows.get('guardian/joint-left').enabled);assert(rows.get('guardian/armour-left').enabled);assert(rows.get('guardian/throw-warning').enabled);assert.deepEqual(rows.get('guardian/throw-warning').pos,[4,-2.34,-113]);
 assert(syncOriginalPalaceArt(root,view(false,{...guardian,stage:2,brokenArmour:['left']})));
 assert(rows.get('guardian/joint-left').enabled);assert(!rows.get('guardian/armour-left').enabled);
 assert(!rows.get('guardian/joint-right').enabled);assert(rows.get('guardian/armour-right').enabled);
 assert(syncOriginalPalaceArt(root,view(false,{...guardian,stage:3,coreWindow:'stone'})));assert.equal(rows.get('guardian/stone-core').render.meshInstances[0].material,bright);assert.equal(rows.get('guardian/ice-core').render.meshInstances[0].material,dark);
 assert(syncOriginalPalaceArt(root,view(false,{...guardian,stage:3,coreWindow:'ice'})));assert.equal(rows.get('guardian/stone-core').render.meshInstances[0].material,dark);assert.equal(rows.get('guardian/ice-core').render.meshInstances[0].material,bright);
 assert(syncOriginalPalaceArt(root,view(true,{...guardian,pose:'yielded',vaultDoorOpen:true})));assert(!rows.get('palace-vault-blind-backing').enabled);assert(rows.get('r30-vault-interior').enabled);assert.deepEqual(rows.get('guardian/body').pos,[5,-2.4,-123]);assert(guardianTargets.every(t=>!rows.get(t.id).enabled));
 assert(syncOriginalPalaceArt(root,undefined));assert(!rows.get('r30-vault-interior').enabled);assert(!rows.get('vault-guardian').enabled);
});
