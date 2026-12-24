import type {Entity} from 'playcanvas';
import type {ContainerRegistry,LoadKey} from '../assets/registry';

export type PinnedHorizonPool=Pick<ContainerRegistry,'load'|'acquire'|'release'|'disposeInstance'>;
/** Independent read-only scene visual. Loading can never gate traversal. */
export function createPinnedHorizonVisual(world:Entity,pool:PinnedHorizonPool,key:LoadKey,error:(e:unknown)=>void,now=()=>performance.now(),prepare?:(entity:Entity)=>void){
  let pending:AbortController|undefined,release:(()=>void)|undefined,retryAt=0,disposed=false,shown=false;
  let mounted:Entity|undefined;
  const clear=()=>{
    pending?.abort();pending=undefined;retryAt=0;
    const old=release;release=undefined;mounted=undefined;old?.();
  };
  return {
    isReady:()=>mounted!==undefined,
    update(active:boolean,visible=active){
      if(disposed)return;
      if(!active){clear();return;}
      shown=visible;
      if(mounted){if(mounted.enabled!==shown)mounted.enabled=shown;return;}
      if(pending||now()<retryAt)return;
      const task=new AbortController();pending=task;
      void pool.load(key,{signal:task.signal}).then(entry=>{
        if(task.signal.aborted||pending!==task)return;
        if(!pool.acquire(key))throw Error('verified horizon visual no longer resident');
        let entity:Entity|undefined;
        release=()=>{
          try{if(entity)pool.disposeInstance(entry,entity);}
          finally{pool.release(key);}
        };
        entity=entry.instantiate(key.assetId);
        entity.name=key.assetId;
        entity.enabled=shown;
        prepare?.(entity);
        world.addChild(entity);
        mounted=entity;
      }).catch(e=>{
        if(task.signal.aborted||pending!==task)return;
        const old=release;release=undefined;old?.();
        retryAt=now()+5000;error(e);
      }).finally(()=>{if(pending===task)pending=undefined;});
    },
    dispose(){if(disposed)return;disposed=true;clear();},
  };
}
