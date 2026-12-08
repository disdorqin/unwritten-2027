/** Byte-pinned original town office. Only D may select the owner and activate
 * original zodiac/server activity state; this is detached resource intake. */
import {loadCandidateRegistry,type CandidateEnvelope} from './candidate-registry';
import type {VerifiedVisualPin} from '../assets/verified-texture-pool';
import {townOfficeCellar,cellarToWorld,officeCellarSteps} from '../../../shared/town-office-cellar';
export const originalTownOfficePin=Object.freeze({selectionId:'c-original-town-office-r1',envelopeUri:'/models/world-v4/legacy/original-town-office-r1/envelope.json',envelopeSha256:'8ae1410df10aaf702170f2c5cd85df544aab44532213995ab4075e3adbf7fbc9'});
type Foot={east:number;north:number;height:number};
type OfficeEnvelope=CandidateEnvelope&{placement:number[];floors:number;blockers:number;originalInstances:number;embeddedImages:number;batches:{name:string;count:number}[];socketPoints:Foot[];cellar:{guide:Foot;stand:Foot;stone:Foot;steps:Foot[]}};
export async function loadOriginalTownOffice(options:Parameters<typeof loadCandidateRegistry>[1]={}){
 const result=await loadCandidateRegistry(originalTownOfficePin,options),e=result.envelope as OfficeEnvelope;
 const expected={guide:cellarToWorld(townOfficeCellar.guide),stand:cellarToWorld(townOfficeCellar.stand),stone:cellarToWorld(townOfficeCellar.stone),steps:officeCellarSteps().map(s=>cellarToWorld({x:s.x,y:s.top,z:s.z}))};
 if(e.floors!==21||e.blockers!==106||e.originalInstances!==2108||e.embeddedImages!==2||e.socketPoints.length!==12||JSON.stringify(e.placement)!=='[190,227,12]'||JSON.stringify(e.cellar)!==JSON.stringify(expected)||result.registry.chunks[0]?.domainId!=='town'||e.resources.length!==2)throw Error('original town-office closure mismatch');
 const p=e.resources.find(r=>r.kind==='V')!;
 return {...result,envelope:e,visualDependencies:new Map<string,readonly VerifiedVisualPin[]>([[p.uri,Object.freeze([Object.freeze({...p})])]]),entryAllowed:false as const,authority:'none' as const};
}
