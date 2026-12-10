import {createWorkshopAim} from '../shared/crater-workshop-aim.js';
type Aim=ReturnType<typeof createWorkshopAim>;
type Pose=Parameters<Aim['aimControl']>[0]&{heading:number;pitch:number;eyeHeight:number};
type Intent=
 | {kind:'pump-bellows'|'weigh-carried-lump'|'pull-track-switch'}
 | {kind:'turn-dial';index:0|1|2;direction:-1|1}
 | {kind:'sort-carried-lump';bin:'stardust'|'scrap'|'rubble'};
type Accepted={domain:string;revision:string;at:number;grounded:boolean;pose:Pose};
type Request={revision:string;reverse?:boolean};
/** Transport resolves peer and accepted pose server-side. Only a compare-and-apply
 * on the existing authoritative state can return success. The client never chooses
 * a control, item, player, day, world coordinates or elapsed hold time. */
export function createCraterWorkshopRequest<T>(aim:Aim, host:{
 now():number;accepted(peer:T):Accepted|undefined;
 applyIfCurrent(peer:T,revision:string,intent:Intent):boolean;
}){
 return (peer:T,request:Request):boolean=>{
  const frame=host.accepted(peer),now=host.now();
  if(!frame||!request||!frame.revision||request.revision!==frame.revision||frame.domain!=='west'||frame.grounded!==true||
     !Number.isFinite(now)||!Number.isFinite(frame.at)||frame.at>now||now-frame.at>1000||
     !frame.pose||frame.pose.eyeHeight<.5||frame.pose.eyeHeight>2.2||
     (request.reverse!==undefined&&typeof request.reverse!=='boolean'))return false;
  const p=frame.pose,t=aim.aimControl(p,p.heading,p.pitch,p.eyeHeight);
  if(!t||(request.reverse&&t.station!=='calibration'))return false;
  const bins=['stardust','scrap','rubble'] as const;
  let intent:Intent;
  switch(t.station){
   case 'calibration':if(t.index===undefined)return false;intent={kind:'turn-dial',index:t.index,direction:request.reverse?-1:1};break;
   case 'sorting':if(t.index===undefined)return false;intent={kind:'sort-carried-lump',bin:bins[t.index]};break;
   case 'weighing':intent={kind:'weigh-carried-lump'};break;
   case 'turnout':intent={kind:'pull-track-switch'};break;
   case 'bellows':intent={kind:'pump-bellows'};break;
   default:return false;
  }
  return host.applyIfCurrent(peer,frame.revision,intent);
 };
}
