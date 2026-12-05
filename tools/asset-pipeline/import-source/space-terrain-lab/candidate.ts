import {initCosmos,type Planet} from './engines.ts';
import {createCanonicalTerrainLab} from './canonical.ts';
import {assertNewSphereScope,legacyGround,LEGACY_IDS} from './legacy.ts';
// Existing Node API stays source-compatible; browser uses canonical.ts.
export async function createTerrainLab(domainId:string,planetId:Planet['id']){
 assertNewSphereScope(domainId);await initCosmos();return createCanonicalTerrainLab(domainId,planetId);
}
export function protectedLegacyHeight(domainId:string){if(!LEGACY_IDS.some(id=>id===domainId))throw Error('not old domain');return legacyGround(domainId);}
