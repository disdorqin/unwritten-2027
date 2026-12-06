/** D19 v2 source-bound adapter to the existing expedition interlocks.
 * The caller is the sole trusted host. This is a proposal, never a grant.
 * All readbacks are an atomic host snapshot at the supplied revision.
 * The host MUST recheck that revision and lease identity when applying it. */
import {createExpeditionInterlockCatalog,checkExpeditionOperation} from './expedition-interlocks.ts';
import type {ExpeditionBinding,ExpeditionHostReadback,ExpeditionOperation} from './expedition-interlocks.ts';
import type {ENH} from './system.ts';
export const THRESHOLD_GRAPH='d19-real-berth-x01-threshold-v2';
export const THRESHOLD_PROOF='c24fa13522345544f4838fcc73820cf7f6efd640b4deca2d85354f343906455d';
export const THRESHOLD_ASSET=Object.freeze({assetId:'uw.space.d19-threshold-v2.x01-expedition',revision:'50602405e777284d',visualSha256:'50602405e777284da2dbb6289922da803806d5c7df6673407f9214afd5cf5c91',supportSha256:'cdfb66d437881beff2f53639f2ed7ae9d4e8bb0b638d21c48aa401cc1fd772cb'});
const freezeV=(v:ENH)=>Object.freeze([...v]) as ENH;
const ROOT=freezeV([64,64,25.82]),COCKPIT=freezeV([64.92,68.53,25.900032]),GROUND=freezeV([64,46.76,22.1007919]);
const finite=(p:unknown):p is ENH=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite);
const near=(a:ENH,b:ENH,eps:number)=>Math.hypot(...a.map((x,i)=>x-b[i]))<=eps;
const id=(v:unknown)=>typeof v==='string'&&/^[A-Za-z0-9_.:-]{1,128}$/.test(v);
type FootFrame='station-assembly-enh'|'candidate-x01-chart-enh';
export interface ThresholdLeaseReadback {
 readonly shipId:string;readonly generation:number;readonly revision:number;
 readonly assetId:string;readonly assetRevision:string;
 readonly visualSha256:string;readonly supportSha256:string;
 readonly visualLeaseId:string;readonly supportLeaseId:string;
 readonly visualReady:boolean;readonly supportReady:boolean;
 readonly visualRootENH:ENH;readonly supportRootENH:ENH;
 readonly visualYawRadians:number;readonly supportYawRadians:number;
 readonly frame:FootFrame;
}
type Occupant=ExpeditionHostReadback['occupants'][number]&{readonly footFrame:FootFrame;readonly acceptedFootSupportReady:boolean};
export interface ThresholdHostReadback extends ExpeditionHostReadback {
 readonly sourceProofDigest:string;readonly occupancyComplete:boolean;
 readonly occupants:readonly Occupant[];
 readonly threshold:ThresholdLeaseReadback;
}
export function createThresholdExpeditionCatalog(selectionDigest:string,sourceProofDigest:string){
 if(sourceProofDigest!==THRESHOLD_PROOF)throw Error('threshold source proof mismatch');
 const base=createExpeditionInterlockCatalog({graphRevision:THRESHOLD_GRAPH,selectionDigest,berthENH:[274,444,-6],freeAirTopENH:[274,444,428],hoverENH:[64,64,25.92],contactENH:ROOT,cockpitFootENH:COCKPIT,groundFootENH:GROUND});
 return Object.freeze({base,sourceProofDigest:THRESHOLD_PROOF,asset:THRESHOLD_ASSET});
}
export type ThresholdExpeditionCatalog=ReturnType<typeof createThresholdExpeditionCatalog>;
export function checkThresholdExpeditionOperation(c:ThresholdExpeditionCatalog,b:ExpeditionBinding,op:ExpeditionOperation,readHost:(binding:Readonly<ExpeditionBinding>)=>ThresholdHostReadback|null){
 // Do not accept a structurally forged catalogue with the right proof
 // label but old datum or graph. Re-derive the immutable source constants.
 const expected=createThresholdExpeditionCatalog(c.base.selectionDigest,c.sourceProofDigest);
 if(c.base.graphRevision!==THRESHOLD_GRAPH||!c.asset||Object.keys(THRESHOLD_ASSET).some(k=>c.asset[k as keyof typeof THRESHOLD_ASSET]!==THRESHOLD_ASSET[k as keyof typeof THRESHOLD_ASSET])||
  (['berthENH','freeAirTopENH','hoverENH','contactENH','cockpitFootENH','groundFootENH'] as const).some(k=>!finite(c.base[k])||!near(c.base[k],expected.base[k],1e-9)))throw Error('threshold catalog identity mismatch');
 let keys:Readonly<{visualLeaseId:string;supportLeaseId:string}>|undefined;
 const intent=checkExpeditionOperation(expected.base,b,op,binding=>{
  const h=readHost(binding);
  if(!h||h.sourceProofDigest!==THRESHOLD_PROOF||h.occupancyComplete!==true)throw Error('threshold proof/occupancy not confirmed');
  if(!['berth','free-air-top','hover','contact'].includes(h.stance)||!finite(h.localDatum))throw Error('invalid datum');
  const frame:FootFrame=h.stance==='berth'||h.stance==='free-air-top'?'station-assembly-enh':'candidate-x01-chart-enh';
  const t=h.threshold;
  if(!t||t.shipId!==binding.shipId||t.generation!==binding.generation||t.revision!==binding.revision||
   t.assetId!==THRESHOLD_ASSET.assetId||t.assetRevision!==THRESHOLD_ASSET.revision||
   t.visualSha256!==THRESHOLD_ASSET.visualSha256||t.supportSha256!==THRESHOLD_ASSET.supportSha256||
   !id(t.visualLeaseId)||!id(t.supportLeaseId)||t.visualLeaseId===t.supportLeaseId||t.visualReady!==true||t.supportReady!==true||
   t.frame!==frame||!finite(t.visualRootENH)||!finite(t.supportRootENH)||!near(t.visualRootENH,h.localDatum,1e-8)||!near(t.supportRootENH,h.localDatum,1e-8)||
   t.visualYawRadians!==0||t.supportYawRadians!==0)throw Error('threshold V/S identity or stance mismatch');
  // Actual accepted cockpit foot is expressed in the current exact stance
  // frame, never a chart foot reused as a station/hover position.
  const cockpit:ENH=[h.localDatum[0]+COCKPIT[0]-ROOT[0],h.localDatum[1]+COCKPIT[1]-ROOT[1],h.localDatum[2]+COCKPIT[2]-ROOT[2]];
  if(!Array.isArray(h.occupants)||h.occupants.length===0||h.occupants.some(o=>!o||!finite(o.acceptedFootENH)||o.footFrame!==frame||o.acceptedFootSupportReady!==true||
   (o.place==='cockpit'&&!near(o.acceptedFootENH,cockpit,.15))))throw Error('accepted occupancy frame/support mismatch');
  keys=Object.freeze({visualLeaseId:t.visualLeaseId,supportLeaseId:t.supportLeaseId});
  return h;
 });
 if(!keys)throw Error('missing threshold lease identity');
 return Object.freeze({...intent,sourceProofDigest:THRESHOLD_PROOF,thresholdAsset:THRESHOLD_ASSET,thresholdLeases:keys});
}
