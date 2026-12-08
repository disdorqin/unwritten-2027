/** Original south gate dressing and its authored blocker geometry.
 * The north-wall source has an invalid pier collider and remains HOLD. */
import {loadCandidateRegistry} from './candidate-registry';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
export const originalRearEntryPin=Object.freeze({selectionId:'original-rear-entry-northwall-r1',envelopeUri:'/models/world-v4/legacy/original-rear-entry-northwall-r1/envelope.json',envelopeSha256:'410ed7550a7d30b049ffa2b27ea973de61d735e40c65ffb4ad4db697e4581d46'});
export async function loadOriginalRearEntry(options:Parameters<typeof loadCandidateRegistry>[1]={}){
 const {envelope,registry}=await loadCandidateRegistry(originalRearEntryPin,options);
 if(envelope.scope!=='indexed-review-only'||envelope.counts.chunks!==1||envelope.counts.resources!==2||registry.domainId!=='summit'||registry.chunks[0]?.chunkId!=='original-rear-props/south-entry'||registry.chunks[0].instances.length!==1||registry.sharedAssets![registry.chunks[0].assetIds![0]].collision.supportRequired)throw Error('rear entry selection mismatch');
 const visualDependencies=new Map<string,readonly VerifiedVisualPin[]>();
 for(const p of envelope.resources)if(p.kind==='V')visualDependencies.set(p.uri,Object.freeze([Object.freeze({...p})]));
 return {envelope,registry,visualDependencies,entryAllowed:false as const,authority:'none' as const};
}
