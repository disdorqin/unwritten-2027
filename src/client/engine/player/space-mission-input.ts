import type {SpaceMissionPilot} from '../../../presence/mounted-space-mission';
import type {SpaceMissionPresentation} from '../network/space-mission-bridge';

type MissionOwner=Pick<SpaceMissionPresentation,'domainId'|'domainRevision'|'missionId'|'shipId'|'generation'|'departureEventId'|'outcome'>;
export type SpaceMissionSceneLease=Readonly<Omit<MissionOwner,'outcome'>&{ready:()=>boolean}>;
const identity=(o:Omit<MissionOwner,'outcome'>)=>JSON.stringify([o.domainId,o.domainRevision,o.missionId,o.shipId,o.generation,o.departureEventId]);
export const isSpaceMissionKey=(code:string)=>/^(Key[ADWSRFZX]|Arrow(Up|Down|Left|Right)|Space)$/.test(code);
/** A network owner alone does not authorize blind flight. A live host-owned,
 * identity-matched mission scene lease is also mandatory. */
export function spaceMissionSceneReady(owner:MissionOwner|undefined,lease:SpaceMissionSceneLease|undefined){
 return !!owner&&owner.outcome==='active'&&!!lease&&identity(owner)===identity(lease)&&lease.ready();
}
/** Input only; never moves the local walker, simulates combat, claims a
 * departure or grants a reward. Server bridge limits wire transmission. */
export function createSpaceMissionInput(port:{
 owner:()=>MissionOwner|undefined;
 scene:()=>SpaceMissionSceneLease|undefined;
 allowed:()=>boolean;
 send:(pilot:SpaceMissionPilot)=>boolean;
 release:()=>boolean;
}){
 const held=new Set<string>();
 let armedIdentity:string|undefined;
 const disarm=()=>{
  const owner=port.owner(),previous=armedIdentity;
  armedIdentity=undefined;held.clear();
  // Never release the new owner after a mission/generation change. A stale
  // old owner's server-side control lease independently expires in 300 ms.
  if(previous!==undefined&&owner&&identity(owner)===previous)port.release();
 };
 function sync(){
  const owner=port.owner();
  const ready=port.allowed()&&spaceMissionSceneReady(owner,port.scene());
  if(!ready||!owner||armedIdentity!==undefined&&armedIdentity!==identity(owner))disarm();
  return ready?owner:undefined;
 }
 function arm(){
  const owner=sync();if(!owner)return false;
  if(armedIdentity!==identity(owner)){held.clear();armedIdentity=identity(owner);}
  return true;
 }
 function keyDown(code:string,repeat=false){
  if(repeat||!isSpaceMissionKey(code)||!arm())return false;
  held.add(code);return true;
 }
 function keyUp(code:string){return held.delete(code);}
 const axis=(positive:string,negative:string)=>Number(held.has(positive))-Number(held.has(negative));
 function update(){
  if(!sync()||armedIdentity===undefined)return false;
  return port.send({move:{x:axis('KeyD','KeyA'),y:axis('KeyR','KeyF'),z:axis('KeyW','KeyS')},
   turn:{x:axis('ArrowUp','ArrowDown'),y:axis('ArrowLeft','ArrowRight'),z:axis('KeyZ','KeyX')},fire:held.has('Space')});
 }
 return Object.freeze({sync,arm,keyDown,keyUp,update,disarm,armed:()=>armedIdentity!==undefined});
}
export function spaceMissionHud(locked:boolean,owner:SpaceMissionPresentation|undefined,ready:boolean,armed:boolean){
 if(!locked)return undefined;
 if(!owner)return '宇宙任务 · 等待权威同步（移动保持锁定）';
 const player=owner.actors.find(a=>a.id==='player');
 const phase=owner.outcome==='victory'?'任务胜利 · 等待服务端结算':owner.outcome==='defeat'?'任务失败 · 等待服务端处置':!ready?'真实战斗场景尚未就绪 · 控制锁定':armed?'操控已启用':'点击场景启用操控';
 return `第 ${owner.wave}/3 波 · 船体 ${Math.ceil(player?.hull??0)} · 护盾 ${Math.ceil(player?.shield??0)} · 燃料 ${Math.floor(owner.fuel)}\n${phase}`;
}
