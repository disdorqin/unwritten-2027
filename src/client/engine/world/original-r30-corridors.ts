/** Fixed R30 original corridor V/S for the existing transit domains.
 * The only game Host chooses owners and server portal readiness; this
 * merely supplies a byte-pinned registry and physical resource closure. */
import {loadCandidateRegistry,type CandidateEnvelope} from './candidate-registry';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {r30DepthLinks,type R30DepthLink} from '../../../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
export const originalR30CorridorsPin=Object.freeze({selectionId:'c-original-r30-corridors-r1',envelopeUri:'/models/world-v4/legacy/original-r30-corridors-r1/envelope.json',envelopeSha256:'5a065ac32d628eb060043d2fdb408db8a2120d805e483b4b66645517c8ca4e19'});
type Pin=CandidateEnvelope['resources'][number];
interface LinkRecord {
 id:string;domainId:string;chunkId:string;parameters:R30DepthLink;entryAllowed:false;
 floorTriangles:number;obstacleTriangles:number;renderMeshes:number;originalInstances:number;embeddedImages:number;
 colorBatches:{source:string;name:string;color:number[];count:number}[];visual:Pin;support:Pin;
}
export async function loadOriginalR30Corridors(options:Parameters<typeof loadCandidateRegistry>[1]={}){
 const {envelope,registry}=await loadCandidateRegistry(originalR30CorridorsPin,options);
 const {links}=envelope as CandidateEnvelope&{links:LinkRecord[]};
 if(!Array.isArray(links)||links.length!==r30DepthLinks.length||envelope.counts.chunks!==2||envelope.counts.instances!==2||envelope.resources.length!==4)throw Error('original corridor closure mismatch');
 const dependencies=new Map<string,readonly VerifiedVisualPin[]>();
 for(const link of r30DepthLinks){
  const record=links.find(r=>r.id===link.id),domainId='underground/link/'+link.id;
  if(!record||record.domainId!==domainId||record.entryAllowed!==false||JSON.stringify(record.parameters)!==JSON.stringify(link))throw Error('original corridor contract mismatch '+link.id);
  const c=registry.chunks.find(c=>c.chunkId===record.chunkId),i=c?.instances[0],a=i&&registry.sharedAssets?.[i.assetId];
  if(!c||c.domainId!==domainId||c.instances.length!==1||!a||a.visual.lods.length!==1||a.visual.lods[0].uri!==record.visual.uri||a.collision.uri!==record.support.uri||record.visual.kind!=='V'||record.support.kind!=='S')throw Error('original corridor resource mismatch '+link.id);
  for(const p of [record.visual,record.support])if(!envelope.resources.some(q=>q.uri===p.uri&&q.sha256===p.sha256&&q.bytes===p.bytes&&q.kind===p.kind))throw Error('original corridor pin mismatch');
  dependencies.set(record.visual.uri,Object.freeze([Object.freeze({...record.visual})]));
 }
 return {envelope,registry,links,visualDependencies:dependencies,entryAllowed:false as const,authority:'none' as const};
}
