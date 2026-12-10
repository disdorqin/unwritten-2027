import {originalTourPeer} from '../../shared/world-v4/original-tour-peer.js';
type Seat=Readonly<{east:number;north:number;height:number;yaw:number}>;
type Session={resume():boolean;board():boolean;exit():boolean;owns():boolean;seat():Seat|undefined};
export function originalTourPresence(s:Session,p:{revision():number;ticket():string|undefined;allowed():boolean;now():number;send:(packet:unknown)=>void;land:()=>void;present?:(seat:Seat|undefined)=>void}){
 let sequence=0,closed=false,last=-Infinity,rev=p.revision();
 const game=originalTourPeer({revision:p.revision,allowed:p.allowed,board:()=>s.board(),exit:()=>{
   if(!s.exit())return false;p.land();return true;
 }});
 function active(){return !closed&&p.revision()===rev}
 function publish(force=false){if(!active())return false;const ms=p.now();
   if(!Number.isSafeInteger(ms)||ms<last||!force&&ms-last<100)return false;
   const seat=s.seat(),id=p.ticket();
   if(!!seat!==!!id||seat&&(!s.owns()||![seat.east,seat.north,seat.height,seat.yaw].every(Number.isFinite)))return false;
   if(!force&&!seat)return false;last=ms;
   p.present?.(seat);
   p.send({type:'tour-rail-runtime',revision:rev,sequence:++sequence,serverMs:ms,rideId:id??null,seat:seat??null});return true;
 }
 return {
   resume(){if(!active()||!p.ticket()||!s.resume())return false;publish(true);return true;},
   event(raw:unknown){
    if(!active()||!raw||typeof raw!=='object')return false;
    const {type,...m}=raw as Record<string,unknown>;if(type!=='event'||m.kind!=='tour-rail-action')return false;
    const r=game(m);if(r){p.send({type:'tour-rail-result',...r});publish(true);}return true;
   },
   tick:()=>publish(),close(){closed=true},
 };
}
