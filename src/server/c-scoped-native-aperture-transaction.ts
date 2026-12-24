/** Common river/city owner transaction. A prepared S never claims live V/S.
 * Only an actual trusted native owner port can atomically replace and
 * read back an installed owner; this module cannot alter public routes. */
import type {ScopedApertureSource,CScopedFoot} from './c-scoped-aperture-readiness.js';
import {prepareScopedNativeApertureSupport,type NativeApertureSupport} from './c-scoped-native-aperture-support.mjs';
import {createScopedApertureAdmission,scopedApertureOwnerReadiness,type CScopedApertureHost,type CScopedMountedOwner} from '../presence/c-scoped-aperture-admission.js';
export type CScopedNativeOwnerPort=Readonly<{
 // All trusted host calls must be synchronous and atomic. A partial or
 // failed replacement remains closed; never publish merely prepared S.
 replace(source:ScopedApertureSource,support:NativeApertureSupport,generation:number):boolean;
 read():CScopedMountedOwner|undefined;
 ownsSupport(support:NativeApertureSupport,generation:number):boolean;
 beginDrain(generation:number):boolean;
 retire(generation:number):boolean;
}>;
type GuestPort=Omit<CScopedApertureHost,'readOwner'|'mountedStepSupports'>;
export function createScopedNativeApertureTransaction(modelsRoot:string,source:ScopedApertureSource,port:CScopedNativeOwnerPort,guests:GuestPort){
 let support:NativeApertureSupport|undefined,generation=0;
 function current(){
  const installed=port.read();
  return support&&installed&&installed.generation===generation&&port.ownsSupport(support,generation)&&scopedApertureOwnerReadiness(source,installed).ready?installed:undefined;
 }
 const admission=createScopedApertureAdmission(source,{
  ...guests,readOwner:current,
  mountedStepSupports:(_c,from,to,owner)=>current()?.generation===owner.generation&&support?.supportsStep(from,to)===true
 });
 function replace(next:number){
  if(support||!Number.isSafeInteger(next)||next<=generation)return false;
  // Existing durable receipts cannot be stranded by a new generation.
  if(guests.durableEntries().some(r=>r.group===source.group&&(
   r.generation!==next||r.domainId!==source.domainId||r.envelopeSha256!==source.envelopeSha256||
   r.registrySha256!==source.registrySha256||r.sourceRevisionSha256!==source.sourceRevisionSha256||r.newOwnerHash!==source.newOwnerHash)))return false;
  const prepared=prepareScopedNativeApertureSupport(modelsRoot,source);
  try{
   if(!port.replace(source,prepared,next)){prepared.dispose();return false;}
   // Ownership is checked independently from the native port write return.
   // If readback is partial, retain the lease closed for explicit recovery;
   // otherwise disposing a potentially installed live S would be unsafe.
   support=prepared;generation=next;
   return current()?.phase==='on';
  }catch(e){
   support=prepared;generation=next;throw e;
  }
 }
 function beginDrain(){
  return !!current()&&port.beginDrain(generation)&&current()?.phase==='drain';
 }
 function retire(){
  if(!support||!admission.canRetire()||!port.retire(generation))return false;
  if(port.read()?.phase!=='off'||port.ownsSupport(support,generation))return false;
  support.dispose();support=undefined;return true;
 }
 function supportsStep(principalId:string,from:CScopedFoot,to:CScopedFoot,now:number){
  return admission.permitsStep(principalId,from,to,now);
 }
 return Object.freeze({replace,beginDrain,retire,admit:admission.admit,supportsStep,releaseAtSource:admission.releaseAtSource});
}
