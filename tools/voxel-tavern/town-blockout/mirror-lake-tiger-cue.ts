export type MirrorTigerCue = 'none' | 'loosened' | 'ring-glow';

type MirrorTigerZodiacState = Readonly<{
  domainId: string;
  stones: readonly Readonly<{id: string; phase: string}>[];
  sites: readonly Readonly<{
    id: string; available: boolean; preparationKind?: string; prepared: number; steps: number;
  }>[];
}>;

/** Only the current mounted server snapshot can present a preparation or ring cue. */
export function resolveMirrorTigerCue(state: MirrorTigerZodiacState | undefined, night: boolean): MirrorTigerCue {
  if (state?.domainId !== 'town') return 'none';
  const tiger = state.stones.find(stone => stone.id === 'tiger');
  if (tiger?.phase === 'ring') return night ? 'ring-glow' : 'none';
  if (tiger?.phase !== 'origin') return 'none';
  const site = state.sites.find(candidate => candidate.id === 'tiger');
  return site?.available && site.preparationKind === 'orbit' && site.steps === 3 && site.prepared >= site.steps
    ? 'loosened' : 'none';
}
