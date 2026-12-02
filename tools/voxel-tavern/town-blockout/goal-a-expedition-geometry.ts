import { GOAL_A_DOMAINS } from './alien-world/core/goal-a-domains.js';
import { blocked } from './alien-world/core/terrain-handoff.js';
import { createGoalADomainHost } from './alien-world/geometry/goal-a-domain-host.js';
import { supportAtRegion } from './alien-world/geometry/goal-a-region.js';
import { getGoalBExpeditionManifest } from './goal-b-expedition-manifest.js';
import type { GoalBExpeditionPolicyHost } from './goal-b-expedition-transfer-policy.js';

/** Server geometry port for the four GA21 rooms owned by A. No permission,
 * transport, player records, or scene attachment. One bounded cache per server. */
export function createGoalAExpeditionGeometry() {
  const rooms = new Map<string, ReturnType<typeof createGoalADomainHost>>();
  let disposed = false;

  function canStand(domainId: string, foot: { east: number; north: number; height: number }) {
    const scene = rooms.get(domainId)?.currentScene();
    if (!scene || ![foot.east, foot.north, foot.height].every(Number.isFinite)) return false;
    const { minEast, maxEast, minNorth, maxNorth } = scene.domain.bounds;
    if (foot.east < minEast || foot.east > maxEast || foot.north < minNorth || foot.north > maxNorth) return false;
    const support = supportAtRegion(scene, foot.east, foot.north, { footHeight: foot.height, maxRise: .025, maxDrop: .025 });
    return !!support && Math.abs(support.height - foot.height) <= .025 &&
      !blocked(scene.colliders, { ...foot, height: support.height }, .32, 1.7, true, .32);
  }

  function prepare(domainId: string) {
    if (disposed) return false;
    if (rooms.has(domainId)) return true;
    const domain = GOAL_A_DOMAINS.find(candidate => candidate.id === domainId);
    const manifest = getGoalBExpeditionManifest(domainId);
    if (!domain || manifest?.owner !== 'A' ||
        domain.sampleOrigin.east !== manifest.origin.east || domain.sampleOrigin.north !== manifest.origin.north ||
        !(['entry', 'return'] as const).every(key => domain[key].east === manifest[key].east &&
          domain[key].north === manifest[key].north && domain[key].yaw === manifest[key].yaw)) return false;
    const host = createGoalADomainHost();
    let ready = false;
    try {
      const result = host.prepare(domainId);
      if (result.status !== 'ready') return false;
      rooms.set(domainId, host);
      ready = canStand(domainId, result.info.entry) && canStand(domainId, result.info.return);
      return ready;
    } finally {
      if (!ready) {
        rooms.delete(domainId);
        host.dispose();
      }
    }
  }

  const resolvePlanetAnchor: GoalBExpeditionPolicyHost['resolvePlanetAnchor'] = (domainId, anchor) => {
    const scene = rooms.get(domainId)?.currentScene(), info = rooms.get(domainId)?.ready();
    if (!scene || !info || anchor.heightSource !== 'canonical-support') return;
    // Strategy inputs are sampling coordinates; accepted Presence feet stay room-local.
    const { east, north } = scene.domain.sampleOrigin;
    const foot = [info.entry, info.return].find(point => point.east + east === anchor.east &&
      point.north + north === anchor.north && point.yaw === anchor.yaw);
    if (foot && canStand(domainId, foot)) return { east: foot.east, north: foot.north, height: foot.height };
  };

  function step(domainId:string,from:{east:number;north:number;height:number},east:number,north:number){
    const scene=rooms.get(domainId)?.currentScene();
    if(!scene||!canStand(domainId,from)||![east,north].every(Number.isFinite))return;
    const distance=Math.hypot(east-from.east,north-from.north);
    if(distance>.35+1e-8)return;
    const {minEast,maxEast,minNorth,maxNorth}=scene.domain.bounds;
    let p=from;const count=Math.max(1,Math.ceil(distance/.04));
    for(let i=1;i<=count;i++){
      const e=from.east+(east-from.east)*i/count,n=from.north+(north-from.north)*i/count;
      if(e<minEast||e>maxEast||n<minNorth||n>maxNorth)return;
      const s=supportAtRegion(scene,e,n,{footHeight:p.height,maxRise:.22,maxDrop:.35});
      if(!s||blocked(scene.colliders,{east:e,north:n,height:s.height},.28,1.7,true,.22))return;
      p={east:e,north:n,height:s.height};
    }
    return p;
  }
  return Object.freeze({
    step,prepare, ready: (domainId: string) => rooms.has(domainId), resolvePlanetAnchor, canStand,
    dispose() {
      disposed = true;
      for (const host of rooms.values()) host.dispose();
      rooms.clear();
    },
  });
}
