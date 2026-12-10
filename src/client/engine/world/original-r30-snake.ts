import type {Entity} from 'playcanvas';
import type {ContainerRegistry} from '../assets/registry';
import {originalSnakePose,originalSnakeVisual} from '../../../shared/original-workface-pins';
export const originalSnakeSpawns={'mine1/90-D-01/1':[12.7874,166.9616],
 'mine1/90-D-02/1':[11.0659,155.8784],'mine1/90-D-03/1':[15.0960,177.9211]} as const;
export type OriginalSnakeId=keyof typeof originalSnakeSpawns;
export const originalSnakeIds=Object.keys(originalSnakeSpawns) as OriginalSnakeId[];
const phases=new Set(['rest','peek','chase','orbit','windup','recover','retreat','rebuild','defeated']);
const rec=(v:unknown):v is Record<string,any>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export type SnakeView={id:OriginalSnakeId;east:number;north:number;phase:string;hits:number;pickaxe:boolean};
export function readOriginalSnake(raw:unknown,id:OriginalSnakeId=originalSnakeIds[0]):SnakeView|undefined{
 if(!rec(raw)||!rec(raw.encounters)||!Array.isArray(raw.encounters.actors))return;
 const picks=raw.encounters.actors.filter(a=>rec(a)&&a.id===id),a=picks[0];
 if(picks.length!==1||a.species!=='rock-snake'||!phases.has(a.phase)||!rec(a.at)||!Number.isFinite(a.at.east)||!Number.isFinite(a.at.north)||
 !Number.isSafeInteger(a.remainingHits)||a.remainingHits<0||a.remainingHits>1||(a.phase==='defeated')!==(a.remainingHits===0)||Math.hypot(a.at.east-originalSnakeSpawns[id][0],a.at.north-originalSnakeSpawns[id][1])>18.5)return;
 return {id,east:a.at.east,north:a.at.north,phase:a.phase,hits:a.remainingHits,pickaxe:raw.held==='pickaxe'};
}
type PoseRow=[string,[number,number,number],[number,number,number,number],[number,number,number],boolean];
const key={assetId:'original-mine-shared-snake',uri:originalSnakeVisual.uri,contentHash:originalSnakeVisual.sha256,byteLength:originalSnakeVisual.bytes,verifiedPins:[originalSnakeVisual]};
let posePromise:Promise<Record<string,PoseRow[]>>|undefined;
function poseTable(){return posePromise??=(async()=>{
 const req=await fetch(originalSnakePose.uri+'?v='+originalSnakePose.sha256);if(!req.ok)throw Error('original snake poses unavailable');
 const bytes=await req.arrayBuffer(),hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
 if(bytes.byteLength!==originalSnakePose.bytes||hash!==originalSnakePose.sha256)throw Error('original snake poses lack exact bytes');
 const data=JSON.parse(new TextDecoder().decode(bytes));if(data.schemaVersion!==1||data.kind!=='original-r30-snake'||data.asset.sha256!==originalSnakeVisual.sha256)throw Error('original snake asset mismatch');
 return data.frames as Record<string,PoseRow[]>;})().catch(e=>{posePromise=undefined;throw e;});}
export function createOriginalSnakeArt(id:OriginalSnakeId,root:Entity,pool:Pick<ContainerRegistry,'load'|'acquire'|'release'|'disposeInstance'>,warn:(e:unknown)=>void){
 let active:AbortController|undefined,release:(()=>void)|undefined,entity:Entity|undefined,poses:Record<string,PoseRow[]>|undefined,want=false,nextTry=0,phase='',old:SnakeView|undefined;
 function show(s:SnakeView|undefined,h?:number){
  want=!!s&&s.hits>0&&h!==undefined;
  if(!want){old=undefined;active?.abort();active=undefined;if(entity)entity.enabled=false;return;}
  if(!entity&&!active&&performance.now()>=nextTry){
   const a=new AbortController();active=a;
   void Promise.all([pool.load(key,{signal:a.signal}),poseTable()]).then(([entry,frames])=>{
    if(a.signal.aborted||!want)return;if(!pool.acquire(key))throw Error('missing snake container');
    release=()=>{if(entity)pool.disposeInstance(entry,entity);pool.release(key);};
    entity=entry.instantiate(id);entity.enabled=false;root.addChild(entity);poses=frames;
   }).catch(e=>{if(!a.signal.aborted){release?.();release=undefined;entity=undefined;nextTry=performance.now()+5000;warn(e);}}).finally(()=>{if(active===a)active=undefined;});
  }
  if(!entity||!s||h===undefined||!poses?.[s.phase])return;
  entity.enabled=true;entity.setPosition(s.east,h,-s.north);
  if(old&&Math.hypot(old.east-s.east,old.north-s.north)>.01)entity.setEulerAngles(0,Math.atan2(old.east-s.east,s.north-old.north)*180/Math.PI,0);
  old=s;if(phase===s.phase)return;
  for(const [name,p,q,k,visible]of poses[s.phase]!){const o=entity.findByName(name) as Entity|undefined;if(o){o.setLocalPosition(...p);o.setLocalRotation(...q);o.setLocalScale(...k);o.enabled=visible;}}
  phase=s.phase;
 }
 return {show,visible:()=>!!entity?.enabled&&phase!=='',dispose(){show(undefined);release?.();release=undefined;entity=undefined;}};
}
