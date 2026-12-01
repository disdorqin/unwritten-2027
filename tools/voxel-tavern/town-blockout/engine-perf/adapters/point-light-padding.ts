/** Pad a changing light list without dropping contributors. Reuse already
 * excluded non-shadow point lights as zero-intensity slots; no scene objects,
 * photon contribution, shader patch, or max-light cap is introduced. */
export function pointLightPadding(eligible: number, excluded: number): number {
  const bucketSize = 8;
  const active = eligible - excluded;
  return Math.min(excluded, (bucketSize - active % bucketSize) % bucketSize);
}
