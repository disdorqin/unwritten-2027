/** D19 actual selected landing kit scene owner; local stage only, never
 * grants a departure. The caller must separately own original ship roots,
 * remove the legacy dock S/V and hold the matching authenticated reservation. */
import {Asset,Entity,type Application} from 'playcanvas';
import type {SupportIndex,SupportSurfaceProvider} from '../physics/support';
import {enToRender,quatToRender} from '../../../shared/world-v4/coordinates';
import {d19LandingProviders,type D19LandingSource} from '../../../shared/world-v4/space/d19-landing-source';
type Transform=Parameters<typeof d19LandingProviders>[2];
const apply=(e:Entity,t:Transform)=>{
 e.setLocalPosition(...enToRender([...t.position]));e.setLocalRotation(...quatToRender([...t.rotation]));e.setLocalScale(t.scale[0],t.scale[2],t.scale[1]);
};
const origin:Transform={position:[274,444,-6],rotation:[0,0,0,1],scale:[1,1,1]};
const names=['port-dock-expedition-revised','d19-expedition-stowed-gear','d19-expedition-folding-ramp'] as const;
export async function prepareD19LandingPresentation(app:Application,support:SupportIndex,source:D19LandingSource,signal?:AbortSignal){
 const parent=new Entity('d19-selected-landing-stage'),assets:Asset[]=[],roots:Entity[]=[],releases:(()=>void)[]=[];
 let mounted=false,retired=false,providers:SupportSurfaceProvider[]=[],height=-1,fold:Transform|undefined;
 const retire=()=>{if(retired)return;retired=true;mounted=false;for(const r of releases.splice(0))r();parent.destroy();for(const a of assets.splice(0)){app.assets.remove(a);a.unload();}};
 try{
  for(const [i,bytes] of [source.deckV,source.gearStowedV,source.rampV].entries()){
   if(signal?.aborted)throw Error('D19 landing preparation superseded');
   // Actual native PlayCanvas container consumes verified exact in-memory bytes.
   // Gear alone is the separately pinned review-derived transformed source GLB.
   const asset=new Asset(names[i]!, 'container',{url:names[i]+'.glb',contents:bytes.slice(0)});
   assets.push(asset);app.assets.add(asset);
   await new Promise<void>((resolve,reject)=>{
    const stop=()=>reject(Error('D19 asset preparation superseded'));
    signal?.addEventListener('abort',stop,{once:true});
    asset.once('load',()=>{signal?.removeEventListener('abort',stop);resolve();});
    asset.once('error',(e:unknown)=>{signal?.removeEventListener('abort',stop);reject(e);});
    app.assets.load(asset);
   });
   if(!asset.resource)throw Error("D19 decoded V unavailable");
   const root=asset.resource.instantiateRenderEntity() as Entity;root.name=names[i]!;
   if(!root.findComponents('render').length)throw Error('D19 actual V root empty');
   parent.addChild(root);roots.push(root);
  }
 }catch(e){retire();throw e;}
 function update(nextHeight:number,nextFold:Transform){
  if(retired||!mounted)return false;
  const stage=d19LandingProviders(source,nextHeight,nextFold);
  if(!fold){
   const inserted:(()=>void)[]=[];
   try{
    for(const p of [...stage.deck,...stage.ship])inserted.push(support.registerSurface(p));
    providers=[...stage.deck,...stage.ship];releases.push(...inserted);
    apply(roots[0]!,origin);apply(roots[1]!,stage.gearTransform);apply(roots[2]!,stage.rampTransform);
   }catch(e){for(const r of inserted)r();throw e;}
  }else{
   // Only moving ship S is replaced; the exact dock S stays registered.
   const prev=d19LandingProviders(source,height,fold),old=providers.slice(2);
   if(!old.every(p=>support.hasRegisteredSurface(p)))throw Error('D19 dynamic support ownership revoked');
   for(const r of releases.splice(2))r();
   const inserted:(()=>void)[]=[];
   try{
    for(const p of stage.ship)inserted.push(support.registerSurface(p));
    apply(roots[1]!,stage.gearTransform);apply(roots[2]!,stage.rampTransform);
    providers=[...providers.slice(0,2),...stage.ship];releases.push(...inserted);
   }catch(e){
    for(const r of inserted)r();
    for(const p of old)releases.push(support.registerSurface(p));
    apply(roots[1]!,prev.gearTransform);apply(roots[2]!,prev.rampTransform);throw e;
   }
  }
  height=nextHeight;fold=nextFold;return true;
 }
 return {roots:Object.freeze([...roots]),
  mount(scene:Entity,nextFold:Transform){
   if(retired||mounted||scene.findByName('port-dock-expedition')||support.hasRegisteredSurfaceId('original-weiyang-d09-expedition.exact-route'))throw Error('D19 legacy dock root still mounted or stage invalid');
   // Actual canonical S registry rejects duplicate old deck IDs atomically.
   mounted=true;try{update(0,nextFold);scene.addChild(parent);}catch(e){retire();throw e;}
  },
  update,readback(){
   if(!mounted||retired||!parent.parent||!fold||!assets.every(a=>a.loaded&&a.resource)||!roots.every(r=>r.parent===parent&&r.enabled)||!providers.every(p=>support.hasRegisteredSurface(p)))return undefined;
   const exact=(e:Entity,t:Transform)=>{
    const p=e.getLocalPosition(),q=e.getLocalRotation(),s=e.getLocalScale(),want=enToRender([...t.position]),rot=quatToRender([...t.rotation]),near=(a:number,b:number)=>Math.abs(a-b)<1e-5;
    return [p.x,p.y,p.z].every((n,i)=>near(n,want[i]!))&&[q.x,q.y,q.z,q.w].every((n,i)=>near(n,rot[i]!))&&[s.x,s.y,s.z].every((n,i)=>near(n,[t.scale[0],t.scale[2],t.scale[1]][i]!));
   };
   const p=d19LandingProviders(source,height,fold);
   if(!exact(roots[0]!,origin)||!exact(roots[1]!,p.gearTransform)||!exact(roots[2]!,p.rampTransform))return;
   return {height,roots:roots.length,activeS:providers.length,gearPin:source.gearStowedSha256};
  },retire};
}

