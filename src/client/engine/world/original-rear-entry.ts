/** Original south gate dressing and its authored blocker geometry.
 * The separate north-wall R2 selection repairs the original invalid pier.
 * Neither selection grants climb, lookout, or domain authority. */
import {loadCandidateRegistry} from './candidate-registry';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
export const originalRearEntryPin=Object.freeze({selectionId:'original-rear-entry-northwall-r1',envelopeUri:'/models/world-v4/legacy/original-rear-entry-northwall-r1/envelope.json',envelopeSha256:'410ed7550a7d30b049ffa2b27ea973de61d735e40c65ffb4ad4db697e4581d46'});
export const originalRearNorthWallPin=Object.freeze({selectionId:'original-rear-northwall-r2',envelopeUri:'/models/world-v4/legacy/original-rear-northwall-r2/envelope.json',envelopeSha256:'49e2ed33bc671d1a16324e34517555ff094529edd9084e09c1ea8920b7c788eb'});
async function loadProps(pin:typeof originalRearEntryPin|typeof originalRearNorthWallPin,chunkId:string,options:Parameters<typeof loadCandidateRegistry>[1]){
 const {envelope,registry}=await loadCandidateRegistry(pin,options);
 if(envelope.scope!=='indexed-review-only'||envelope.counts.chunks!==1||envelope.counts.resources!==2||registry.domainId!=='summit'||registry.chunks[0]?.chunkId!==chunkId||registry.chunks[0].instances.length!==1||registry.sharedAssets![registry.chunks[0].assetIds![0]].collision.supportRequired)throw Error('rear entry selection mismatch');
 const visualDependencies=new Map<string,readonly VerifiedVisualPin[]>();
 for(const p of envelope.resources)if(p.kind==='V')visualDependencies.set(p.uri,Object.freeze([Object.freeze({...p})]));
 return {envelope,registry,visualDependencies,entryAllowed:false as const,authority:'none' as const};
}
export function loadOriginalRearEntry(options:Parameters<typeof loadCandidateRegistry>[1]={}){return loadProps(originalRearEntryPin,'original-rear-props/south-entry',options)}
export function loadOriginalRearNorthWall(options:Parameters<typeof loadCandidateRegistry>[1]={}){return loadProps(originalRearNorthWallPin,'original-rear-props/north-wall',options)}
