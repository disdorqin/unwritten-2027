/**
 * Keeps the last authoritative source workset alive while an accepted target
 * domain is being prepared locally. This is a render/physics residency
 * transaction only: it never grants a domain or chooses a landing.
 */
export interface DomainFoot2D {
  east: number;
  north: number;
}

export interface AcceptedDomainTransition {
  sourceDomain: string;
  sourceFoot: DomainFoot2D;
  targetDomain: string;
}

export class DomainTransitionWorksets {
  private transition?: AcceptedDomainTransition;

  get pending(): AcceptedDomainTransition | undefined {
    return this.transition && {
      ...this.transition,
      sourceFoot: { ...this.transition.sourceFoot },
    };
  }

  /** Start only from a server-accepted domain change; duplicates are rejected. */
  accept(value: AcceptedDomainTransition): boolean {
    if (!value.sourceDomain || !value.targetDomain || value.sourceDomain === value.targetDomain || this.transition) return false;
    if (!Number.isFinite(value.sourceFoot.east) || !Number.isFinite(value.sourceFoot.north)) return false;
    this.transition = { ...value, sourceFoot: { ...value.sourceFoot } };
    return true;
  }

  activeDomains(currentDomain: string): ReadonlySet<string> {
    const domains = new Set([currentDomain]);
    if (this.transition && this.transition.targetDomain === currentDomain) domains.add(this.transition.sourceDomain);
    return domains;
  }

  domainFeet(currentDomain: string, currentFoot: DomainFoot2D): ReadonlyMap<string, DomainFoot2D> {
    const feet = new Map<string, DomainFoot2D>([[currentDomain, { ...currentFoot }]]);
    if (this.transition && this.transition.targetDomain === currentDomain) {
      feet.set(this.transition.sourceDomain, { ...this.transition.sourceFoot });
    }
    return feet;
  }

  /** Retire the source only after the target has certified support at landing. */
  completeWhenTargetReady(domain: string, targetReady: boolean): AcceptedDomainTransition | undefined {
    if (!targetReady || !this.transition || domain !== this.transition.targetDomain) return undefined;
    const completed = this.pending;
    this.transition = undefined;
    return completed;
  }
}
