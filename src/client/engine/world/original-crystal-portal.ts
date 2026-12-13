/** Authored two-sided R30 crossing, never a local teleport. */
import {originalCrystalWorld,originalCrystalDomain,originalCrystalChunk} from './original-crystal';
import type {MineGateStage} from '../../../shared/original-crystal-winch';
import type {DomainPortalBinding} from './domain-portal-transfer';
import type {DomainLoader} from './domain-loader';
import {leaseOriginalCrystalMouth,originalCrystalMouthMineSHA,syncOriginalMineGateArt} from './original-crystal-mine-mouth';
import {originalCrystalMineGatePin} from '../../../shared/original-crystal-pins';
const mine='underground/mine',mineChunk='original-lower-return-mine-cut',mineRoot=mineChunk+'.scene',gateRoot='original-crystal-gate-winch.scene';
export const originalCrystalMineFoot=Object.freeze(originalCrystalWorld(0,-11,-.064));
export const originalCrystalCavernFoot=Object.freeze(originalCrystalWorld(0,-9.9,-.064));
const portals:readonly DomainPortalBinding[]=Object.freeze([
 Object.freeze({portalId:'original-crystal/mine-to-crystal',fromDomain:mine,toDomain:originalCrystalDomain,sourceAnchor:originalCrystalMineFoot,targetFoot:originalCrystalCavernFoot,radius:.48}),
 Object.freeze({portalId:'original-crystal/crystal-to-mine',fromDomain:originalCrystalDomain,toDomain:mine,sourceAnchor:originalCrystalCavernFoot,targetFoot:originalCrystalMineFoot,radius:.48})
]);
export function originalCrystalDoor(o:{domain:string;stage:MineGateStage|undefined;crossing:string|undefined;indexed:boolean;mineMouthReady:boolean;grounded:boolean;locked:boolean;foot:{east:number;north:number;height:number};sourceReady:(p:DomainPortalBinding)=>boolean}){
 if(!o.indexed||o.locked||!o.grounded||o.stage!=='open'||![o.foot.east,o.foot.north,o.foot.height].every(Number.isFinite))return;
 const p=portals.find(p=>p.fromDomain===o.domain&&p.toDomain===o.crossing);if(!p||p.fromDomain===mine&&!o.mineMouthReady)return;
 const a=p.sourceAnchor;
 if(Math.hypot(o.foot.east-a.east,o.foot.north-a.north,o.foot.height-a.height!)>p.radius||!o.sourceReady(p))return;
 return p;
}
/** Source-only lease of the cut wall. The actual mounted gate, exact source
 * revision, and live private stage all remain mandatory. Off-scene default
 * is set by the host's scheduleVisualInstance callback. */
export function createOriginalCrystalMouthHost(loader:Pick<DomainLoader,'getSlot'|'trackScopedCompanion'>,report:(e:unknown)=>void){
 let current:ReturnType<typeof leaseOriginalCrystalMouth>|undefined,root:unknown,gate:unknown,untrack:(()=>void)|undefined,failedRoot:unknown;
 let stage:MineGateStage|undefined;
 function clear(){stage=undefined;untrack?.();untrack=undefined;current?.release();current=undefined;root=undefined;gate=undefined;}
 function sync(acceptedStage:MineGateStage|undefined,enabled:boolean){
  const mounted=enabled?loader.getSlot(mineChunk)?.mounted:undefined;
  const m=mounted?.roots.find(r=>r.name===mineRoot),g=mounted?.roots.find(r=>r.name===gateRoot);
  if(!m||!g||!mounted?.loads.some(l=>l.key.contentHash===originalCrystalMouthMineSHA)||!mounted.loads.some(l=>l.key.contentHash===originalCrystalMineGatePin.sha256)){clear();return false;}
  if(root!==m||gate!==g){clear();if(failedRoot===m)return false;try{
   if(!syncOriginalMineGateArt(g))throw Error('missing original full mine gate');
   current=leaseOriginalCrystalMouth(m,originalCrystalMouthMineSHA);root=m;gate=g;
   untrack=loader.trackScopedCompanion(mineChunk,clear);
  }catch(e){clear();failedRoot=m;report(e);return false;}}
  if(!syncOriginalMineGateArt(g,acceptedStage)){clear();return false;}
  stage=acceptedStage;return !!current;
 }
 return {sync,ready:()=>!!current,readStage:()=>current?stage:undefined,dispose:clear,crystalChunk:originalCrystalChunk};
}
