/** Wire contract for Presence-owned cable rides. A request carries intent
 * only; pose, schedule and landing are resolved from server state. */
export type CableRideAction = 'board' | 'exit';
export type CableRideLine = 1 | 2;
export type CableRideCabin = 0 | 1;
export type CableRideSnapshot = Readonly<{
  rideId: string;
  line: CableRideLine;
  cabin: CableRideCabin;
  domain: string;
  domainRevision: number;
  boardedAt: number;
  rideEpochMs: number;
}>;
export type CableRideRequest = Readonly<{
  type: 'event';
  kind: 'cable-ride-request';
  requestId: string;
  action: CableRideAction;
  line: CableRideLine;
  cabin: CableRideCabin;
}>;
export type CableRideLanding = Readonly<{ east: number; north: number; height: number; yaw: number }>;
// Read-only cabin presentation; never a passenger yaw, local movement or boarding grant.
export type CableCarView = Readonly<{heading:number;doorOpen:boolean}>;
export type MountedRidePose=CableRideLanding & {carView?:CableCarView};
export function isCableCarView(v:unknown):v is CableCarView {
 const c=v as CableCarView|undefined;return !!c&&Number.isFinite(c.heading)&&Math.abs(c.heading)<=2*Math.PI&&typeof c.doorOpen==='boolean';
}
export type CableRideResult = Readonly<{
  type: 'cable-ride-result';
  requestId: string;
  action: CableRideAction;
  line: CableRideLine;
  cabin: CableRideCabin;
  kind: 'accepted' | 'rejected';
  ride: CableRideSnapshot | null;
  reason?: string;
  landing?: CableRideLanding;
}>;

const object = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
export function isCableRideRequest(value: unknown): value is CableRideRequest {
  if (!object(value)) return false;
  return value.type === 'event' && value.kind === 'cable-ride-request' &&
    typeof value.requestId === 'string' && /^[\w:.-]{8,128}$/.test(value.requestId) &&
    (value.action === 'board' || value.action === 'exit') &&
    (value.line === 1 || value.line === 2) && (value.cabin === 0 || value.cabin === 1);
}
export function isCableRideSnapshot(value: unknown): value is CableRideSnapshot {
  if (!object(value)) return false;
  return typeof value.rideId === 'string' && /^[a-f0-9]{32}$/.test(value.rideId) &&
    (value.line === 1 || value.line === 2) && (value.cabin === 0 || value.cabin === 1) &&
    typeof value.domain === 'string' && value.domain.length > 0 && value.domain.length <= 128 &&
    Number.isSafeInteger(value.domainRevision) && (value.domainRevision as number) >= 0 &&
    Number.isSafeInteger(value.boardedAt) && (value.boardedAt as number) >= 0 &&
    Number.isSafeInteger(value.rideEpochMs) && (value.rideEpochMs as number) >= 0;
}
export function isCableRideLanding(value: unknown): value is CableRideLanding {
  if (!object(value)) return false;
  return [value.east, value.north, value.height, value.yaw].every(v => typeof v === 'number' && Number.isFinite(v));
}

/** Display-only, derived from the same mounted service as the final decision.
 * The anchor is world-space: current boarding contact, or verified exit floor. */
export type CableDockOffer = Readonly<{action:CableRideAction;line:CableRideLine;cabin:CableRideCabin;
 domain:string;revision:number;anchor:CableRideLanding}>;
export function isCableDockOffer(v:unknown):v is CableDockOffer {
 return object(v)&&(v.action==='board'||v.action==='exit')&&(v.line===1||v.line===2)&&(v.cabin===0||v.cabin===1)
  &&typeof v.domain==='string'&&Number.isSafeInteger(v.revision)&&isCableRideLanding(v.anchor);
}
