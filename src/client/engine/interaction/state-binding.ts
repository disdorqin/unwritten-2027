/**
 * A-R07: dynamic state binding — maps authoritative Presence state (props and
 * activity state) onto mounted semantic entities. This is a VISUAL projection
 * ONLY: the value source is always the server snapshot / authoritative action;
 * the client never invents or writes back gameplay truth.
 *
 * Uses the schema v1 `instance.stateBinding` + `anchor` contract. B's real
 * mirror-lake anchors (rotatingDisplay / tigerStoneFootpoint) and A's fixture
 * dynamic-door binding both flow through this single seam.
 */
import type { Entity } from 'playcanvas';
import type { PropState, Snapshot } from '../../../shared/protocol';

export interface BoundVisual {
  /** Stable state key from manifest, e.g. 'presence:tavern:door.front.state'. */
  binding: string;
  entity: Entity;
  /** Last applied authoritative value (opaque: props/quaternion/flags). */
  lastApplied: number;
  /** Most recent scalar state (e.g. door open ratio), observable for diagnostics. */
  scalarValue: number;
  anchorId?: string;
}

/**
 * Binds authoritative snapshot state to semantic visual entities. Never drives
 * movement, collision or the network — only transform/visibility of the visual.
 */
export class StateBindingRegistry {
  private readonly bindings = new Map<string, BoundVisual>();

  bind(binding: string, entity: Entity, anchorId?: string): void {
    if (!binding) throw new RangeError('state binding key required');
    this.bindings.set(binding, { binding, entity, lastApplied: 0, scalarValue: 0, anchorId });
  }

  unbind(binding: string): boolean { return this.bindings.delete(binding); }

  /**
   * Apply one authoritative snapshot. Props carry the server-owned quaternion;
   * we map a prop by id to any binding that references the same key suffix.
   */
  apply(snapshot: Snapshot, resolve?: (prop: PropState) => string | undefined): number {
    let applied = 0;
    const byKey = new Map<string, PropState>();
    for (const prop of snapshot.props) {
      const key = resolve?.(prop) ?? `prop:${prop.id}`;
      byKey.set(key, prop);
    }
    for (const [key, bound] of this.bindings) {
      const prop = byKey.get(key);
      if (!prop) continue;
      // Visual only: position + authored quaternion, no client physics.
      bound.entity.setPosition(prop.x, prop.y, prop.z);
      bound.entity.setLocalRotation(prop.qx, prop.qy, prop.qz, prop.qw);
      bound.lastApplied = snapshot.tick;
      applied++;
    }
    return applied;
  }

  /** Apply an explicit scalar activity state (e.g. door open ratio) to visibility. */
  applyScalar(binding: string, value: number, openThreshold = 0.5): boolean {
    const bound = this.bindings.get(binding);
    if (!bound) return false;
    bound.entity.enabled = value >= openThreshold;
    bound.scalarValue = value;
    bound.lastApplied = value;
    return true;
  }

  get size(): number { return this.bindings.size; }
  get(binding: string): BoundVisual | undefined { return this.bindings.get(binding); }
  clear(): void { this.bindings.clear(); }
}
