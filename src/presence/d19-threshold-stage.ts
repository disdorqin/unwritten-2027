/** Server-owned actual selected resource lease. The validated source is
 * candidate-only forever; runtime mount permission belongs to this isolated
 * fleet epoch, not to the static bytes or a client assertion. */
import {randomUUID} from 'node:crypto';
import {SupportIndex} from '../client/engine/physics/support.js';
import {attachD19Threshold,type D09ExpeditionVerified} from '../shared/world-v4/space/d09-expedition-support.js';
import {D19_THRESHOLD_ASSET,D19_THRESHOLD_BERTH,D19_THRESHOLD_GRAPH,D19_THRESHOLD_PROOF,D19_THRESHOLD_REGISTRY,D19_THRESHOLD_SHIP,type D19ThresholdVerified} from '../shared/world-v4/space/d19-threshold-source.js';
import type {D19ThresholdBinding,D19ThresholdReadyIntent} from '../shared/world-v4/space/d19-threshold-wire.js';
export function createD19ThresholdStage(base:D09ExpeditionVerified,t:D19ThresholdVerified,epoch:number){
 if(t.proofVerified!==true||!Number.isSafeInteger(epoch)||epoch<1)throw Error('D19 original proof/epoch unavailable');
 const selected=attachD19Threshold(base,t),surfaces=selected.surfaces.slice(-2),index=new SupportIndex();
 const releases: (()=>void)[]=[];
 try{for(const s of surfaces)releases.push(index.registerSurface(s));}
 catch(e){for(const release of releases.reverse())release();throw e;}
 // A separately owned V resource holds the actual verified GLTF encoded
 // bytes (not only a SHA label); stage lifetime matches active server S.
 let visual:ArrayBuffer|undefined=t.visualBytes.slice(0);
 const binding:D19ThresholdBinding=Object.freeze({visualLease:'d19-v:'+epoch+':'+randomUUID(),supportLease:'d19-s:'+epoch+':'+randomUUID()});
 let retired=false;
 const active=()=>!retired&&!!visual&&visual.byteLength===t.visualBytes.byteLength&&surfaces.every(s=>index.hasRegisteredSurface(s));
 function retire(){if(retired)return;retired=true;visual=undefined;for(const release of releases.splice(0))release();}
 function matches(a:D19ThresholdReadyIntent){return active()&&a.ship==='expedition'&&a.epoch===epoch&&a.visualLease===binding.visualLease&&a.supportLease===binding.supportLease;}
 /** Other independently authenticated same-guest PC/seat/foot predicates
  * belong to the calling fleet host. Never export an inactive resource. */
 function lease(){if(!active())return;return Object.freeze({
  ship:D19_THRESHOLD_SHIP,berth:D19_THRESHOLD_BERTH,generation:epoch,selectionDigest:D19_THRESHOLD_REGISTRY,
  scope:'mounted-game',mountAllowed:true,candidateOnly:false,graph:D19_THRESHOLD_GRAPH,proof:D19_THRESHOLD_PROOF,
  visualPin:D19_THRESHOLD_ASSET.visualSha256,supportPin:D19_THRESHOLD_ASSET.supportSha256,...binding
 });}
 return {selected,binding,active,matches,lease,retire};
}
