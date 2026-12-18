import assert from 'node:assert/strict';
import test from 'node:test';
import {Group,Matrix4,Vector3,Color} from 'three';
import {Application,NullGraphicsDevice,Entity,type StandardMaterial} from 'playcanvas';
import {createTerrainGrid,layout} from '../../tools/voxel-tavern/town-blockout/terrain';
import {buildPineCamp} from '../../tools/voxel-tavern/town-blockout/town-pine-camp';
import {addScenery} from '../../tools/voxel-tavern/town-blockout/scenery';
import {createPlazaSnowSupply,plazaSnowSupplySites} from '../../tools/voxel-tavern/town-blockout/plaza-snow-supply';
import {createOriginalPlazaScenery,originalPlazaPieces,originalPlazaGroups,plazaSnowSite,plazaSnowPiece,plazaObstacle,originalPlazaSign} from '../../src/client/engine/world/original-plaza-scenery';
import {originalStreetLamps,streetLampObstacle,streetLampMeshData} from '../../src/client/engine/world/original-street-lamps';
import {SupportIndex} from '../../src/client/engine/physics/support';
const close=(a:readonly number[],b:readonly number[],tol=1e-4)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i]!)<tol);
test('remaining original 883 scenery components and all 15 snow-supply matrices match released builder',()=>{
 const grid=createTerrainGrid(),root=new Group(),scenery=addScenery(root,grid,buildPineCamp(grid).keepClear);
 assert.equal(layout.plaza.height,12);
 const solid:any=root.children.find((n:any)=>n.isInstancedMesh&&n.material.isMeshLambertMaterial),glow:any=root.children.find((n:any)=>n.isInstancedMesh&&n.material.isMeshBasicMaterial);
 const m=new Matrix4(),pos=new Vector3(),size=new Vector3(),color=new Color();
 function check(p:typeof originalPlazaPieces[number]){
  const mesh=p.kind==='opaque'?solid:glow;mesh.getMatrixAt(p.index,m);pos.setFromMatrixPosition(m);size.setFromMatrixScale(m);
  mesh.instanceColor?mesh.getColorAt(p.index,color):color.copy(mesh.material.color);
  assert(close(p.center,pos.toArray()),'position '+p.index);
  assert(close(p.size,size.toArray()),'size '+p.index);
  assert(close(p.color,color.toArray(),1e-6),'color '+p.index);
  assert(Math.abs(p.yaw-Math.atan2(-m.elements[2],m.elements[0]))<1e-5,'yaw '+p.index);
 }
 assert.equal(originalPlazaPieces.length,883);assert.equal(originalPlazaGroups.reduce((n,g)=>n+g.pieces.length,0),883);
 for(const p of originalPlazaPieces)check(p);
 const snow=originalPlazaPieces.filter(p=>plazaSnowSite(p));assert.equal(snow.length,15);
 let now=0;const supply=createPlazaSnowSupply(()=>now);
 for(const site of plazaSnowSupplySites){
  assert(supply.gather({gather:()=>true},1,site));
  for(const time of [0,10000,30000,60000]){
   now=time;scenery.updatePlazaSnowSupply(supply.heightScale,216,196);
   for(const p of snow)check(plazaSnowPiece(p,supply.heightScale(plazaSnowSite(p)!)));
  }
  now=0;supply.heightScale(site);
 }
 const obstacles=[...originalPlazaGroups.flatMap(g=>g.blocks.map(plazaObstacle)),...originalStreetLamps.map(streetLampObstacle)];
 let probes=0;
 for(let east=160.5;east<=251.5;east+=.25)for(let north=151.5;north<=212.5;north+=.25){
  const q={east,north,standH:grid.heightAt(east,north),radius:.27,bodyHeight:1.8};
  const expected=scenery.blocked(east,north)||scenery.plazaCoverBlocks(east,north,.27);
  // Original collision is 2D, these providers intentionally restrict it to
  // the source vertical fixture. At ordinary plaza ground it must agree.
  assert.equal(obstacles.some(p=>p.blocksBody!(q)),expected,JSON.stringify(q));probes++;
 }
 console.log('B_PLAZA_ORIGINAL '+JSON.stringify({parts:883,groups:originalPlazaGroups.length,snow:snow.length,collisionProbes:probes}));
});
test('native PC scenery leases, original welcome sign and isolated mound updates',()=>{
 const canvas={id:'plaza-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device}),support=new SupportIndex();
 const doc=Object.getOwnPropertyDescriptor(globalThis,'document'),hc=Object.getOwnPropertyDescriptor(globalThis,'HTMLCanvasElement');
 const calls:unknown[]=[];
 class FakeCanvas{width=0;height=0;getContext(){return new Proxy({}, {set(_t,k,v){calls.push([k,v]);return true;},get(_t,k){return (...a:unknown[])=>calls.push([k,...a]);}});}}
 Object.defineProperty(globalThis,'HTMLCanvasElement',{configurable:true,value:FakeCanvas});Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>new FakeCanvas()}});
 let plaza:ReturnType<typeof createOriginalPlazaScenery>|undefined;
 const initial=new Set(device.buffers);
 try{
  plaza=createOriginalPlazaScenery(app,support);plaza.syncMounted(()=>true);
  const stats=plaza.stats();assert.equal(stats.parts,883);assert.equal(stats.groups,originalPlazaGroups.length);
  assert.equal(support.diagnostics.analyticSurfaces,12);
  const sign=app.root.findByName('original-plaza-welcome-sign') as Entity;
  assert(close(sign.getLocalPosition().toArray(),originalPlazaSign.center));
  assert(calls.some(c=>Array.isArray(c)&&c[0]==='fillText'&&c[1]==='迎未'));
  const material=sign.render!.meshInstances[0]!.material as StandardMaterial;assert.equal(material.emissiveMap?.width,512);
  const buffers=new Set(device.buffers);
  const initiallyClear=(east:number,north:number,standH:number)=>!support.bodyBlocked({east,north,standH,supportHeight:standH,radius:.27,domainId:'town'});
  assert.equal(initiallyClear(204,172.65,12),false,'the firework stand owns its body blocker');
  for(let i=0;i<12;i++)plaza.syncMounted(initiallyClear,()=>true);
  assert.equal(plaza.stats().version,stats.version,'existing props must not rebuild at each scenery tick');
  assert.deepEqual(new Set(device.buffers),buffers);
  const mound=app.root.findByName('original-plaza:snow-supply:west') as Entity;
  const mesh=(mound.children[0] as Entity).render!.meshInstances[0]!.mesh,vertices:number[]=[];assert(mesh);mesh.getPositions(vertices);
  const original=[...vertices];
  plaza.updateSnowSupply(s=>s.id==='west'?.65:1,216,196);
  mesh.getPositions(vertices);assert.notDeepEqual(vertices,original);
  const expected=streetLampMeshData(originalPlazaPieces.filter(p=>plazaSnowSite(p)?.id==='west').map(p=>plazaSnowPiece(p,.65)));
  assert(close(vertices,[...expected.positions]));assert.deepEqual(new Set(device.buffers),buffers);
  plaza.updateSnowSupply(()=>1,216,196);mesh.getPositions(vertices);assert.deepEqual(vertices,original);
  plaza.syncMounted(()=>false);assert.equal(plaza.stats().parts,0);assert.equal(support.diagnostics.analyticSurfaces,0);assert.deepEqual(new Set(device.buffers),initial);
  plaza.syncMounted(()=>false,()=>true);assert.equal(plaza.stats().parts,0,'retention is not new admission');
  plaza.syncMounted((e,n)=>e===204&&n===172.65);assert.equal(plaza.stats().parts,20);
  assert.equal(support.bodyBlockingSurfaces({east:204,north:172.65,standH:12,radius:.27,domainId:'town'}).length,1);
  plaza.destroy();assert.equal(support.diagnostics.analyticSurfaces,0);assert.deepEqual(new Set(device.buffers),initial);
 }finally{plaza?.destroy();if(doc)Object.defineProperty(globalThis,'document',doc);else Reflect.deleteProperty(globalThis,'document');if(hc)Object.defineProperty(globalThis,'HTMLCanvasElement',hc);else Reflect.deleteProperty(globalThis,'HTMLCanvasElement');app.destroy();}
});
