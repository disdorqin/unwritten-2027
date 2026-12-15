import type { WorldDomainTransferReply } from '../../../../tools/voxel-tavern/town-blockout/world-domain-transfer-client';
import { DomainTransitionWorksets, type DomainFoot2D } from './domain-transition-worksets';
import { sameProtectedArrival, type ProtectedArrival } from '../network/legacy-transport-bridge';

/** Authored manifest portal pair. Target coordinates are prediction only; the
 * server response remains the sole authority for domain and landing. */
export interface DomainPortalBinding {
  portalId: string;
  fromDomain: string;
  toDomain: string;
  sourceAnchor: DomainFoot2D;
  targetFoot: DomainFoot2D;
  radius: number;
}

function finiteFoot(foot: DomainFoot2D): boolean {
  return Number.isFinite(foot.east) && Number.isFinite(foot.north)
    && (foot.height === undefined || Number.isFinite(foot.height));
}

/** A scoped portal must be approached from the same canonical frame/room/layer.
 * Missing current scope is not treated as a wildcard when the portal authored it. */
function matchesPortalSourceScope(current: DomainFoot2D, anchor: DomainFoot2D): boolean {
  return (anchor.frameId === undefined || current.frameId === anchor.frameId)
    && (anchor.roomId === undefined || current.roomId === anchor.roomId)
    && (anchor.layerId === undefined || current.layerId === anchor.layerId);
}

/** Cheap conservative rejection before touching the indexed scene or S.
 * Exactly the original 3D reach predicate, inclusive at the radius boundary.
 * No spatial-scope, floor, body or authority check may be cached by this. */
export function withinPortalReach(portal: DomainPortalBinding, foot: DomainFoot2D): boolean {
  if (!finiteFoot(foot) || !finiteFoot(portal.sourceAnchor) || !Number.isFinite(portal.radius) || portal.radius <= 0) return false;
  const dh = portal.sourceAnchor.height === undefined ? 0 : (foot.height ?? NaN) - portal.sourceAnchor.height;
  return Math.hypot(foot.east - portal.sourceAnchor.east, foot.north - portal.sourceAnchor.north, dh) <= portal.radius;
}

/** Cache authored metadata only, never reach, V/S, or authority. A dynamic
 * host supplies the loader's per-domain revision so late indexed portals
 * become visible without scanning the registry each frame. */
export function createPortalHudLookup(read:(domain:string)=>DomainPortalBinding[],fixedDomains?:ReadonlySet<string>,revision?:(domain:string)=>number){
  const snapshot=(domain:string)=>Object.freeze(read(domain).map(p=>Object.freeze({...p,sourceAnchor:Object.freeze({...p.sourceAnchor}),targetFoot:Object.freeze({...p.targetFoot})})));
  const fixed=fixedDomains&&new Map([...fixedDomains].map(domain=>[domain,snapshot(domain)] as const));
  const dynamic=new Map<string,{revision:number;portals:readonly DomainPortalBinding[]}>();
  return (domain:string):readonly DomainPortalBinding[]=>{
    if(!revision)return fixed?.get(domain)??read(domain);
    const rev=revision(domain),prior=dynamic.get(domain);
    if(prior?.revision===rev)return prior.portals;
    const portals=snapshot(domain);dynamic.set(domain,{revision:rev,portals});return portals;
  };
}

/** Only an unambiguous, currently reachable authored portal is offered to
 * keyboard/touch. Overlapping entries are not resolved by array order. */
export function findReadyDomainPortal(portals: readonly DomainPortalBinding[],
  currentDomain: string, ready: (portal: DomainPortalBinding) => boolean): DomainPortalBinding | undefined {
  const candidates = portals.filter(p => p.fromDomain === currentDomain && p.toDomain !== currentDomain
    && !!p.portalId && finiteFoot(p.sourceAnchor) && finiteFoot(p.targetFoot)
    && Number.isFinite(p.sourceAnchor.height) && Number.isFinite(p.targetFoot.height)
    && Number.isFinite(p.radius) && p.radius > 0 && ready(p));
  return candidates.length === 1 ? candidates[0] : undefined;
}

/** Resolve an exact authored foot, not an arbitrary floor up to six metres
 * below it. Callers consume the existing mounted S/body index, never create
 * their own collision geometry. */
export function exactPortalLanding(
  height: number | undefined, query: (heightH: number, maxDrop: number) => { topH: number } | null | undefined,
  bodyClear: (height: number) => boolean,
): number | undefined {
  if (height === undefined || !Number.isFinite(height)) return undefined;
  const hit = query(height + 0.12, 0.24);
  if (!hit || !Number.isFinite(hit.topH) || Math.abs(hit.topH - height) > 0.12 || !bodyClear(hit.topH)) return undefined;
  return hit.topH;
}

/** Adopt a staged target only while its original preparation still owns the
 * host. A late result must release itself, not overwrite a newer lease. */
export function retainCurrentPortalLease<T extends { release(): void }>(lease: T, isCurrent: () => boolean): T | undefined {
  let retained = false;
  try {
    retained = isCurrent();
    return retained ? lease : undefined;
  } finally {
    if (!retained) lease.release();
  }
}

/** A restored authority checkpoint is never an approximate spawn hint. Only
 * an unpositioned revision-zero town join may search the nearby spawn floor. */
export type HostGroundingMode = 'unresolved' | 'initial-town-spawn' | 'authoritative';
export function hostGroundingMode(domain: string, revision: number, hasRestoredFoot: boolean): HostGroundingMode {
  if (!Number.isSafeInteger(revision) || revision < 0) return 'unresolved';
  if (hasRestoredFoot) return 'authoritative';
  return domain === 'town' && revision === 0 ? 'initial-town-spawn' : 'unresolved';
}

export function resolveHostGrounding(mode: HostGroundingMode, exact: () => number | undefined,
  spawnFloor: () => number | undefined): number | undefined {
  const height = mode === 'authoritative' ? exact() : mode === 'initial-town-spawn' ? spawnFloor() : undefined;
  return height !== undefined && Number.isFinite(height) ? height : undefined;
}

/** Keep a server-restored checkpoint fixed while its exact client support is
 * still streaming. A temporary V/S miss must not turn an accepted deck into a
 * local gravity drop before the same checkpoint can be certified. */
export function unresolvedAuthoritativeRestore(mode: HostGroundingMode, domain: string,
  restoredDomain: string, restoredFoot: DomainFoot2D | undefined, groundReady: boolean): DomainFoot2D | undefined {
  if (mode !== 'authoritative' || groundReady || domain !== restoredDomain || !restoredFoot ||
      !Number.isFinite(restoredFoot.east) || !Number.isFinite(restoredFoot.north) ||
      !Number.isFinite(restoredFoot.height)) return undefined;
  return { ...restoredFoot };
}

/** A generic streamed landing must never supersede an unresolved host checkpoint. */
export function canGroundFromPendingWorkset(mode: HostGroundingMode, domain: string,
  restoredDomain: string, restoredFoot: DomainFoot2D | undefined, groundReady: boolean): boolean {
  return unresolvedAuthoritativeRestore(mode, domain, restoredDomain, restoredFoot, groundReady) === undefined;
}

/** Validate an authored portal, prepare its predicted target workset, then
 * request the existing server authority. Rejection/transport failure cancels
 * only this speculative target; acceptance is committed by the normal
 * FormalPresence accepted callback, never by this function. */
export async function requestPreparedPortalTransfer(input: {
  worksets: DomainTransitionWorksets;
  currentDomain: string;
  currentFoot: DomainFoot2D;
  sourceReady: boolean;
  portal: DomainPortalBinding;
  /** Fully stage target V/S before asking the authority to commit the domain. */
  prepareTarget?: () => Promise<boolean>;
  /** Recheck source domain/portal after asynchronous target preparation. */
  validateSource?: () => boolean;
  /** Immediately release only the speculative target resources owned by this attempt. */
  releasePreparedTarget?: () => void;
  request: (domain: string) => Promise<WorldDomainTransferReply>;
}): Promise<WorldDomainTransferReply> {
  const { worksets, currentDomain, currentFoot, sourceReady, portal } = input;
  const reject = (reason: string): WorldDomainTransferReply => ({ kind: 'rejected', requestId: '', reason });
  if (!portal.portalId || portal.fromDomain !== currentDomain || !portal.toDomain || portal.toDomain === currentDomain) {
    return reject('portal-domain-mismatch');
  }
  if (!sourceReady || !finiteFoot(currentFoot) || !finiteFoot(portal.sourceAnchor) || !finiteFoot(portal.targetFoot)
    || !Number.isFinite(portal.radius) || portal.radius <= 0) return reject('portal-not-ready');
  if (!matchesPortalSourceScope(currentFoot, portal.sourceAnchor)) return reject('portal-source-scope-mismatch');
  const dh = currentFoot.height !== undefined && portal.sourceAnchor.height !== undefined
    ? currentFoot.height - portal.sourceAnchor.height : 0;
  if (Math.hypot(currentFoot.east - portal.sourceAnchor.east,
    currentFoot.north - portal.sourceAnchor.north, dh) > portal.radius) return reject('not-at-portal');
  return requestPreparedTarget({...input,targetDomain:portal.toDomain,targetFoot:portal.targetFoot});
}

/** A protected landing is not a pedestrian portal. Its source owner and
 * exact terminal position come from the old transport authority packet. */
export async function requestPreparedProtectedArrival(input: {
  worksets: DomainTransitionWorksets;
  currentDomain:string;
  expected:ProtectedArrival;
  readCurrent:()=>ProtectedArrival|undefined;
  prepareTarget:()=>Promise<boolean>;
  releasePreparedTarget:()=>void;
  request:(domain:string)=>Promise<WorldDomainTransferReply>;
}):Promise<WorldDomainTransferReply>{
  const a=input.expected;
  const current=()=>{try{return sameProtectedArrival(a,input.readCurrent());}catch{return false;}};
  if(a.sourceDomain!==input.currentDomain||!a.targetDomain||a.targetDomain===a.sourceDomain||
    !Number.isSafeInteger(a.sourceRevision)||a.sourceRevision<0||
    ![a.foot.east,a.foot.north,a.foot.height,a.foot.yaw].every(Number.isFinite)||!current())
    return {kind:'rejected',requestId:'',reason:'protected-arrival-not-current'};
  return requestPreparedTarget({...input,targetDomain:a.targetDomain,targetFoot:a.foot,validateSource:current});
}

async function requestPreparedTarget(input:{
  worksets:DomainTransitionWorksets;
  currentDomain:string;
  targetDomain:string;
  targetFoot:DomainFoot2D;
  prepareTarget?:()=>Promise<boolean>;
  validateSource?:()=>boolean;
  releasePreparedTarget?:()=>void;
  request:(domain:string)=>Promise<WorldDomainTransferReply>;
}):Promise<WorldDomainTransferReply>{
  const {worksets,currentDomain,targetDomain,targetFoot}=input;
  const reject=(reason:string):WorldDomainTransferReply=>({kind:'rejected',requestId:'',reason});
  if (!worksets.prepareTarget(currentDomain, { targetDomain, targetFoot })) {
    return reject('portal-preflight-busy-or-invalid');
  }
  const identity=worksets.preparedTargetIdentity!;
  const current=()=>worksets.preparedTargetIdentity===identity;
  const discardPreflight = () => {
    // A late denial may arrive after reconnect and a new attempt to the
    // same domain. Only the owner may cancel or release its preparation.
    if(!worksets.cancelPreparedTarget(targetDomain,identity))return;
    try { input.releasePreparedTarget?.(); } catch { /* source residency and authority remain unchanged */ }
  };
  if (input.prepareTarget) {
    try {
      if (!await input.prepareTarget()) {
        discardPreflight();
        return reject('target-not-ready');
      }
    } catch {
      discardPreflight();
      return reject('target-prepare-failed');
    }
  }
  if(!current())return reject('target-preflight-superseded');
  if (input.validateSource) {
    try {
      if (!input.validateSource()) {
        discardPreflight();
        return reject('source-changed-during-prepare');
      }
    } catch {
      discardPreflight();
      return reject('source-validation-failed');
    }
  }
  if(!current())return reject('target-preflight-superseded');
  try {
    const reply = await input.request(targetDomain);
    if (reply.kind !== 'accepted') discardPreflight();
    return reply;
  } catch (error) {
    discardPreflight();
    throw error;
  }
}
