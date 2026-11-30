/**
 * Walkable replacement segment for the east/north-east sweep of the central
 * spring-road ring. That sweep intersects the observatory hall's solid east
 * wing; this route skirts its northern footprint and rejoins the existing
 * ring. Geometry ownership stays with sky-city-island.ts / observatory-hall.
 */
export const skyCityRingHallBypass = Object.freeze([
  [10.8, 0],
  [8, -12],
  [12, -15],
  [20, -15],
  [24, -10],
  [24, 0],
  [18, 2],
  [10.8, 0],
] as const);

/** One lap in local island coordinates; call `step` on consecutive points. */
export function skyCityRingLap(): readonly (readonly [number, number])[] {
  const arcEnd = 5.5;
  const arcSegments = 24;
  const ring = Array.from({ length: arcSegments + 1 }, (_, index) => {
    const angle = arcEnd * index / arcSegments;
    return [Math.cos(angle) * 10.8, Math.sin(angle) * 10.8] as const;
  });
  return [...ring, ...skyCityRingHallBypass.slice(1)];
}
