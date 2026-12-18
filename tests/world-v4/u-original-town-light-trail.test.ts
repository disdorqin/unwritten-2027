import assert from 'node:assert/strict';
import {test} from 'node:test';
import {Scene,InstancedMesh,Matrix4,Color} from 'three';
import {Application,NullGraphicsDevice} from 'playcanvas';
import {createTownLights} from '../../tools/voxel-tavern/town-blockout/town-lights';
import {trailStations,trailPieces,trailMeshData,trailLightColors,trailPresentation,trailObstacle,readTrailProgress,createOriginalTownLightTrail} from '../../src/client/engine/world/original-town-light-trail';
import {SupportIndex} from '../../src/client/engine/physics/support';

test('all 105 native town light trail cubes preserve actual original builder transforms and linear colors',()=>{
 const old=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=> '[]',setItem:()=>{}}});
 const scene=new Scene(),heightAt=(e:number,n:number)=>12+e/1000+n/2000;
 try{
  const source=createTownLights({scene,announce:()=>{},face:()=>{}} as never,{heightAt} as never);
  source.setDusk(false);source.setNightLevel(0);
  const mesh=scene.getObjectByName('Town light trail') as InstancedMesh;
  assert.equal(mesh.count,105);
  const m=new Matrix4(),c=new Color();
  const near=(a:number,b:number)=>assert.ok(Math.abs(a-b)<.00004,`${a} != ${b}`);
  for(let i=0;i<trailStations.length;i++){
   const s=trailStations[i]!,pieces=trailPieces(s,heightAt(s.fixture[0]!,s.fixture[1]!));
   assert.equal(pieces.length,15);
   const data=trailMeshData(pieces);assert.equal(data.indices.length,15*36);assert.equal(data.positions.length,15*24*3);
   for(let j=0;j<15;j++){
    mesh.getMatrixAt(i*15+j,m);mesh.getColorAt(i*15+j,c);const p=pieces[j]!;
    p.center.forEach((v,k)=>near(v,m.elements[12+k]!));p.size.forEach((v,k)=>near(v,m.elements[k*5]!));
    p.color.forEach((v,k)=>near(v,[c.r,c.g,c.b][k]!));
   }
  }
  for(const level of [0,.25,.5,.75,1]){
   source.setDusk(level>0);source.setNightLevel(level);
   for(let i=0;i<trailStations.length;i++){
    const cols=trailLightColors(trailStations[i]!,false,level);
    for(let j=0;j<3;j++){mesh.getColorAt(i*15+5+j,c);cols[j]!.forEach((v,k)=>near(v,[c.r,c.g,c.b][k]!));}
   }
  }
  source.setDusk(false);source.setNightLevel(1);
  for(const band of [-1,0,1,2,3]){
   source.setCeremonyBand(band);source.setCeremonyDim(.6);
   for(let i=0;i<trailStations.length;i++){
    const s=trailStations[i]!;
    const cols=trailLightColors(s,false,1,band,.6,true);
    for(let j=0;j<3;j++){mesh.getColorAt(i*15+5+j,c);cols[j]!.forEach((v,k)=>near(v,[c.r,c.g,c.b][k]!));}
   }
  }
 }finally{if(old)Object.defineProperty(globalThis,'localStorage',old);else Reflect.deleteProperty(globalThis,'localStorage');}
});
test('original light blockers cannot grant ground and release with their visual lease',()=>{
 const index=new SupportIndex(),s=trailStations[0],p=trailObstacle(s,12),release=index.registerSurface(p);
 const [east,north]=s.fixture;
 assert.equal(index.bodyBlockingSurfaces({east,north,standH:12,radius:.27,domainId:'town'}).length,1);
 assert.equal(index.bodyBlockingSurfaces({east:east+.551,north,standH:12,radius:.27,domainId:'town'}).length,0);
 assert.equal(index.bodyBlockingSurfaces({east,north,standH:12,radius:.27,domainId:'west'}).length,0);
 assert.equal(p.sample(east,north),null);release();release();
 assert.equal(index.bodyBlockingSurfaces({east,north,standH:12,radius:.27,domainId:'town'}).length,0);
});
test('original local progress accepts only seven source IDs and does not invent server grants',()=>{
 assert.deepEqual(readTrailProgress({getItem:()=>JSON.stringify(['forest','invalid','plaza','forest'])}),['plaza','forest']);
 assert.deepEqual(readTrailProgress({getItem:()=>'{'}),[]);
 const dawn=Date.UTC(2026,11,11);assert.equal(trailPresentation(dawn+180000,dawn).level,0);
 assert.ok(trailPresentation(dawn+540000,dawn).level>.9);
 assert.equal(trailPresentation(dawn,undefined).level,0);
});

test('original trail lamp never releases itself by blocking its own ground',()=>{
 const canvas={id:'town-trail-residency',width:64,height:64,style:{},
  addEventListener:()=>{},removeEventListener:()=>{},
  getBoundingClientRect:()=>({width:64,height:64,left:0,top:0})} as unknown as HTMLCanvasElement;
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)});
 const index=new SupportIndex(),s=trailStations[0],[east,north]=s.fixture;
 const trail=createOriginalTownLightTrail(app,index,()=>12);
 let terrain=true;
 const retain=(e:number,n:number)=>terrain&&e===east&&n===north;
 const query={east,north,standH:12,supportHeight:12,radius:.27,domainId:'town'};
 const initial=(e:number,n:number)=>retain(e,n)&&!index.bodyBlocked(query);
 const site=()=>app.root.findByName('original-town-light-trail:plaza');
 try{
  const unrelated=index.registerSurface({...trailObstacle(s,12),id:'other-blocker'});
  trail.syncMounted(initial,retain);
  assert.equal(site()===null,true,'initial mount still requires a clear site');unrelated();
  trail.syncMounted(initial,retain);
  const visual=site();assert.ok(visual);
  for(let i=0;i<15;i++){
   assert.equal(index.bodyBlocked(query),true,'authoritative lamp remains an obstacle');
   trail.syncMounted(initial,retain);
   assert.equal(site()===visual,true,'own body exclusion is not a residency loss');
  }
  terrain=false;trail.syncMounted(initial,retain);
  assert.equal(site()===null,true);assert.equal(index.bodyBlocked(query),false);
 }finally{trail.destroy();app.destroy();}
});
