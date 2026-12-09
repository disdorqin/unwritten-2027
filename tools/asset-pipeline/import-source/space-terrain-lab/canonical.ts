import {makeCJ,planets,type Region,type Planet} from './cosmos-core.ts';
import {PatchCache,meshHeightAt,meshSurfaceAt,workerData,stitchEdge,stitchEdges,familyKey,type Patch} from './patch.ts';
import {composeLandforms} from './landforms.ts';
import {assertNewSphereScope} from './sphere-scope.ts';
// Caller must initialize the single pinned Cosmos WASM before constructing.
export function createCanonicalTerrainLab(domainId:string,planetId:Planet['id']){
 assertNewSphereScope(domainId);const p=planets.find(p=>p.id===planetId);if(!p)throw Error('unknown planet');
 const engine=composeLandforms(makeCJ(p)),cache=new PatchCache();let disposed=false;
 function open(){if(disposed)throw Error('disposed');}
 return {domainId,planetId,engine:'cosmos' as const,mountAllowed:false as const,authority:'none' as const,
 patch(region:Region,res=65){open();return cache.get(engine,region,res);},
 heightAt(patch:Patch,u:number,v:number,ready:boolean){open();if(!ready||patch.region.level<11||patch.family!==familyKey(engine))return undefined;return meshHeightAt(patch,u,v);},
 surfaceAt(patch:Patch,u:number,v:number,ready:boolean){open();if(!ready||patch.region.level<11||patch.family!==familyKey(engine))return undefined;return meshSurfaceAt(patch,u,v);},
 stitch:stitchEdge,stitchEdges,workerData,cacheStats:()=>({bytes:cache.bytes,hits:cache.hits,misses:cache.misses,evictions:cache.evictions,entries:cache.map.size,limit:cache.limit}),
 dispose(){if(!disposed){disposed=true;engine.dispose();cache.map.clear();cache.bytes=0;}}};
}
