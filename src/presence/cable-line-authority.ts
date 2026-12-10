import {
  createZa36CableRepair,validZa36CableRepairState,
  type Za36CableRepairEvent,
  type Za36CableRepairLine,
  type Za36CableRepairState,
} from '../shared/za36-cable-repair.js';

/**
 * Cable line authority (branch window B, flag alignment spec of
 * 2026-11-21). The presence server holds ONE repair state machine per
 * line and is the only writer. Clients submit repair events; the
 * server applies them here and broadcasts the returned frame so every
 * client reconciles on `version`. The world-facing flags are derived,
 * never set directly:
 *
 *   cableLine1Open ⇔ line 1 stage === 'full-line'
 *   cableLine2Open ⇔ line 2 stage === 'full-line'
 *
 * 'one-station' (woken by an impact) is NOT open — it authorises the
 * single-station run only. Window D's line-2 instance consumes this
 * same authority; it must not keep a shadow repair state. Scope is
 * the server run in legacy mode; durable mode restores the same repair and dispatch epochs.
 */
export type CableLineFlags = Readonly<{ cableLine1Open: boolean; cableLine2Open: boolean }>;

export type CableLineFrame = Readonly<{
  type: 'cable-line';
  line: Za36CableRepairLine;
  version: number;
  stage: Za36CableRepairState['stage'];
  /** True only on the single frame where the line flips to full-line. */
  openedNow: boolean;
  /** Server wall epoch at the only transition to full-line, retained on hello. */
  openedAt: number | null;
  /** Server epoch of the first accepted wake/release, immutable across rooms. */
  wokeAt: number | null;
  flags: CableLineFlags;
}>;

export type CableLineCheckpoint=Readonly<{state:Za36CableRepairState;openedAt:number|null;wokeAt:number|null}>;
export type CableLineStorage=Readonly<{load():Readonly<Record<Za36CableRepairLine,CableLineCheckpoint>>|undefined;save(rows:Readonly<Record<Za36CableRepairLine,CableLineCheckpoint>>):void}>;
export function createCableLineAuthority(now:()=>number=Date.now,storage?:CableLineStorage) {
  const initial=storage?.load();
  if(initial)for(const line of [1,2] as const){
    const row=initial[line],validEpoch=(n:number|null)=>Number.isSafeInteger(n)&&n!>=0&&n!<=now();
    if(!row||!validZa36CableRepairState(row.state,line)||
      (row.state.stage==='dormant'?row.wokeAt!==null:!validEpoch(row.wokeAt))||
      (row.state.stage==='full-line'?(!validEpoch(row.openedAt)||row.openedAt!<row.wokeAt!):row.openedAt!==null))throw Error('Invalid durable cable epoch/state');
  }
  const lines={1:createZa36CableRepair(1,initial?.[1].state),2:createZa36CableRepair(2,initial?.[2].state)};
  const openedAt:Record<Za36CableRepairLine,number|null>={1:initial?.[1].openedAt??null,2:initial?.[2].openedAt??null};
  const wokeAt:Record<Za36CableRepairLine,number|null>={1:initial?.[1].wokeAt??null,2:initial?.[2].wokeAt??null};
  const checkpoint=(line:Za36CableRepairLine):CableLineCheckpoint=>({state:lines[line].snapshot(),openedAt:openedAt[line],wokeAt:wokeAt[line]});
  const save=()=>storage?.save({1:checkpoint(1),2:checkpoint(2)});
  // An in-hand counterweight is not an inventory grant across process death.
  // Return it to its original rack through the same reducer.
  const returned1=lines[1].returnCarriedWeight(),returned2=lines[2].returnCarriedWeight();
  if(returned1||returned2)save();
  function rollback(line:Za36CableRepairLine,row:CableLineCheckpoint){lines[line]=createZa36CableRepair(line,row.state);openedAt[line]=row.openedAt;wokeAt[line]=row.wokeAt;}
  const listeners = new Set<(frame: CableLineFrame) => void>();
  const localActor={};
  const weightOwners:Partial<Record<Za36CableRepairLine,object>>={};
  // A transient disk failure on disconnect must not strand an object-owned
  // weight forever. Retry on the next hello or repair, but never grant it.
  const pendingReturns=new Set<Za36CableRepairLine>();
  function returnDetached(line:Za36CableRepairLine){
    if(!pendingReturns.has(line))return true;
    const before=checkpoint(line);
    if(!lines[line].returnCarriedWeight())return false;
    try{save();}catch{rollback(line,before);return false;}
    pendingReturns.delete(line);delete weightOwners[line];publish(line,false);return true;
  }
  function publish(line:Za36CableRepairLine,opened:boolean){const accepted=frame(line,opened);for(const listener of [...listeners])listener(accepted);return accepted;}
  function flags(): CableLineFlags {
    return {
      cableLine1Open: lines[1].snapshot().stage === 'full-line',
      cableLine2Open: lines[2].snapshot().stage === 'full-line',
    };
  }

  function frame(line: Za36CableRepairLine, openedNow: boolean): CableLineFrame {
    const state = lines[line].snapshot();
    return { type: 'cable-line', line, version: state.version, stage: state.stage, openedNow, openedAt:openedAt[line], wokeAt:wokeAt[line], flags: flags() };
  }

  return {
    flags,
    subscribe(listener: (frame: CableLineFrame) => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    snapshot: (line: Za36CableRepairLine) => lines[line].snapshot(),
    snapshotFor(line:Za36CableRepairLine,actor:object){const s=lines[line].snapshot();return {...s,carriedBySelf:s.carriedWeight!==null&&weightOwners[line]===actor};},
    releaseActor(actor:object){for(const line of [1,2] as const)if(weightOwners[line]===actor){pendingReturns.add(line);returnDetached(line);}},
    /** The frame a newly connected client needs for one line. */
    hello: (line: Za36CableRepairLine) => {returnDetached(line);return frame(line,false);},
    /**
     * Apply one client repair event. Rejected events produce no frame
     * (nothing changed, nothing to broadcast); accepted events return
     * the frame to broadcast, with openedNow set exactly once per line.
     */
    applyEvent(line: Za36CableRepairLine, event: Za36CableRepairEvent, actor:object=localActor): CableLineFrame | undefined {
      if(!returnDetached(line))return undefined;
      if(event.kind==='hang-weight'&&weightOwners[line]!==actor)return undefined;
      const epoch=now();
      if(!Number.isSafeInteger(epoch)||epoch<0)return undefined;
      const before=checkpoint(line);
      const result = lines[line].apply(event);
      if (!result.accepted) return undefined;
      if(event.kind==='wake')wokeAt[line]=epoch;
      if(result.opened)openedAt[line]=epoch;
      try{save();}catch{rollback(line,before);return undefined;}
      if(event.kind==='take-weight')weightOwners[line]=actor;
      if(event.kind==='hang-weight')delete weightOwners[line];
      return publish(line,result.opened);
    },
  };
}

/**
 * Explicit operator release exception: use the original durable transition
 * once, after actual line-one certification. Does not claim a sled collision,
 * repair a fault, open the full line, or change line two.
 */
export function releaseWakeFront(authority:ReturnType<typeof createCableLineAuthority>,certified:boolean){
  if(!certified)throw Error('Front release wake requires certified mounted service');
  const state=authority.snapshot(1);
  if(state.stage!=='dormant')return false;
  if(!authority.applyEvent(1,{kind:'wake',impact:'sled'}))throw Error('Front release wake could not be persisted');
  return true;
}

/**
 * Service gate (总包 B2 canon): the cable car does not run at night —
 * even a fully repaired line is out of service inside the night
 * window, the mirror image of the night train that runs empty and on
 * time. Consumers must gate boarding on this, not on the flags alone.
 * awaiting-beacon is still service time (dusk, last runs).
 */
export function cableServiceOpen(flags: CableLineFlags, line: Za36CableRepairLine,
  phase: 'day' | 'awaiting-beacon' | 'night-window' | undefined): boolean {
  if (phase === 'night-window') return false;
  return line === 1 ? flags.cableLine1Open : flags.cableLine2Open;
}
