import type {Entity} from 'playcanvas';
import type {ContainerRegistry,LoadKey} from '../assets/registry';

export const originalFarCableTowerPin={
  uri:'/models/world-v4/legacy/original-front-cable-far.glb',
  sha256:'94bfd70f38ad6d8e120cfaf3810ae301893af761d19b73653fc0aab9859c320d',
  bytes:60128,kind:'V',
} as const;
const key:LoadKey={assetId:'original-front-cable-far',uri:originalFarCableTowerPin.uri,
  contentHash:originalFarCableTowerPin.sha256,byteLength:originalFarCableTowerPin.bytes,
  verifiedPins:[originalFarCableTowerPin]};
type Pool=Pick<ContainerRegistry,'load'|'acquire'|'release'|'disposeInstance'>;
/** The caller controls old-world horizon eligibility. This V-only lease never
 * publishes ground, contains no cabin, and cannot gate startup/traversal. */
export function createOriginalFarCableTowers(world:Entity,pool:Pool,error:(e:unknown)=>void,now=()=>performance.now()){
  let pending:AbortController|undefined,release:(()=>void)|undefined,retryAt=0,disposed=false;
  const clear=()=>{
    pending?.abort();pending=undefined;retryAt=0;
    const old=release;release=undefined;old?.();
  };
  return {
    update(active:boolean){
      if(disposed)return;
      if(!active){clear();return;}
      if(pending||release||now()<retryAt)return;
      const task=new AbortController();pending=task;
      void pool.load(key,{signal:task.signal}).then(entry=>{
        if(task.signal.aborted||pending!==task)return;
        if(!pool.acquire(key))throw Error('verified far cable towers no longer resident');
        let entity:Entity|undefined;
        release=()=>{
          try{if(entity)pool.disposeInstance(entry,entity);}
          finally{pool.release(key);}
        };
        entity=entry.instantiate(key.assetId);
        entity.name=key.assetId;
        world.addChild(entity);
      }).catch(e=>{
        if(task.signal.aborted||pending!==task)return;
        const old=release;release=undefined;old?.();
        retryAt=now()+5000;error(e);
      }).finally(()=>{if(pending===task)pending=undefined;});
    },
    dispose(){if(disposed)return;disposed=true;clear();},
  };
}
