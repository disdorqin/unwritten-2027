import {Entity,StandardMaterial,type Application,type RenderComponent} from 'playcanvas';
import {summitAssemblyAnchor} from '../../../../tools/voxel-tavern/town-blockout/main-summit-assembly';
import type {leaseOriginalUpperCableDocks} from '../physics/original-upper-cable-docks';
import type {ContainerRegistry,LoadedContainer,LoadKey} from '../assets/registry';
import receipt from './original-upper-dock-visual-pins.json';

type Upper=Parameters<typeof leaseOriginalUpperCableDocks>[1];
type Containers=Pick<ContainerRegistry,'load'|'acquire'|'release'|'disposeInstance'>;
const active=new WeakSet<Upper['ropeway']>();

/** Called by the sole Host when enabling its summit view. Prepare detached
 * visuals first; only then replace the same eight source groups. Does not
 * touch station service, cabin animation, deck support or source clock.
 * Pass the normal app root so positions are world coordinates. */
export async function mountOriginalUpperDockVisuals(app:Application,containers:Containers,upper:Upper,signal?:AbortSignal){
  const r=upper.ropeway,owner=r.group.parent;
  signal?.throwIfAborted();
  if(!upper.ready||!owner||!r.denseTowerMode||active.has(r))throw Error('upper dock visual owner unavailable');
  active.add(r);
  const root=new Entity('original-upper-cable-docks',app);
  const cleanup:(()=>void)[]=[],swap:(()=>void)[]=[],styles:((night:boolean)=>void)[]=[];
  let released=false,committed=false;
  const release=()=>{
    if(released)return;released=true;
    root.enabled=false;
    while(cleanup.length)cleanup.pop()!();
    root.destroy();active.delete(r);
  };
  const tick=()=>{
    if(r.group.parent!==owner){release();return;}
    let visible=true;for(let p:typeof r.group.parent|null=r.group;p;p=p.parent){if(!p.visible){visible=false;break;}}
    root.enabled=visible;
    const next=r.group.userData.night===true;
    if(next!==night){for(const style of styles)style(next);night=next;}
  };
  let night:boolean|undefined;
  try{
    for(const p of receipt.docks){
      const d=r.decks.find(d=>d.station===p.station&&d.cabin===p.cabin);
      if(!d||d.interference||![d.east,d.height,-d.north,d.yaw].every((x,i)=>Math.abs(x-(i===3?p.yaw:p.local[i]))<=1e-8))
        throw Error('fixed dock visual/source pose mismatch '+p.id);
      for(const name of p.sourceNames){
        const src=r.group.getObjectByName(name);
        if(!src||!src.visible)throw Error('fixed dock source not exclusively available: '+name);
        swap.push(()=>{src.visible=false;});cleanup.push(()=>{if(committed)src.visible=true;});
      }
      const pin={uri:p.uri,bytes:p.bytes,sha256:p.sha256,kind:'V'};
      const key:LoadKey={assetId:'original-upper-dock/'+p.id,uri:p.uri,contentHash:p.sha256,byteLength:p.bytes,verifiedPins:[pin]};
      const entry:LoadedContainer=await containers.load(key,{signal});
      signal?.throwIfAborted();
      if(r.group.parent!==owner||!containers.acquire(key))throw Error('dock source/container retired while preparing');
      cleanup.push(()=>{containers.release(key);});
      const entity=entry.instantiate(p.id);
      cleanup.push(()=>{containers.disposeInstance(entry,entity);});
      entity.setLocalPosition(p.local[0]+summitAssemblyAnchor.east,p.local[1],p.local[2]-summitAssemblyAnchor.north);
      entity.setLocalEulerAngles(0,p.yaw*180/Math.PI,0);
      const copies=new Map<StandardMaterial,StandardMaterial>();
      const seen=new Set<string>();
      for(const renderer of entity.findComponents('render') as RenderComponent[])for(const mesh of renderer.meshInstances){
        const original=mesh.material;
        if(!(original instanceof StandardMaterial))throw Error('unexpected dock material');
        if(!copies.has(original)){
          const slot=p.materials.find(s=>s.name===original.name);
          if(!slot)throw Error('unknown original dock material '+original.name);
          const mat=original.clone();copies.set(original,mat);seen.add(slot.name);
          cleanup.push(()=>mat.destroy());
          styles.push(isNight=>{
            const [r,g,b]=isNight?slot.night:slot.day;
            (slot.unlit?mat.emissive:mat.diffuse).set(r,g,b).gamma();mat.update();
          });
        }
        mesh.material=copies.get(original)!;
      }
      if(seen.size!==p.materials.length)throw Error('incomplete dock material closure '+p.id);
      root.addChild(entity);
    }
    signal?.throwIfAborted();
    if(r.group.parent!==owner)throw Error('upper dock source retired before handoff');
    tick();app.root.addChild(root);
    for(const hide of swap)hide();committed=true;
    app.on('update',tick);cleanup.push(()=>app.off('update',tick));
    signal?.addEventListener('abort',release,{once:true});cleanup.push(()=>signal?.removeEventListener('abort',release));
    return {root,release};
  }catch(error){release();throw error;}
}
