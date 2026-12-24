/** The isolated host owns the selected exact collision lease and V recipe.
 * A browser readiness report is never this host receipt or authorization. */
import type {ScopedApertureSource} from './c-scoped-aperture-readiness.js';
import type {CScopedMountedOwner} from '../presence/c-scoped-aperture-admission.js';
import type {NativeApertureSupport} from './c-scoped-native-aperture-support.mjs';
import type {CScopedNativeOwnerPort} from './c-scoped-native-aperture-transaction.js';
export function createIsolatedNativeApertureOwner(source:ScopedApertureSource):CScopedNativeOwnerPort{
 let installed:NativeApertureSupport|undefined,owner:CScopedMountedOwner|undefined;
 return Object.freeze({
  replace(s,support,generation){
   if(installed||s!==source||support.source!==s||support.nativeVisual.sha256!==s.nativeOwnerPins?.open.sha256||
      support.mode!=='open-review'||!support.sample(s.oldSafeFoot)||!support.sample(s.boundary)||!s.currentWire.routeFits)return false;
   installed=support;owner=Object.freeze({
    group:s.group,domainId:s.domainId,ownerChunk:s.ownerChunk,envelopeSha256:s.envelopeSha256,registrySha256:s.registrySha256,sourceSupportSha256:s.sourceSupportSha256,oldVisualSha256:s.oldVisualSha256,newVisualSha256:s.newVisualSha256,oldOwnerHash:s.oldOwnerHash,newOwnerHash:s.newOwnerHash,sourceRevisionSha256:s.sourceRevisionSha256,
    generation,phase:'on',nativeOriginalVisualSha256:s.nativeOwnerPins.original.sha256,nativeOpenVisualSha256:s.nativeOwnerPins.open.sha256,
    // Only the selected owner is installed in this isolated server route;
    // original geometry remains separate for ordinary guest paths.
    originalOldVRetired:true,originalOldSRetired:true,exactSourceSelectorsApplied:true,candidateVReady:true,candidateSReady:true,
    nativeOpenVisualReady:true,noDuplicateCompanionV:true,scopedCompanionSReady:true,neighborFrontiersSealed:true,routeOnlyFence:true
   });return true;
  },
  read(){return installed&&owner?.phase!=='off'&&installed.sample(source.oldSafeFoot)?owner:owner?.phase==='off'?owner:undefined;},
  ownsSupport(s,g){return installed===s&&owner?.generation===g&&owner.phase!=='off';},
  beginDrain(g){if(!installed||!owner||owner.generation!==g)return false;owner=Object.freeze({...owner,phase:'drain'});return true;},
  retire(g){if(!installed||!owner||owner.generation!==g||owner.phase!=='drain')return false;installed=undefined;owner=Object.freeze({...owner,phase:'off'});return true;}
 });
}
