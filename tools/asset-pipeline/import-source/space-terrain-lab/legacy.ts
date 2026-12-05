// Existing world coordinates are deliberately not remapped onto an experimental sphere.
import {GOAL_A_DOMAINS,createGoalADomainSampler} from '../../../voxel-tavern/town-blockout/alien-world/core/goal-a-domains.ts';
import {PLANET_SPECS,PLANET_BOUNDS,createTerrainSampler,buildTerrainChunk,supportOnChunk,type TerrainChunk} from '../../../voxel-tavern/town-blockout/alien-world/core/index.ts';
import {getGoalBExpeditionManifest} from '../../../voxel-tavern/town-blockout/goal-b-expedition-manifest.ts';
export const LEGACY_IDS=['alien-red-landing','alien-red-quarry','alien-garden-dome','alien-garden-isles','alien-signal-relay','alien-signal-observatory'] as const;
export function assertNewSphereScope(domainId:string){if(!domainId.startsWith('lab-new-')||LEGACY_IDS.some(id=>id===domainId))throw Error('new sphere cannot replace an old domain or unknown scope');}
export function legacyGround(domainId:string){
 if(!LEGACY_IDS.some(id=>id===domainId))throw Error('not a fixed old domain');
 const a=GOAL_A_DOMAINS.find(x=>x.id===domainId),b=getGoalBExpeditionManifest(domainId);
 if(!a&&!b)throw Error('missing old domain manifest');
 const sampler=a?createGoalADomainSampler(a):createTerrainSampler({...PLANET_SPECS['floating-garden'],bounds:PLANET_BOUNDS,originEast:b!.origin.east,originNorth:b!.origin.north});
 const tiles=new Map<string,TerrainChunk>();
 return {sampler,entry:a?.entry??b!.entry,return:a?.return??b!.return,pois:a?.pois??b!.pois,
 heightAt(east:number,north:number){if(!Number.isFinite(east)||!Number.isFinite(north)||east<0||east>512||north<0||north>512)return undefined;
 const x=Math.min(7,Math.floor(east/64)),z=Math.min(7,Math.floor(north/64)),key=x+'/'+z;
 let tile=tiles.get(key);if(!tile){tile=buildTerrainChunk(sampler,{x,z},2);tiles.set(key,tile);}
 return supportOnChunk(tile,east,north)?.height;},dispose(){tiles.forEach(c=>c.dispose());tiles.clear();}};
}
