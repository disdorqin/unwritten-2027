import type {SupportIndex} from './support';
import type {createTownD2R30Ropeway} from '../../../../tools/voxel-tavern/town-blockout/town-d2-r30-ropeway';
import {summitAssemblyAnchor} from '../../../../tools/voxel-tavern/town-blockout/main-summit-assembly';

type Ropeway = ReturnType<typeof createTownD2R30Ropeway>;
type CertifiedUpper = {ready: true; ropeway: Ropeway};

/** Register the four stationary treads and their rail contacts from the same
 * already-mounted, certified ropeway. No clock, ride, cabin or terrain owner.
 * Dispose this lease before retiring the source. Bounds only cull lookups. */
export function leaseOriginalUpperCableDocks(index: SupportIndex, upper: CertifiedUpper) {
  const r = upper.ropeway, anchor = summitAssemblyAnchor;
  const ids = new Set(r.decks.map(d => d.station + ':' + d.cabin));
  if (!upper.ready || !r.group.parent || !r.denseTowerMode || r.decks.length !== 4 ||
      !['cloud-deck:0','cloud-deck:1','summit:0','summit:1'].every(id=>ids.has(id)) ||
      r.decks.some(d=>d.interference || ![d.east,d.north,d.height].every(Number.isFinite))) {
    throw new Error('upper cable has no complete mounted dock source');
  }
  const releases: (()=>void)[] = [];
  const release = () => { while (releases.length) releases.pop()!(); };
  try {
    // One spatial provider per station, not per cabin: the two dock owners
    // share the canonical supportAt/blocked predicates and can overlap.
    for (const station of ['cloud-deck','summit'] as const) {
      const decks = r.decks.filter(d=>d.station===station);
      const east=decks.map(d=>d.east+anchor.east), north=decks.map(d=>d.north+anchor.north);
      const heights=decks.map(d=>d.height);
      // Four metres encloses each original 4.8 by 5 m rotated deck.
      const bounds={west:Math.min(...east)-4,east:Math.max(...east)+4,
        south:Math.min(...north)-4,north:Math.max(...north)+4,
        bottomH:Math.min(...heights),topH:Math.max(...heights)};
      const id='original-upper-cable-docks/'+station;
      releases.push(index.registerSurface({id,domainId:'summit',chunkId:id,bounds,
        sample(e,n) {
          if (!r.group.parent) return null;
          // Source's default radius is the canonical player's 27 cm, not a
          // zero-radius mesh sample that would expand usable deck edges.
          const h=r.supportAt(e-anchor.east,n-anchor.north);
          return h===undefined ? null : {heightH:h,normal:[0,0,1]};
        },
        blocksBody(q) {return !!r.group.parent && r.blocked(q.east-anchor.east,
          q.north-anchor.north,q.standH,q.radius,q.bodyHeight);}
      }));
    }
    return release;
  } catch (error) {release(); throw error;}
}
