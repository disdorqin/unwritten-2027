/** Existing original registered underground route domains. This list allows
 * projection of an authenticated recovery ticket only, not domain admission.
 * The target camp, exact foot, prepared V/S and server CAS remain required. */
const sources=new Set(['underground/mine','underground/crystal','underground/mine-2','underground/warrior-city','underground/palace','underground/link/minus140-to-minus165','underground/link/minus165-to-minus190']);
export function originalUndergroundRecoverySource(domain:string){return sources.has(domain)}
