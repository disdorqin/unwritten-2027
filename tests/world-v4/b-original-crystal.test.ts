import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Entity,type Application} from 'playcanvas';
import {loadOriginalCrystal,originalCrystalChunk,originalCrystalWorld,originalCrystalFloor,originalCrystalTrailEast,originalCrystalSideNorth,syncOriginalCrystalArt,originalCrystalPins} from '../../src/client/engine/world/original-crystal';
import {crystalRouteFloor,crystalRoutePassage} from '../../tools/voxel-tavern/town-blockout/town-c-r30-crystal-support';
import {DomainLoader} from '../../src/client/engine/world/domain-loader';
import {ChunkStreamPlanner} from '../../src/client/engine/world/streaming';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {loadKeyOf,type LoadKey} from '../../src/client/engine/assets/registry';
import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../../src/client/engine/player/walk-sim';
const get=async(u:string)=>Uint8Array.from(await readFile('public'+u.split('?')[0])).buffer;
test('original crystal exact byte closure, original floor and route, atomic failure',async()=>{
 const signal=new AbortController().signal,selection=await loadOriginalCrystal(signal,get);
 await assert.rejects(loadOriginalCrystal(signal,async()=>new ArrayBuffer(1)),/pin mismatch/);
 let total=0;for(const p of originalCrystalPins.visual){const bytes=await readFile('public'+p.uri);assert.equal(bytes.length,p.bytes);assert.equal(createHash('sha256').update(bytes).digest('hex'),p.sha256);const j=JSON.parse(bytes.toString());const count=j.nodes.reduce((sum:number,x:any)=>sum+(x.mesh===undefined?0:x.extensions?.EXT_mesh_gpu_instancing?j.accessors[x.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION].count:1),0);assert.equal(count,p.instances);total+=count;assert(j.buffers.every((b:any)=>b.uri.startsWith('data:')));assert(j.images.every((i:any)=>i.bufferView!==undefined&&!i.uri));}
 assert.equal(total,5627);
 const support=new SupportIndex(),root=new Entity('test-root');(root as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;
 let fail=false;
 const containers={currentGeneration:0,async load(k:LoadKey){if(fail&&k.uri.includes('dynamic.gltf'))throw Error('missing dynamic');return {key:loadKeyOf(k),instantiate:(n:string)=>new Entity(n)}},acquire:()=>true,release:()=>{},disposeInstance:(_k:LoadKey,e:Entity)=>e.destroy()};
 const loader=new DomainLoader({app:{root} as unknown as Application,support,containers:containers as never,planner:new ChunkStreamPlanner(),assetBaseUrl:'/',requireCompleteChunks:new Set([originalCrystalChunk]),yieldFrame:async()=>{}});
 loader.indexVerifiedSelection(selection);const lease=await loader.stageWorkset([originalCrystalChunk]);
 const surface=selection.sourceGridSurfaces.get(originalCrystalChunk)!;
 const at=(e:number,n:number)=>{const h=originalCrystalFloor(e,n);assert(h);return {...originalCrystalWorld(e,n,h.height),domainId:'underground/crystal'};};
 let samples=0;
 function check(e:number,n:number){const p=at(e,n),old=crystalRouteFloor(e,n);assert(old!==undefined);assert(Math.abs(p.height-old+90.936)<1e-9);assert(crystalRoutePassage(e,n,.27,1.8));assert(surface.sample(p.east,p.north));assert(!surface.blocksBody?.({...p,standH:p.height,radius:.27,bodyHeight:1.8}));samples++;}
 for(let n=-9.9;n<=98.5;n+=.1)check(originalCrystalTrailEast(n),n);
 for(let e=-50;e<=9;e+=.1)check(e,originalCrystalSideNorth(e)!);
 check(24.5,76);
 const start=at(0,-9.9),sim=new LocalWalkSim(start,support);sim.setDomainId(start.domainId);assert(lease.query(start));let metres=0,frames=0;
 function walk(e:number,n:number){const target=at(e,n);for(let k=0;k<10000;k++){const p=sim.pose,de=target.east-p.east,dn=target.north-p.north,d=Math.hypot(de,dn);if(d<.002)break;const m=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60))),q=sim.update(1/60,{right:de/d*m,forward:dn/d*m,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});assert(q.grounded&&sim.blockedCount===0,JSON.stringify(q));metres+=Math.hypot(q.east-p.east,q.north-p.north);frames++;}assert(Math.hypot(sim.pose.east-target.east,sim.pose.north-target.north)<.002);}
 for(const n of [1,23,40,55,73,98,98.5,98,73,55,40,23,1,-9.9])walk(originalCrystalTrailEast(n),n);
 console.log('B_CRYSTAL_ROUTE '+JSON.stringify({samples,frames,metres,blocked:sim.blockedCount,instances:total}));
 lease.release();assert.equal(support.diagnostics.analyticSurfaces,0);fail=true;await assert.rejects(loader.stageWorkset([originalCrystalChunk]));assert.equal(support.diagnostics.analyticSurfaces,0);
});
test('crystal private stage drives original switch and monkey art, defaults closed and absent',()=>{
 const handle={enabled:true,angle:0,setLocalEulerAngles(_x:number,_y:number,z:number){this.angle=z}},stone={enabled:true,setLocalEulerAngles(){}};
 const root={findByName:(n:string)=>n==='crystal-gate-switch-handle'?handle:n==='r30-monkey-seat/stone'?stone:null};
 assert(syncOriginalCrystalArt(root));assert(!stone.enabled);assert(Math.abs(handle.angle+.65*180/Math.PI)<1e-8);
 assert(syncOriginalCrystalArt(root,'ajar',true));assert(!stone.enabled);
 assert(syncOriginalCrystalArt(root,'open',true));assert(stone.enabled);assert(syncOriginalCrystalArt(root));assert(!stone.enabled);
});
