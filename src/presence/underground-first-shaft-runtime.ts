import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import type { GuestCheckpoint } from './anonymous-guest-ledger.js';
import { createUndergroundWellBridge } from './underground-well-bridge.js';
import type { UndergroundEntrySnapshot } from './underground-entry.js';
import type { MountedUndergroundRuntime, UndergroundContext, UndergroundProtectedArrival } from './underground-interlayer-transport.js';
import type { WorldTransferPolicy } from './world-domain-transfer-router.js';
import type { UndergroundWinchAcceptedFoot } from './underground-winch.js';

const TRAVEL_MS = 25_000;
const SURFACE = 'west';
const MINE = 'underground/mine';
type Point = Readonly<{ east:number; north:number; height:number }>;
type DomainPoint = Point & Readonly<{domainId:string}>;
type Foot = UndergroundWinchAcceptedFoot;
type Receipt = Readonly<{ id:number; riderId:string; sourceRevision:number; departedAt:number; travelMs:25000; fromDomain:'west'; toDomain:'underground/mine'; departure:Foot }>;
type Durable = Readonly<{ version:1; revision:number; lastTripId:number; entry?:UndergroundEntrySnapshot; receipt?:Receipt }>;
type Port = Readonly<{
  shaft: DomainPoint; winch: DomainPoint & Readonly<{horizontalReach:number;verticalReach:number}>; pool:DomainPoint; depthLine:number;
  supportsWinch(foot:Foot):boolean; supportsDeparture(foot:Foot):boolean;
  /** Same registered west host used by the viewer's actual-hole movement guard. */
  blocksStep(from:Point,to:Point,coverOpen?:boolean):boolean;
}>;
type Store = Readonly<{load():Durable|undefined;save(next:Durable):void}>;
type Host = Readonly<{
  /** The registered server counterpart of west host.firstShaft, not a WS payload. */
  port:Port; store:Store; now():number; nightWindowOpen():boolean;
  checkpoint(principalId:string):GuestCheckpoint|undefined;
  /** Existing mine host's pool and crossing tests; never client-derived. */
  isFirstFallPool(point:Point):boolean;
  isDepthLineCrossing(point:Point,direction:'down'|'up'):boolean;
}>;

export function createUndergroundFirstShaftFileStore(dir:string):Store {
  const file=join(dir,'first-shaft-v1.json');
  return {
    load(){
      if(!existsSync(file))return;
      const s=JSON.parse(readFileSync(file,'utf8')) as Durable;
      if(!validDurable(s))throw Error('Invalid first-shaft state');
      return s;
    },
    save(next){
      if(!validDurable(next))throw Error('Invalid first-shaft write');
      const tmp=file+'.'+randomUUID()+'.tmp';
      try{writeFileSync(tmp,JSON.stringify(next),{encoding:'utf8',flag:'wx',mode:0o600,flush:true});renameSync(tmp,file);}
      catch(e){try{rmSync(tmp,{force:true});}catch{}throw e;}
    },
  };
}
function validDurable(v:unknown):v is Durable {
  if(!v||typeof v!=='object')return false;
  const x=v as Durable;
  const entry=x.entry;
  const validEntry=!entry||(!!entry&&Array.isArray(entry.players)&&!!entry.well&&
    (entry.well.kind==='covered'||entry.well.kind==='open'&&typeof entry.well.openedBy==='string'&&
      /^[a-f0-9]{32}$/.test(entry.well.openedBy)&&typeof entry.well.firstFallPending==='boolean')&&
    entry.players.every(p=>!!p&&/^[a-f0-9]{32}$/.test(p.playerId)&&
      (p.mode==='peace'||p.mode==='survival')&&typeof p.hasEntered==='boolean')&&
    new Set(entry.players.map(p=>p.playerId)).size===entry.players.length);
  return x.version===1&&Number.isSafeInteger(x.revision)&&x.revision>=0&&Number.isSafeInteger(x.lastTripId)&&x.lastTripId>=0&&
    validEntry&&(!x.receipt||(x.receipt.id===x.lastTripId&&x.receipt.id>0&&/^[a-f0-9]{32}$/.test(x.receipt.riderId)&&
      Number.isSafeInteger(x.receipt.sourceRevision)&&x.receipt.sourceRevision>=0&&Number.isSafeInteger(x.receipt.departedAt)&&
      x.receipt.travelMs===TRAVEL_MS&&x.receipt.fromDomain===SURFACE&&x.receipt.toDomain===MINE&&
      x.receipt.departure.domainId===SURFACE&&[x.receipt.departure.east,x.receipt.departure.north,x.receipt.departure.height].every(Number.isFinite)&&
      entry?.well.kind==='open'&&(entry.well.firstFallPending?entry.well.openedBy===x.receipt.riderId:!entry.players.some(p=>p.playerId===x.receipt!.riderId&&p.hasEntered))));
}
const finite=(p:Point)=>[p.east,p.north,p.height].every(Number.isFinite);
const exact=(a:Point,b:Point,e=.035)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<=e;

/** Single-server first shaft. The injected port is the server-owned counterpart of
 * host.firstShaft; no geometry, identity, well state, or destination is read from WS. */
export function createUndergroundFirstShaftRuntime(host:Host){
  const {port}=host;
  if(port.shaft.domainId!==SURFACE||port.winch.domainId!==SURFACE||port.pool.domainId!==MINE||
      ![port.shaft,port.winch,port.pool].every(finite)||!Number.isFinite(port.depthLine)||port.pool.height>=port.depthLine)
    throw new RangeError('First shaft host port is not a registered west-to-mine connection');
  let durable=host.store.load()??{version:1,revision:0,lastTripId:0} as Durable;
  const save=(next:Durable)=>{host.store.save(next);durable=next;};
  const acceptedFeet=new Map<string,Foot>();
  // Presentation of the original winding samples only; never a second timer.
  let winchProgress:{principalId:string;at:number;turns:number}|undefined;
  function releaseWinch(id:string){entry.releaseWinch(id);if(winchProgress?.principalId===id)winchProgress=undefined;}
  const readFoot=(principalId:string)=>acceptedFeet.get(principalId);
  const registration={kind:'ready' as const,connection:{shaftFoot:port.shaft,winch:port.winch,firstFallLanding:port.pool,depthLine:port.depthLine}};
  const bridge=createUndergroundWellBridge({
    registration,now:host.now,maxSampleGapMs:200,perPlayerFirstFall:true,
    readAcceptedFoot:readFoot,
    readConfirmedFirstFallTransfer(principalId){
      const r=durable.receipt,c=host.checkpoint(principalId);
      if(!r||r.riderId!==principalId||!c||c.domain!==MINE||c.revision!==r.sourceRevision+1||!c.foot)return;
      const departure=r.departure,landing={playerId:principalId,domainId:c.domain,east:c.foot.east,north:c.foot.north,height:c.foot.height};
      return {playerId:principalId,departure,landing};
    },
    isFirstFallDeparture:(principalId,p)=>{
      const r=durable.receipt,f=r&&{...r.departure,playerId:principalId};
      return !!r&&r.riderId===principalId&&!!f&&port.supportsDeparture(f)&&
        exact(p,r.departure)&&f.domainId===SURFACE;
    },
    isDepthLineCrossing:host.isDepthLineCrossing,
    isFirstFallPool:host.isFirstFallPool,
    canBoardCage:()=>false, // Return/cage branch has not been certified; keep it closed.
    load:()=>durable.entry,
    save(snapshot){
      const completed=durable.receipt&&snapshot.well.kind==='open'&&!snapshot.well.firstFallPending&&
        snapshot.players.some(p=>p.playerId===durable.receipt!.riderId&&p.hasEntered&&p.mode==='survival');
      save({...durable,revision:durable.revision+1,entry:snapshot,...(completed?{receipt:undefined}:{})});
      return undefined;
    },
  });
  if(bridge.kind!=='ready')throw Error('Registered first shaft failed to mount');
  const entry=bridge;
  function reconcile(principalId:string){
    const c=host.checkpoint(principalId),r=durable.receipt;
    if(!r||r.riderId!==principalId||!c||c.domain!==MINE||c.revision!==r.sourceRevision+1||!c.foot)return;
    // Ledger CAS is the domain commit. On reconnect, consume that exact committed
    // landing in the original entry authority, then clear the receipt durably.
    const result=entry.confirmFirstFall(principalId);
    if(result?.kind==='first-fall-landed'&&durable.receipt)save({...durable,revision:durable.revision+1,receipt:undefined});
  }
  function arrival(context:UndergroundContext):UndergroundProtectedArrival|undefined{
    const r=durable.receipt;
    if(!r||r.riderId!==context.principalId||context.domainId!==SURFACE||context.domainRevision!==r.sourceRevision||
      host.now()<r.departedAt+TRAVEL_MS||!exact(context.foot,r.departure)||!Number.isFinite(context.foot.yaw)||
      !port.supportsDeparture({playerId:context.principalId,domainId:SURFACE,east:context.foot.east,north:context.foot.north,height:context.foot.height}))return;
    const t=(port.depthLine-r.departure.height)/(port.pool.height-r.departure.height);
    const crossing={east:r.departure.east+(port.pool.east-r.departure.east)*t,north:r.departure.north+(port.pool.north-r.departure.north)*t,height:port.depthLine};
    if(t<=0||t>=1||!host.isFirstFallPool(port.pool)||!host.isDepthLineCrossing(crossing,'down'))return;
    return {kind:'first-shaft',tripId:r.id,targetDomain:MINE,foot:{east:port.pool.east,north:port.pool.north,height:port.pool.height,yaw:context.foot.yaw}};
  }
  const runtime:MountedUndergroundRuntime={
    protectedArrival:arrival,
    protectedDepartures(c){
      if(c.domainId!==SURFACE||durable.receipt||durable.lastTripId===Number.MAX_SAFE_INTEGER||!entry.pendingFirstFall(c.principalId)||!finite(c.foot)||!Number.isFinite(c.foot.yaw)||
       !port.supportsDeparture({playerId:c.principalId,domainId:SURFACE,east:c.foot.east,north:c.foot.north,height:c.foot.height}))return [];
      const t=(port.depthLine-c.foot.height)/(port.pool.height-c.foot.height);
      const crossing={east:c.foot.east+(port.pool.east-c.foot.east)*t,north:c.foot.north+(port.pool.north-c.foot.north)*t,height:port.depthLine};
      if(t<=0||t>=1||!host.isFirstFallPool(port.pool)||!host.isDepthLineCrossing(crossing,'down'))return [];
      return [{kind:'first-shaft',mode:'board',targetDomain:MINE,foot:{east:port.pool.east,north:port.pool.north,height:port.pool.height,yaw:c.foot.yaw},expectedRevision:durable.revision}];
    },
    action(context:UndergroundContext,intent:unknown){
      if(context.domainId!==SURFACE||!intent||typeof intent!=='object')return false;
      acceptedFeet.set(context.principalId,{playerId:context.principalId,domainId:context.domainId,
        east:context.foot.east,north:context.foot.north,height:context.foot.height});
      const v=intent as Record<string,unknown>,p=readFoot(context.principalId);
      if(!p||p.domainId!==SURFACE||!exact(p,context.foot))return false;
      if(v.action!=='first-shaft'||!['crank','release','depart'].includes(String(v.operation))||v.expectedRevision!==durable.revision)return false;
      if(v.operation==='release'){releaseWinch(context.principalId);return true;}
      if(v.operation==='crank'){
        if(durable.receipt||!host.nightWindowOpen()||!port.supportsWinch(p)){releaseWinch(context.principalId);return false;}
        const result=entry.holdWinch(context.principalId);
        if(result.kind==='opened'){winchProgress=undefined;return true;}
        if(result.kind==='winding'&&'turns' in result&&typeof result.turns==='number')
          winchProgress={principalId:context.principalId,at:host.now(),turns:result.turns};
        return result.kind==='winding'||result.kind==='already-open';
      }
      if(!entry.pendingFirstFall(context.principalId)||durable.receipt||!port.supportsDeparture(p))return false;
      if(durable.lastTripId===Number.MAX_SAFE_INTEGER)return false;
      save({...durable,revision:durable.revision+1,lastTripId:durable.lastTripId+1,receipt:{id:durable.lastTripId+1,
        riderId:context.principalId,sourceRevision:context.domainRevision,departedAt:host.now(),travelMs:TRAVEL_MS,
        fromDomain:SURFACE,toDomain:MINE,departure:{...p}}});
      return true;
    },
    snapshot(context){
      if(context.domainId===SURFACE)acceptedFeet.set(context.principalId,{playerId:context.principalId,domainId:context.domainId,
        east:context.foot.east,north:context.foot.north,height:context.foot.height});
      if(context.domainId===MINE)reconcile(context.principalId);
      if(context.domainId!==SURFACE)return {};
      const state=entry.snapshot(),r=durable.receipt;
      const ownReceipt=r?.riderId===context.principalId&&r.sourceRevision===context.domainRevision?
        {id:r.id,riderId:r.riderId,departedAt:r.departedAt,travelMs:TRAVEL_MS,fromDomain:SURFACE,toDomain:MINE}:undefined;
      const at=host.now(),progress=winchProgress;
      const winding=progress&&at>=progress.at&&at-progress.at<=200?progress:undefined;
      const ready=state.well.kind==='covered'&&!r&&host.nightWindowOpen()&&finite(context.foot)&&Number.isFinite(context.foot.yaw)&&
        port.supportsWinch({playerId:context.principalId,domainId:SURFACE,east:context.foot.east,north:context.foot.north,height:context.foot.height});
      return {held:null,firstShaft:{coverOpen:state.well.kind==='open',firstFallPending:state.well.kind==='open'&&state.well.firstFallPending,
        // Public visual clock only. The private receipt and protected motion
        // remain rider-specific; no principal or departure foot is exposed.
        ...(r?{visualRide:{id:r.id,first:true,departedAt:r.departedAt,travelMs:r.travelMs,elapsedMs:Math.max(0,Math.min(r.travelMs,at-r.departedAt))}}:{}),
        canFirstFall:!!entry.pendingFirstFall(context.principalId)&&(!r||r.riderId===context.principalId),revision:durable.revision,...(ownReceipt?{receipt:ownReceipt}:{}),
        winch:ready?{sourceFoot:{...context.foot},handle:{east:port.winch.east,north:port.winch.north,height:port.winch.height},revision:durable.revision,busy:!!winding&&winding.principalId!==context.principalId,
          turns:winding?.principalId===context.principalId?winding.turns:0}:null}};
    },
    disconnect(id){releaseWinch(id);acceptedFeet.delete(id);},
    tick(){const r=durable.receipt;if(r)reconcile(r.riderId);},
    blocksMotion(context){return context.domainId===SURFACE&&durable.receipt?.riderId===context.principalId;},
    allowsTransfer(context,target){
      if(context.domainId!==SURFACE)return true;
      const r=durable.receipt;
      if(target!==MINE)return r?.riderId!==context.principalId;
      if(target===MINE&&r?.riderId!==context.principalId&&entry.snapshot().players.some(p=>p.playerId===context.principalId&&p.hasEntered))return true;
      return target===MINE&&!!r&&r.riderId===context.principalId&&r.sourceRevision===context.domainRevision&&
        exact(context.foot,r.departure)&&host.now()>=r.departedAt+TRAVEL_MS;
    },
    blocksStep(_principalId,domainId,from,to){
      return domainId===SURFACE&&port.blocksStep(from,to,entry.sceneState().coverVisible===false);
    },
  };
  const transfer:WorldTransferPolicy={
    accepts:(source,target)=>source===SURFACE&&target===MINE,
    resolve(request,principalId){
      const r=durable.receipt;
      acceptedFeet.set(principalId,{playerId:principalId,domainId:SURFACE,east:request.acceptedPose.east,
        north:request.acceptedPose.north,height:request.acceptedPose.height});
      if(!r||r.riderId!==principalId||request.principalId!==principalId||request.sourceDomain!==SURFACE||request.targetDomain!==MINE||
        request.sourceRevision!==r.sourceRevision||host.now()<r.departedAt+TRAVEL_MS||!exact(request.acceptedPose,r.departure)||
        !port.supportsDeparture({playerId:principalId,domainId:SURFACE,east:request.acceptedPose.east,north:request.acceptedPose.north,height:request.acceptedPose.height}))
        return {kind:'rejected',reason:'first-shaft-not-arrived'} as const;
      const arrived=arrival({principalId,domainId:request.sourceDomain,domainRevision:request.sourceRevision,foot:request.acceptedPose,now:host.now()});
      if(!arrived)return {kind:'rejected',reason:'first-shaft-geometry-invalid'} as const;
      return {kind:'accepted',targetDomain:MINE,landing:arrived.foot} as const;
    },
  };
  return {runtime,transfer,hasMineArrival(principalId:string){reconcile(principalId);return entry.snapshot().players.some(p=>p.playerId===principalId&&p.hasEntered&&p.mode==='survival');},dispose(){if(winchProgress)releaseWinch(winchProgress.principalId);entry.releaseWinch(durable.receipt?.riderId??'');acceptedFeet.clear();}} as const;
}
