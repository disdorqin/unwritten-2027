import {createCableRideClient} from '../../../../tools/voxel-tavern/town-blockout/cable-ride-client';
import {type CableCarView,isCableCarView,isCableRideSnapshot,isCableRideLanding,type CableRideAction,type CableRideLine,type CableRideCabin,type CableRideLanding} from '../../../shared/cable-ride';

/** The old ride client correlates intent/results. Only a server-owned ride
 * and its matching runtime frame may own presentation; never the walk foot. */
export function createCableTransportBridge(send:(wire:string)=>boolean,recover:()=>void,validFoot:(foot:CableRideLanding)=>boolean,timeoutMs=6000){
  const client=createCableRideClient(m=>{if(!send(JSON.stringify(m)))throw Error('transport unavailable');},timeoutMs);
  let domain='',revision=-1,epoch=0,pending=false,recovery=false;
  let foot:CableRideLanding|undefined,version=-1,carView:Readonly<CableCarView&CableRideLanding&{rideId:string;line:CableRideLine;cabin:CableRideCabin}>|undefined;
  const matches=(r:unknown)=>isCableRideSnapshot(r)&&r.domain===domain&&r.domainRevision===revision;
  function join(d:string,r:number,supported:boolean,ride:unknown,restored?:CableRideLanding){
    epoch++;client.disconnect();domain=d;revision=r;pending=false;version=-1;foot=undefined;carView=undefined;
    recovery=ride!=null&&(!supported||!matches(ride));
    if(recovery)return false;
    client.resume(supported,ride);
    if(client.snapshot()&&restored&&validFoot(restored))foot={...restored};
    return true;
  }
  function disconnect(){carView=undefined;epoch++;if(pending)recovery=true;pending=false;client.disconnect();}
  async function request(action:CableRideAction,line:CableRideLine,cabin:CableRideCabin,allowed:boolean,sourceReady:boolean){
    const ride=client.snapshot();
    if(!allowed||!client.connected()||!client.supported()||pending||recovery||
      (action==='board'?(!!ride||!sourceReady):(action!=='exit'||!ride||ride.line!==line||ride.cabin!==cabin)))
      return {kind:'unavailable' as const,requestId:''};
    // An exit request does not retire the physical car. Keep its last
    // accepted visual while awaiting the server. A rejected stationary exit
    // may produce no new runtime frame because the state is unchanged.
    pending=true;if(action==='board')carView=undefined;const e=epoch;
    const result=await client.request(action,line,cabin);
    if(e!==epoch)return result;
    pending=false;
    if(result.kind==='unavailable'||(result.kind==='accepted'&&action==='exit')||
      (result.kind==='rejected'&&(result.ride?.rideId??null)!==(client.snapshot()?.rideId??null))){
      recovery=true;recover();
    }
    return result;
  }
  function receiveResult(m:Record<string,unknown>){
    if(!client.connected()||!pending||(m.ride!==null&&!matches(m.ride)))return false;
    return client.receive(m);
  }
  function receiveRuntime(value:unknown){
    if(!client.connected()||recovery||!value||typeof value!=='object')return false;
    const s=value as {rideId?:unknown;domainId?:unknown;domainRevision?:unknown;version?:unknown;foot?:unknown;carView?:unknown};
    const ride=client.snapshot();
    if(!ride||s.rideId!==ride.rideId||s.domainId!==domain||s.domainRevision!==revision||
       typeof s.version!=='number'||!Number.isSafeInteger(s.version)||s.version<=version||
       !isCableRideLanding(s.foot)||!validFoot(s.foot))return false;
    version=s.version;foot={...s.foot};carView=ride.line===2&&isCableCarView(s.carView)?Object.freeze({rideId:ride.rideId,line:ride.line,cabin:ride.cabin,...foot,...s.carView}):ride.line===1?Object.freeze({rideId:ride.rideId,line:ride.line,cabin:ride.cabin,...foot,heading:0,doorOpen:false}):undefined;return true;
  }
  const locked=()=>pending||recovery||!!client.snapshot();
  return {join,disconnect,request,receiveResult,receiveRuntime,locked,supported:client.supported,
    snapshot:()=>({ride:client.snapshot(),pending,recovery,locked:locked()}),
    cabinView:()=>!recovery&&client.snapshot()&&client.connected()?carView:undefined,
    presentation:()=>locked()&&foot?{...foot,pitch:0,grounded:false}:undefined,
    streamPoint:()=>client.connected()&&client.snapshot()&&foot?{domainId:domain,east:foot.east,north:foot.north,height:foot.height}:undefined};
}
