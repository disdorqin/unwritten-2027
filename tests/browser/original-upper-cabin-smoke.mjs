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

/** Same two-slot visual owner as the ordinary HUD, but not a normal-spawn tour. */
export async function testStationScene(){
 const {createCableSceneVisual}=await import('../../src/client/engine/world/occupied-upper-cabin');
 const canvas=document.createElement('canvas'),app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),reg=new ContainerRegistry(app,0);
 const errors=[],host=createCableSceneVisual(app.root,reg,e=>errors.push(String(e)));
 const wait=async f=>{const end=performance.now()+8000;while(!f()){if(errors[0])throw Error(errors[0]);if(performance.now()>end)throw Error('station entities did not load');await new Promise(r=>setTimeout(r,20));}};
 const renderers=()=>app.root.children.filter(e=>e.enabled&&e.findComponents('render').length);
 const scene=line=>({line,epoch:10,cabins:[0,1].map(cabin=>({cabin,east:300+cabin*4,north:685,height:line===1?38:347,...(line===2?{carView:{heading:.4,doorOpen:!cabin}}:{})}))});
 const rows=[];
 try{for(const line of [1,2]){
  host.update(undefined,scene(line),false);await wait(()=>renderers().length===2);
  const entities=renderers().sort((a,b)=>a.getPosition().x-b.getPosition().x);
  for(let i=0;i<2;i++){
   const e=entities[i],p=e.getPosition(),d=e.findByName('original-upper-cabin-door'),meshes=e.findComponents('render').flatMap(r=>r.meshInstances);
   if(p.x!==300+4*i||p.z!==-685||Math.abs(p.y-(line===1?38:347+summitCableSpec.cabinFloorBelowRope))>.001||!meshes.length)throw Error('wrong source/ENH/mesh');
   if(line===1?(!!d||meshes.length!==1):(!d||Math.abs(d.getLocalPosition().z-(i===0?1.05:0))>.001))throw Error('shared or incorrect cabin geometry');
   rows.push({line,cabin:i,meshes:meshes.length,world:[p.x,p.y,p.z]});
  }
 }
 host.clear();if(renderers().length||reg.residencyDiagnostics.leaseReferences)throw Error('stale station cabin after retirement');
 return rows;
 }finally{host.clear();app.destroy();}
}
