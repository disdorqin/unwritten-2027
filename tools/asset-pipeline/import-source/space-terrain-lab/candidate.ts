import {initCosmos,makeCJ,planets,type Region,type Planet} from './engines.ts';
import {PatchCache,meshHeightAt,meshSurfaceAt,workerData,stitchEdge,stitchEdges,familyKey,type Patch} from './patch.ts';
import {composeLandforms} from './landforms.ts';
import {assertNewSphereScope,legacyGround,LEGACY_IDS} from './legacy.ts';
// Isolated content contract, not a registry, renderer, movement controller or authority.
export async function createTerrainLab(domainId:string,planetId:Planet['id']){
 assertNewSphereScope(domainId);const p=planets.find(p=>p.id===planetId);if(!p)throw Error('unknown planet');
 await initCosmos();const engine=composeLandforms(makeCJ(p)),cache=new PatchCache();let disposed=false;
 function open(){if(disposed)throw Error('disposed');}
 return {domainId,planetId,engine:'cosmos',mountAllowed:false,authority:'none',
 patch(region:Region,res=65){open();return cache.get(engine,region,res);},
 // No physics support from an unloaded/far-only request.
 heightAt(patch:Patch,u:number,v:number,ready:boolean){open();if(!ready||patch.region.level<11||patch.family!==familyKey(engine))return undefined;return meshHeightAt(patch,u,v);},
 surfaceAt(patch:Patch,u:number,v:number,ready:boolean){open();if(!ready||patch.region.level<11||patch.family!==familyKey(engine))return undefined;return meshSurfaceAt(patch,u,v);},
 stitch:stitchEdge,stitchEdges,workerData,cacheStats:()=>({bytes:cache.bytes,hits:cache.hits,misses:cache.misses}),
 dispose(){if(!disposed){disposed=true;engine.dispose();cache.map.clear();cache.bytes=0;}}};
}
export function protectedLegacyHeight(domainId:string){if(!LEGACY_IDS.some(id=>id===domainId))throw Error('not old domain');return legacyGround(domainId);}
