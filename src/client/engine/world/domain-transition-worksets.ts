/**
 * Keeps the last authoritative source workset alive while an accepted target
 * domain is being prepared locally. This is a render/physics residency
 * transaction only: it never grants a domain or chooses a landing.
 */
export interface DomainFoot2D {
  east: number;
  north: number;
  height?: number;
  /** Preserve planner scope through speculative and accepted workset copies. */
  frameId?: string;
  roomId?: string;
  layerId?: string;
}

export interface AcceptedDomainTransition {
  sourceDomain: string;
  sourceFoot: DomainFoot2D;
  targetDomain: string;
  /** Server landing plus the canonical spatial scope resolved from the target registry. */
  targetFoot?: DomainFoot2D;
}

export interface DomainTransferPreflight {
  targetDomain: string;
  /** Explicit portal/anchor prediction only; never a server-accepted landing. */
  targetFoot: DomainFoot2D;
}

function isFiniteFoot(foot: DomainFoot2D): boolean {
  return Number.isFinite(foot.east) && Number.isFinite(foot.north)
    && (foot.height === undefined || Number.isFinite(foot.height));
}

export class DomainTransitionWorksets {
  private transition?: AcceptedDomainTransition;
  private preflight?: DomainTransferPreflight;
  private preflightIdentity?: symbol;
  /** An asynchronous preparation must still own this exact transaction. */
  get preparedTargetIdentity():symbol|undefined{return this.preflightIdentity;}

  get pending(): AcceptedDomainTransition | undefined {
    return this.transition && {
      ...this.transition,
      sourceFoot: { ...this.transition.sourceFoot },
      ...(this.transition.targetFoot ? { targetFoot: { ...this.transition.targetFoot } } : {}),
    };
  }

  get preparedTarget(): DomainTransferPreflight | undefined {
    return this.preflight && { ...this.preflight, targetFoot: { ...this.preflight.targetFoot } };
  }

  /** Prewarm only from an explicit portal target; this is not permission or a landing decision. */
  prepareTarget(currentDomain: string, value: DomainTransferPreflight): boolean {
    if (this.transition || this.preflight || !currentDomain || !value.targetDomain || value.targetDomain === currentDomain
      || !isFiniteFoot(value.targetFoot)) return false;
    this.preflight = { ...value, targetFoot: { ...value.targetFoot } };
    this.preflightIdentity=Symbol('domain-preflight');
    return true;
  }

  /** Clear speculative work immediately on transfer rejection/cancel. */
  cancelPreparedTarget(targetDomain?: string, identity?:symbol): boolean {
    if (!this.preflight || (targetDomain && this.preflight.targetDomain !== targetDomain)||identity!==undefined&&identity!==this.preflightIdentity) return false;
    this.preflight = undefined;
    this.preflightIdentity=undefined;
    return true;
  }

  /** Start only from a server-accepted domain change; duplicates are rejected. */
  accept(value: AcceptedDomainTransition): boolean {
    if (!value.sourceDomain || !value.targetDomain || value.sourceDomain === value.targetDomain || this.transition) return false;
    if (!isFiniteFoot(value.sourceFoot) || (value.targetFoot && !isFiniteFoot(value.targetFoot))) return false;
    this.transition = { ...value, sourceFoot: { ...value.sourceFoot },
      ...(value.targetFoot ? { targetFoot: { ...value.targetFoot } } : {}) };
    // Server landing is now authoritative. Drop the speculative portal pose;
    // the caller's next stream pump uses the accepted target foot instead.
    this.preflight = undefined;
    this.preflightIdentity=undefined;
    return true;
  }

  activeDomains(currentDomain: string): ReadonlySet<string> {
    const domains = new Set([currentDomain]);
    if (this.transition && this.transition.targetDomain === currentDomain) domains.add(this.transition.sourceDomain);
    if (this.preflight) domains.add(this.preflight.targetDomain);
    return domains;
  }

  domainFeet(currentDomain: string, currentFoot: DomainFoot2D): ReadonlyMap<string, DomainFoot2D> {
    const feet = new Map<string, DomainFoot2D>([[currentDomain, { ...currentFoot }]]);
    if (this.transition && this.transition.targetDomain === currentDomain) {
      if (this.transition.targetFoot) {
        feet.set(currentDomain, { ...currentFoot,
          ...(this.transition.targetFoot.frameId ? { frameId: this.transition.targetFoot.frameId } : {}),
          ...(this.transition.targetFoot.roomId ? { roomId: this.transition.targetFoot.roomId } : {}),
          ...(this.transition.targetFoot.layerId ? { layerId: this.transition.targetFoot.layerId } : {}) });
      }
      feet.set(this.transition.sourceDomain, { ...this.transition.sourceFoot });
    }
    if (this.preflight) feet.set(this.preflight.targetDomain, { ...this.preflight.targetFoot });
    return feet;
  }

  /** Retire the source only after the target has certified support at landing. */
  completeWhenTargetReady(domain: string, targetReady: boolean): AcceptedDomainTransition | undefined {
    if (!targetReady || !this.transition || domain !== this.transition.targetDomain) return undefined;
    const completed = this.pending;
    this.transition = undefined;
    return completed;
  }

  clear(): void {
    this.transition = undefined;
    this.preflight = undefined;
    this.preflightIdentity=undefined;
  }
}
