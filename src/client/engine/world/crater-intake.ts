/** C's compiled Q1 crater candidate. Original donor V is pinned, S is
 * rebuilt from exact R30 ground + builder boxes. No admission or server state. */
import {loadCandidateRegistry} from './candidate-registry';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
export const craterR1Pin=Object.freeze({
 selectionId:'c-crater-r1',
 envelopeUri:'/models/world-v4/legacy/c/crater-r1/envelope.json',
 envelopeSha256:'3150e7d89d7e2c669738ba72fef28dc65a33d792e2b418652842217fb8d73898'
});
export async function loadCraterIntake(options:Parameters<typeof loadCandidateRegistry>[1]={}){
 const selected=await loadCandidateRegistry(craterR1Pin,options);
 const visualDependencies=new Map<string,readonly VerifiedVisualPin[]>();
 for(const pin of selected.envelope.resources)if(pin.kind==='V')visualDependencies.set(pin.uri,[{uri:pin.uri,bytes:pin.bytes,sha256:pin.sha256}]);
 return {...selected,visualDependencies};
}
/** Resource prefetch only, not crossing or entry authority. */
export const craterActivation=(domain:string,p:{east:number;north:number})=>domain==='crater'||domain==='town'&&p.east<=100&&p.north>=0&&p.north<=544;
