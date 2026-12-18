/** Original south gate dressing and its authored blocker geometry.
 * The separate north-wall R2 selection repairs the original invalid pier.
 * Neither selection grants climb, lookout, or domain authority. */
import {loadCandidateRegistry} from './candidate-registry';
import eastCliff from '../../../shared/world-v4/original-rear-east-cliff-pins.json';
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

export const nearOriginalRearEastCliff=({east,north,height}:{east:number;north:number;height:number})=>
 east>=800&&east<=1000&&north>=1700&&north<=1900&&height>=460&&height<=630;
export async function loadOriginalRearEastCliff(options:Parameters<typeof loadCandidateRegistry>[1]={}){
 const [head,body,visual,support]=eastCliff.pins;
 const {envelope,registry}=await loadCandidateRegistry({selectionId:eastCliff.selectionId,envelopeUri:head.uri,envelopeSha256:head.sha256},options);
 const chunk=registry.chunks[0],asset=registry.sharedAssets?.[eastCliff.assetId];
 const matches=([pin,kind]:[typeof visual,'V'|'S'])=>envelope.resources.some(r=>r.kind===kind&&r.uri===pin.uri&&r.bytes===pin.bytes&&r.sha256===pin.sha256);
 if(envelope.scope!=='indexed-review-only'||registry.domainId!=='summit'||envelope.counts.chunks!==1||envelope.counts.resources!==2||
    envelope.registryUri!==body.uri||envelope.registrySha256!==body.sha256||envelope.registryBytes!==body.bytes||
    chunk?.chunkId!==eastCliff.chunkId||chunk.instances.length!==1||chunk.instances[0].assetId!==eastCliff.assetId||
    !asset?.collision.supportRequired||!matches([visual,'V'])||!matches([support,'S']))throw Error('rear east cliff selection mismatch');
 const visualDependencies=new Map<string,readonly VerifiedVisualPin[]>([[visual.uri,[{...visual,kind:'V'}]]]);
 return {registry,visualDependencies};
}
