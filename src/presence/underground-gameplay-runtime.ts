import { undergroundCampPickaxe, type UndergroundCampPickaxeResult } from '../shared/underground-camp-pickaxe.js';
import type { UndergroundMiningPoint } from '../shared/underground-mining.js';
import { createUndergroundCampPickaxeAuthority } from './underground-camp-pickaxe.js';
import { createUndergroundMining, type UndergroundMiningState } from './underground-mining.js';
import type { MountedUndergroundRuntime, UndergroundContext } from './underground-interlayer-transport.js';

import {parseMineGameplayIntent,type MiningIntent,type PrivateMineInventory} from '../shared/underground-gameplay-protocol.js';
type HostSite = Readonly<{ id:string; kind:'ore'|'gate-rubble'|'gate-ice'|'gate-wood'|'thin-wall'; at:UndergroundMiningPoint;
  surface:'rock'|'crystal'|'rubble'|'ice'|'wood'; strikes:number }>;
type Accepted = Readonly<{sequence:number;action:'strike'|'pickup';targetId:string;feet:UndergroundMiningPoint;active:boolean;held:'pickaxe'|'other'|null}>;
export type UndergroundGameplayHost = Readonly<{
  /** Canonical marker data from the installed mine/world host, never from a packet. */
  ores:Parameters<typeof createUndergroundMining>[0]['ore'];
  openings:readonly Readonly<{id:string;kind:'gate-rubble'|'gate-ice'|'gate-wood'|'thin-wall';at:UndergroundMiningPoint;strikes:number}>[];
  pickaxeSite:Readonly<{domainId:string;east:number;north:number;height:number}>;
  now():number;
  strikeDelayMs(principalId:string):number;
  /** Must resolve the server-accepted input edge, equipped slot and unobstructed server ray. */
  acceptMining(context:UndergroundContext,sequence:number,intent:MiningIntent):Accepted|undefined;
  /** Server-derived target sight test from the accepted pose; no client ray is consumed. */
  hasPickaxeSight(context:UndergroundContext,siteId:typeof undergroundCampPickaxe.siteId):boolean;
  hasMineArrival(principalId:string,context:UndergroundContext):boolean;
  /** One atomic host transaction: persist next mining state and inventory reward together. */
  commitMiningAndInventory(principalId:string,next:UndergroundMiningState,reward?:Readonly<{kind:'fragment'|'core';mineral:string;amount:number}>):boolean;
  /** One atomic, durable profile receipt + actual tool grant; must reject duplicate/full inventory. */
  grantPickaxeOnce(principalId:string,pickup:typeof undergroundCampPickaxe):Promise<UndergroundCampPickaxeResult>;
  initialMiningState?:UndergroundMiningState;
  readInventory(principalId:string):Readonly<{pickaxe:boolean;snowballs?:number}>|undefined;
  /** Six host-authored real collection points; callbacks perform server geometry and atomic stock receipts. */
  snowballSites?:readonly Readonly<{id:string;at:UndergroundMiningPoint}>[];
  supportsSnowballPickup?(context:UndergroundContext,site:Readonly<{id:string;at:UndergroundMiningPoint}>):boolean;
  collectSnowballOnce?(principalId:string,siteId:string):Promise<'granted'|'already-collected'|'rejected'>;
  readSnowballCount?(principalId:string):number;
  snowballCollected?(principalId:string,siteId:string):boolean;
  noteAcceptedNoise?(context:UndergroundContext,action:'mine'|'scoop-snow'):void;
}>;

const pointEqual=(a:UndergroundMiningPoint,b:UndergroundMiningPoint)=>a.layer===b.layer&&
  Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height)<=.002;


/** Installs the original mining and pickaxe authorities as a policy on the existing Presence server. */
export function createUndergroundGameplayRuntime(host:UndergroundGameplayHost) {
  if(host.snowballSites&& (host.snowballSites.length!==6||new Set(host.snowballSites.map(s=>s.id)).size!==6||
      host.snowballSites.some(s=>!s.id.trim()||s.at.layer!=='underground/mine'||![s.at.east,s.at.north,s.at.height].every(Number.isFinite))))
    throw new RangeError('The first mine installs exactly six finite host-owned snowball sites');
  if(host.snowballSites&&(!host.supportsSnowballPickup||!host.collectSnowballOnce||!host.readSnowballCount))
    throw new Error('Snowball sites need server geometry, durable idempotent collection and inventory reads');
  const acceptedContexts=new Map<string,UndergroundContext>();
  const acceptedActions=new Map<string,Accepted>();
  const validContext=(c:UndergroundContext)=>c.domainId.startsWith('underground/')&&
    /^[a-f0-9]{32}$/.test(c.principalId)&&[c.domainRevision,c.now,c.foot.east,c.foot.north,c.foot.height,c.foot.yaw].every(Number.isFinite);
  const mapPoint=(c:UndergroundContext):UndergroundMiningPoint=>({layer:c.domainId,east:c.foot.east,north:c.foot.north,height:c.foot.height});
  const mining=createUndergroundMining({ore:host.ores,openings:host.openings,reach:2.5,regrowMs:3*600_000,
    now:host.now,strikeDelayMs:host.strikeDelayMs,
    accept(playerId,sequence){
      const c=acceptedContexts.get(playerId),a=acceptedActions.get(playerId);
      if(!c||!a||c.principalId!==playerId||a.sequence!==sequence)return;
      return a;
    },
    commit:(playerId,next,reward)=>host.commitMiningAndInventory(playerId,next,reward),
  },host.initialMiningState);
  const claimPickaxe=createUndergroundCampPickaxeAuthority({site:host.pickaxeSite,
    readAcceptedFoot(playerId){const c=acceptedContexts.get(playerId);if(!c)return;return {playerId,domainId:c.domainId,east:c.foot.east,north:c.foot.north,height:c.foot.height};},
    hasAcceptedMineArrival(playerId){const c=acceptedContexts.get(playerId);return !!c&&host.hasMineArrival(playerId,c);},
    hasAcceptedPickaxeSight(playerId,siteId){const c=acceptedContexts.get(playerId);return !!c&&host.hasPickaxeSight(c,siteId);},
    grantToolOnce:host.grantPickaxeOnce,
  });
  const runtime:MountedUndergroundRuntime={
    async action(context,value,sequence){
      const intent=parseMineGameplayIntent(value);if(!validContext(context)||!intent)return false;
      acceptedContexts.set(context.principalId,structuredClone(context));acceptedActions.delete(context.principalId);
      if(intent.action==='pickaxe')return await claimPickaxe(context.principalId,intent.siteId)!=='rejected';
      if(intent.action==='snow-combat'){
        const site=host.snowballSites?.find(s=>s.id===intent.siteId);
        if(!site||site.at.layer!==context.domainId||host.supportsSnowballPickup?.(context,site)!==true)return false;
        const granted=await host.collectSnowballOnce?.(context.principalId,site.id)==='granted';
        if(granted)host.noteAcceptedNoise?.(context,'scoop-snow');return granted;
      }
      if(!Number.isSafeInteger(sequence)||!sequence||sequence<1)return false;
      // WS sequence is session-local. The inventory transaction owns the
      // durable mining sequence, monotonically advanced after server validation.
      const durableSequence=(mining.snapshot().players.find(p=>p.id===context.principalId)?.sequence??0)+1;
      const action=host.acceptMining(context,durableSequence,intent);
      if(!action||action.sequence!==durableSequence||action.action!==intent.operation||action.targetId!==intent.targetId||
          !action.active||!pointEqual(action.feet,mapPoint(context))||!['pickaxe','other',null].includes(action.held))return false;
      acceptedActions.set(context.principalId,action);
      const result=!!mining.apply(context.principalId,action.sequence);
      if(result&&intent.operation==='strike')host.noteAcceptedNoise?.(context,'mine');return result;
    },
    snapshot(context){
      if(!validContext(context))return {};
      const bag=host.readInventory(context.principalId);
      const arrived=host.hasMineArrival(context.principalId,context);
      const inventory:PrivateMineInventory={held:bag?.pickaxe?'pickaxe':null,
        ...(arrived&&context.domainId==='underground/mine'?{pickaxe:{siteId:undergroundCampPickaxe.siteId,claimed:bag?.pickaxe===true}}:{}),
        ...(arrived&&host.snowballSites&&['underground/mine','underground/crystal'].includes(context.domainId)?{snowCombat:{
          ammo:host.readSnowballCount!(context.principalId),gatherSiteIds:context.domainId==='underground/mine'?host.snowballSites.filter(s=>!host.snowballCollected?.(context.principalId,s.id)).map(s=>s.id):[]}}:{})};
      const site=host.pickaxeSite;
      const pickaxeOffer=inventory.pickaxe?.claimed===false&&site.domainId===context.domainId?
        {east:site.east,north:site.north,height:site.height}:undefined;
      return {...inventory,...(pickaxeOffer?{pickaxeOffer}:{}),mining:mining.readLayer(context.domainId)};
    },
    blocksMotion:()=>false,
    allowsTransfer:()=>true,
  };
  return {runtime,mining,snapshot:()=>mining.snapshot()} as const;
}
