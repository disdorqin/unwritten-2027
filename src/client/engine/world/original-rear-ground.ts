/** Exact original D2 cut ground + A/B road treads. This is only a detached
 * review resource selection; the sole Host must still supply all original
 * obstacle/semantic owners and the authoritative same-foot gate. */
import {loadCandidateRegistry} from './candidate-registry';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
export const originalRearGroundPin=Object.freeze({selectionId:'original-rear-ground-r1',envelopeUri:'/models/world-v4/legacy/original-rear-ground-r1/envelope.json',envelopeSha256:'a0032a5e6e3fee426d9c7d026e183738e48c152434cf4d786bd99936f56640f5'});
export async function loadOriginalRearGround(options:Parameters<typeof loadCandidateRegistry>[1]={}){
 const {envelope,registry}=await loadCandidateRegistry(originalRearGroundPin,options);
 if(envelope.scope!=='indexed-review-only'||envelope.counts.chunks!==104||envelope.counts.resources!==208||registry.domainId!=='summit'||registry.chunks.some(c=>c.domainId!=='summit'||!c.chunkId.startsWith('original-rear-ground/')||c.instances.length!==1||c.assetIds?.length!==1||JSON.stringify(c.instances[0].transform)!=='{"position":[300,676,0],"rotation":[0,0,0,1],"scale":[1,1,1]}'))throw Error('rear ground selection mismatch');
 const visualDependencies=new Map<string,readonly VerifiedVisualPin[]>();
 for(const p of envelope.resources)if(p.kind==='V')visualDependencies.set(p.uri,Object.freeze([Object.freeze({...p})]));
 return {envelope,registry,visualDependencies,entryAllowed:false as const,authority:'none' as const};
}
