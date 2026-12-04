/**
 * E06 network port: adapts the EXISTING Presence snapshots to PlayCanvas visuals.
 *
 * Hard boundary: no second server, no new protocol, no client-side authority.
 * The shared protocol.ts types are imported directly; WS/POLL, visitor identity,
 * domain ids, saves and the accepted-transition rules remain in the host.
 * This bridge only maps authoritative player state -> render entity transforms
 * and reports the mapping for diagnostics.
 */
import type { Entity } from 'playcanvas';
import type { PlayerState, Snapshot } from '../../../shared/protocol';

/** The only fields a visual bridge is allowed to apply to a remote player. */
export interface RemoteVisual {
  entity: Entity;
  lastTick: number;
}

/**
 * Maps authoritative snapshot players onto render entities keyed by player id.
 * Never writes back to the snapshot and never predicts movement.
 */
export class PresenceVisualBridge {
  private readonly remotes = new Map<number, RemoteVisual>();
  private lastTick = -1;
  private applied = 0;

  constructor(private readonly makeEntity: (player: PlayerState) => Entity) {}

  /** Apply one authoritative snapshot. Pure visual projection. */
  apply(snapshot: Snapshot): void {
    if (snapshot.tick < this.lastTick) return; // stale snapshots never roll visuals back
    this.lastTick = snapshot.tick;
    const seen = new Set<number>();
    for (const player of snapshot.players) {
      seen.add(player.id);
      let remote = this.remotes.get(player.id);
      if (!remote) {
        remote = { entity: this.makeEntity(player), lastTick: snapshot.tick };
        this.remotes.set(player.id, remote);
      }
      // Server authority uses world x/y/z directly; the render entity consumes
      // them as-is. No client-side collision or prediction is applied here.
      remote.entity.setPosition(player.x, player.y, player.z);
      remote.entity.setEulerAngles(0, player.yaw, 0);
      remote.lastTick = snapshot.tick;
      this.applied++;
    }
    for (const [id, remote] of this.remotes) {
      if (!seen.has(id)) { remote.entity.destroy(); this.remotes.delete(id); }
    }
  }

  get tick(): number { return this.lastTick; }
  get remoteCount(): number { return this.remotes.size; }
  get appliedCount(): number { return this.applied; }

  clear(): void {
    for (const remote of this.remotes.values()) remote.entity.destroy();
    this.remotes.clear();
    this.lastTick = -1;
  }
}
