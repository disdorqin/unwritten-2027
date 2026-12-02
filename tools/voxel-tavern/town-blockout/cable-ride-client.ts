import {
  isCableRideLanding, isCableRideSnapshot,
  type CableRideAction, type CableRideCabin, type CableRideLine,
  type CableRideRequest, type CableRideResult, type CableRideSnapshot,
} from '../../../src/shared/cable-ride';

type Reply = CableRideResult | Readonly<{kind:'unavailable';requestId:string}>;
type Pending = { action:CableRideAction; line:CableRideLine; cabin:CableRideCabin; timer:ReturnType<typeof setTimeout>; resolve:(reply:Reply)=>void };
const requestId=()=>`cable:${Date.now().toString(36)}:${Math.random().toString(36).slice(2,12)}`;

/** Correlates client intent with the single Presence server authority. It never
 * synthesizes a ride, position, landing, or permission from local state. */
export function createCableRideClient(send:(message:CableRideRequest)=>void, timeoutMs=6_000){
  if(!Number.isFinite(timeoutMs)||timeoutMs<250||timeoutMs>30_000)throw new RangeError('Invalid cable ride request timeout.');
  const pending=new Map<string,Pending>();
  let supported=false, connected=false, snapshot:CableRideSnapshot|undefined;
  let onSnapshot:((value:CableRideSnapshot|undefined,supported:boolean,connected:boolean)=>void)|undefined;
  function publish(){onSnapshot?.(snapshot,supported,connected);}
  function request(action:CableRideAction,line:CableRideLine,cabin:CableRideCabin):Promise<Reply>{
    if(!supported)return Promise.resolve({kind:'unavailable',requestId:''});
    if((action!=='board'&&action!=='exit')||(line!==1&&line!==2)||(cabin!==0&&cabin!==1))return Promise.resolve({kind:'unavailable',requestId:''});
    const id=requestId();
    return new Promise(resolve=>{
      const timer=setTimeout(()=>{pending.delete(id);resolve({kind:'unavailable',requestId:id});},timeoutMs);
      pending.set(id,{action,line,cabin,timer,resolve});
      try{send({type:'event',kind:'cable-ride-request',requestId:id,action,line,cabin});}
      catch{clearTimeout(timer);pending.delete(id);resolve({kind:'unavailable',requestId:id});}
    });
  }
  function receive(value:unknown){
    if(!value||typeof value!=='object'||Array.isArray(value))return false;
    const message=value as Partial<CableRideResult>;
    if(message.type!=='cable-ride-result'||typeof message.requestId!=='string')return false;
    const p=pending.get(message.requestId);if(!p)return true;
    if(message.action!==p.action||message.line!==p.line||message.cabin!==p.cabin||
       (message.kind!=='accepted'&&message.kind!=='rejected')||
       (message.ride!==null&&!isCableRideSnapshot(message.ride))||
       (message.landing!==undefined&&!isCableRideLanding(message.landing)))return true;
    const result=message as CableRideResult;
    if(result.kind==='accepted'&&((p.action==='board'&&(!result.ride||result.ride.line!==p.line||result.ride.cabin!==p.cabin||result.landing!==undefined))||
       (p.action==='exit'&&(result.ride!==null||!isCableRideLanding(result.landing)))))return true;
    clearTimeout(p.timer);pending.delete(message.requestId);
    if(result.kind==='accepted')snapshot=result.ride??undefined;
    publish();p.resolve(result);return true;
  }
  function resume(serverSupported:boolean,value:unknown){
    connected=true;
    supported=serverSupported===true;
    snapshot=supported&&isCableRideSnapshot(value)?value:undefined;
    publish();
  }
  function disconnect(){
    for(const [id,p] of pending){clearTimeout(p.timer);p.resolve({kind:'unavailable',requestId:id});}
    pending.clear();
    // Keep a frozen display/lock snapshot until the next server join replaces
    // it; it does not grant authority or permit submitting a new request.
    connected=false;supported=false;publish();
  }
  function onChange(handler:typeof onSnapshot){onSnapshot=handler;handler?.(snapshot,supported,connected);}
  return Object.freeze({request,receive,resume,disconnect,onChange,snapshot:()=>snapshot,supported:()=>supported,connected:()=>connected,pending:()=>pending.size});
}
