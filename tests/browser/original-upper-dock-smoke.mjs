/** Browser-only. Use the shipping PlayCanvas ContainerRegistry/GLB parser
 * with a null graphics backend: decode/lifecycle proof, not rendered FPS. */
import {Application,NullGraphicsDevice} from 'playcanvas';
import {Group} from 'three';
import {createTownD2R30Ropeway} from '../../tools/voxel-tavern/town-blockout/town-d2-r30-ropeway';
import {ContainerRegistry} from '../../src/client/engine/assets/registry';
import {mountOriginalUpperDockVisuals} from '../../src/client/engine/world/original-upper-dock-visuals';
import receipt from '../../src/client/engine/world/original-upper-dock-visual-pins.json';
export async function run(){
 const assert=(v,m)=>{if(!v)throw Error(m);},canvas=document.createElement('canvas');
 const app=new Application(canvas,{graphicsDevice:new NullGraphicsDevice(canvas)}),registry=new ContainerRegistry(app,0);
 const owner=new Group(),r=createTownD2R30Ropeway({arrivalHeight:347,controlPointSupports:false});
 owner.add(r.group);const upper={ready:true,ropeway:r};
 const parts=receipt.docks.flatMap(d=>d.sourceNames.map(n=>r.group.getObjectByName(n)));
 const allVisible=()=>parts.every(p=>p.visible),allHidden=()=>parts.every(p=>!p.visible);
 try{
   let calls=0;
   const fail={load:(...a)=>++calls===3?Promise.reject(Error('injected third GLB failure')):registry.load(...a),
     acquire:registry.acquire.bind(registry),release:registry.release.bind(registry),disposeInstance:registry.disposeInstance.bind(registry)};
   let failed;try{await mountOriginalUpperDockVisuals(app,fail,upper);}catch(e){failed=e.message;}
   assert(failed==='injected third GLB failure','failure injection did not reach third GLB: '+failed);
   assert(allVisible()&&registry.residencyDiagnostics.leaseReferences===0,'failed handoff disturbed original');
   const ac=new AbortController(),{root,release}=await mountOriginalUpperDockVisuals(app,registry,upper,ac.signal);
   assert(allHidden()&&root.children.length===4,'not one exclusive set of four docks');
   let materialChecks=0,meshes=0;
   for(const night of [false,true,false]){
     r.setNight(night);app.fire('update',0);
     root.children.forEach((entity,i)=>{
       const d=receipt.docks[i],at=entity.getPosition();
       assert(Math.abs(at.y-d.local[1])<1e-6&&Math.abs(at.x-d.local[0]-300)<.0001&&Math.abs(at.z-d.local[2]+676)<.0001,'dock pose');
       const seen=new Set();
       for(const c of entity.findComponents('render'))for(const mesh of c.meshInstances){
         const m=mesh.material,s=d.materials.find(s=>s.name===m.name);assert(s,'missing decoded material '+m.name);
         const rgb=s.unlit?m.emissive:m.diffuse,linear=rgb.clone().linear().toArray();
         assert((night?s.night:s.day).every((k,j)=>Math.abs(k-linear[j])<.0001),'day/night '+m.name);
         seen.add(s.name);materialChecks++;if(!night)meshes++;
       }
       assert(seen.size===d.materials.length,'surface lost');
     });
   }
   owner.visible=false;app.fire('update',0);assert(!root.enabled,'hidden owner was still rendered');
   owner.visible=true;app.fire('update',0);assert(root.enabled,'visible owner did not recover');
   ac.abort();release();assert(allVisible()&&!app.root.findByName('original-upper-cable-docks'),'source was not restored');
   assert(registry.residencyDiagnostics.leaseReferences===0&&registry.residencyDiagnostics.liveInstances===0,'container leak '+JSON.stringify(registry.residencyDiagnostics));
   return {backend:'NullGraphicsDevice',docks:4,renderMeshes:meshes/2,materialChecks,oldSourceRestored:true};
 }finally{r.dispose();app.destroy();}
}
