import {Application,NullGraphicsDevice} from 'playcanvas';
import {ContainerRegistry} from '../../src/client/engine/assets/registry';
import {originalUpperCabinKey,bindOriginalUpperCabin} from '../../src/client/engine/world/original-upper-cabin-visuals';
import {summitCableSpec} from '../../tools/voxel-tavern/town-blockout/main-summit-cable';
export async function testCabins(){
 const canvas=document.createElement('canvas'),app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),reg=new ContainerRegistry(app,0);
 const check=(v,m)=>{if(!v)throw Error(m)},counts=[];
 try{for(const cabin of [0,1]){
   const key=originalUpperCabinKey(cabin),asset=await reg.load(key);check(reg.acquire(key),'cannot acquire cabin');
   const e=asset.instantiate('rider');app.root.addChild(e);
   const b=bindOriginalUpperCabin(e,cabin),door=e.findByName('original-upper-cabin-door'),meshes=e.findComponents('render').flatMap(x=>x.meshInstances);
   check(!e.enabled&&door&&meshes.some(x=>Math.abs(x.material.opacity-.64)<.0001),'incomplete cabin');
   for(const doorOpen of [true,false]){
     b.present({cabin,east:301,north:690,height:348,heading:.3,doorOpen},doorOpen);
     const p=e.getPosition();check(e.enabled&&p.x===301&&p.z===-690&&Math.abs(p.y-348-summitCableSpec.cabinFloorBelowRope)<.0001&&Math.abs(door.getLocalPosition().z-(doorOpen?1.05:0))<.0001,'world pose or door');}
   b.present(undefined);check(!e.enabled,'stale cabin');b.release();b.release();
   reg.disposeInstance(asset,e);reg.release(key);counts.push(meshes.length);
 }check(reg.residencyDiagnostics.leaseReferences===0,'leaked cabin lease');return counts;}finally{app.destroy();}
}
