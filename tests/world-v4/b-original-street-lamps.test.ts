import assert from 'node:assert/strict';
import test from 'node:test';
import {Group,Matrix4,Vector3,Color} from 'three';
import {Application,Entity,NullGraphicsDevice,Vec3,type StandardMaterial} from 'playcanvas';
import {createTerrainGrid} from '../../tools/voxel-tavern/town-blockout/terrain';
import {buildPineCamp} from '../../tools/voxel-tavern/town-blockout/town-pine-camp';
import {addScenery} from '../../tools/voxel-tavern/town-blockout/scenery';
import {createOriginalStreetLamps,nearestStreetLamps,originalStreetLamps,paintStreetGlow,streetGlowOpacity,streetGlowPositions,streetLampNight,streetLampObstacle,streetLampPieces,streetLampGround,streetLampMeshData} from '../../src/client/engine/world/original-street-lamps';
import {SupportIndex} from '../../src/client/engine/physics/support';
const close=(a:readonly number[],b:readonly number[],tol=1e-4)=>a.length===b.length&&a.every((v,i)=>Math.abs(v-b[i]!)<tol);
test('all 448 original lamp cubes, positions, scale and RGB match actual released scenery builder',()=>{
 const grid=createTerrainGrid(),g=new Group(),s=addScenery(g,grid,buildPineCamp(grid).keepClear);
 const opaque:any=g.children.find((n:any)=>n.isInstancedMesh&&n.material.isMeshLambertMaterial);
 const unlit:any=g.children.find((n:any)=>n.isInstancedMesh&&n.material.isMeshBasicMaterial);
 const m=new Matrix4(),c=new Color(),v=new Vector3();
 const old=(mesh:any)=>Array.from({length:mesh.count},(_,i)=>{
  mesh.getMatrixAt(i,m);if(mesh.instanceColor)mesh.getColorAt(i,c);else c.copy(mesh.material.color);
  return {center:v.setFromMatrixPosition(m).toArray(),size:v.setFromMatrixScale(m).toArray(),color:c.toArray(),yaw:Math.atan2(-m.elements[2],m.elements[0])};
 });
 const parts=old(opaque),cores=old(unlit),lights=cores.filter(p=>close(p.size,[.46,.55,.46])||close(p.size,[.36,.16,.36]));
 assert.equal(lights.length,80);assert.equal(originalStreetLamps.length,80);
 let n=0;
 for(const [i,site] of originalStreetLamps.entries()){
  assert.deepEqual([site.east,site.glowH,-site.north].map(Math.fround),lights[i]!.center);
  const p=streetLampPieces(site);
  for(const q of p.opaque){assert.equal(parts.filter(t=>close(t.center,q.center)&&close(t.size,q.size)&&close(t.color,q.color)&&Math.abs(t.yaw-q.yaw)<1e-4).length,1,JSON.stringify({site,q,near:parts.filter(t=>close(t.center,q.center))}));n++;}
  for(const q of p.unlit){assert.equal(cores.filter(t=>close(t.center,q.center)&&close(t.size,q.size)&&close(t.color,q.color)).length,1);n++;}
  assert(s.blocked(site.east,site.north));
 }
 assert.equal(n,448);
 const pool:any[]=g.children.filter((n:any)=>n.isPointLight);
 assert.equal(pool.length,3);
 for(let k=0;k<100;k++){
  const x=85+k*3.3,z=-(75+k*2.1),y=grid.heightAt(x,-z)+1.6;
  s.setNight(true);s.update(.23,true,x,y,z);
  const got=nearestStreetLamps(originalStreetLamps,x,y,z);
  assert.equal(pool.filter(l=>l.intensity===62).length,got.length);
  for(const [i,site] of got.entries())assert(close(pool[i].position.toArray(),[site.east,site.glowH,-site.north]),JSON.stringify({k,i,eye:[x,y,z],expected:pool[i].position.toArray(),got:site,all:got}));
 }
 s.setNight(false);s.update(.23,true,200,13,-180);assert(pool.every(l=>l.intensity===0));
});
test('original glow gradient and additive board dimensions, night side and source-only blocker',()=>{
 const calls:unknown[]=[];
 const ctx={createRadialGradient(...p:number[]){calls.push(p);return {addColorStop(...a:unknown[]){calls.push(a);}}},fillRect(...a:number[]){calls.push(a);}};
 const canvas={width:0,height:0,getContext:()=>ctx} as unknown as HTMLCanvasElement;paintStreetGlow(canvas);
 assert.equal(canvas.width,64);assert.equal(canvas.height,64);
 assert.deepEqual(calls,[[32,32,0,32,32,32],[0,'rgba(255, 204, 125, 0.95)'],[.3,'rgba(255, 161, 71, 0.32)'],[1,'rgba(255, 139, 58, 0)'],[0,0,64,64]]);
 assert.equal(streetGlowOpacity(true),.85);assert.equal(streetGlowOpacity(false),.18);
 assert.equal(streetLampNight({epochMs:1,night:{phase:'day'}}),false);
 assert.equal(streetLampNight({epochMs:1,night:{phase:'awaiting-beacon'}}),true);
 const s=originalStreetLamps[0]!,p=streetGlowPositions([s],new Vec3(1,0,0),new Vec3(0,1,0),2.5);
 assert(close([...p.slice(0,3)],[s.east-2.5,s.glowH-2.5,-s.north]));
 assert(close([...p.slice(6,9)],[s.east+2.5,s.glowH+2.5,-s.north]));
 const support=new SupportIndex(),b=streetLampObstacle(s),release=support.registerSurface(b),q={east:s.east,north:s.north,standH:streetLampGround(s),radius:.27,bodyHeight:1.8,domainId:'town'};
 assert.equal(b.sample(s.east,s.north),null);assert.equal(support.bodyBlockingSurfaces(q).length,1);
 assert.equal(support.bodyBlockingSurfaces({...q,east:q.east+.521}).length,0);
 assert.equal(support.bodyBlockingSurfaces({...q,standH:q.standH+4}).length,0);
 assert.equal(support.bodyBlockingSurfaces({...q,domainId:'sky'}).length,0);release();assert.equal(support.bodyBlockingSurfaces(q).length,0);
});
test('real PlayCanvas null device: grouped fixtures, three-lamp cap, stable update, lease release and revisit',()=>{
 const canvas={id:'street-lamp-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device}),support=new SupportIndex();
 const camera=new Entity('eye');app.root.addChild(camera);const first=originalStreetLamps[0]!;camera.setPosition(first.east,first.glowH,-first.north);
 const doc=Object.getOwnPropertyDescriptor(globalThis,'document'),hc=Object.getOwnPropertyDescriptor(globalThis,'HTMLCanvasElement');
 class FakeCanvas{width=64;height=64;getContext(){return {createRadialGradient(){return {addColorStop(){}}},fillRect(){}};}}
 Object.defineProperty(globalThis,'HTMLCanvasElement',{configurable:true,value:FakeCanvas});Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>new FakeCanvas()}});
 let lamps:ReturnType<typeof createOriginalStreetLamps>|undefined;
 const before=new Set(device.buffers);
 try{
  lamps=createOriginalStreetLamps(app,support,camera);
  lamps.syncMounted(()=>true);let st=lamps.stats();assert.equal(st.mounted,80);assert(st.batches<40);
  const live=new Set(device.buffers);
  const initiallyClear=(east:number,north:number,standH:number)=>!support.bodyBlocked({east,north,standH,supportHeight:standH,radius:.27,domainId:'town'});
  assert.equal(initiallyClear(first.east,first.north,streetLampGround(first)),false,'the pole owns its own body blocker');
  for(let i=0;i<12;i++)lamps.syncMounted(initiallyClear,()=>true);
  assert.equal(lamps.stats().version,st.version,'resident lamps must not rebuild at each scenery tick');
  assert.deepEqual(new Set(device.buffers),live);
  lamps.update({epochMs:1,night:{phase:'night-window'}},true,.25);assert.equal(lamps.stats().lightPool,3);
  for(const l of app.root.findComponents('light'))if(l.entity.name.startsWith('original-street-light-pool:'))assert.equal(l.intensity,62/16,'source inverse-square calibration');
  const glow=app.root.findByName('original-street-glows') as Entity;assert(glow.render);
  const mat=glow.render!.meshInstances[0]!.material as StandardMaterial;assert.equal(mat.opacity,.85);
  lamps.update({epochMs:1,night:{phase:'day'}},true,.25);assert.equal(lamps.stats().lightPool,0);assert.equal(mat.opacity,.18);
  camera.setEulerAngles(0,45,0);lamps.update(undefined,true,.25);assert.deepEqual(new Set(device.buffers),live);
  lamps.syncMounted(()=>false);assert.equal(lamps.stats().mounted,0);assert.equal(support.bodyBlockingSurfaces({east:first.east,north:first.north,standH:streetLampGround(first),radius:.27,domainId:'town'}).length,0);
  lamps.update(undefined,true,.25);assert.equal(lamps.stats().lightPool,0);
  lamps.syncMounted(()=>false,()=>true);assert.equal(lamps.stats().mounted,0,'retention is not new admission');
  lamps.syncMounted((e,n)=>e===first.east&&n===first.north);assert.equal(lamps.stats().mounted,1);
  lamps.destroy();assert.deepEqual(new Set(device.buffers),before);
 }finally{lamps?.destroy();if(doc)Object.defineProperty(globalThis,'document',doc);else Reflect.deleteProperty(globalThis,'document');if(hc)Object.defineProperty(globalThis,'HTMLCanvasElement',hc);else Reflect.deleteProperty(globalThis,'HTMLCanvasElement');app.destroy();}
});
