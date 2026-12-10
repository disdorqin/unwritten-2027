/** SERVER/candidate placement projection, not an admission or download API.
 * Resolve BEFORE acquiring an instance and share one returned transform across
 * the actual craft, gear V/S, ramp V/S and route. Caller retains PC-before-download
 * gate and sole host's live mount decision; the frozen selection is NOT mountable.
 * Validate original terrain+body sweeps: python tests/world-v4/space/verify-d19-x02-rotated-stance.py
 * Per large craft: 423 overhead rays, 2520 ramp body sweeps, 1566 terrain body
 * sweeps in both directions. Static checks do not sign a seat, flight or return.
 */
import {createHash} from 'node:crypto';
const packet='assets-source/world-v4/review-d6-pre/d19-kit-x02-rotated-receipt.json';
const sha=b=>createHash('sha256').update(b).digest('hex');
export function originalX02LargeStance(device,site,role,read){
 if(device!=='pc'||site!=='candidate-x02'||!['expedition','transport-engineering'].includes(role))return;
 const b=read(packet);if(sha(b)!=='61eedd35ac8ae0fba4fd19421c9c0e7d9bce8690ba76056e95a9f644ee1195da')throw Error('X02 rotated packet SHA mismatch');
 const result=JSON.parse(b.toString('utf8'));const r=result.rows.find(s=>s.role===role);
 if(!r||result.candidateOnly!==true||result.mountAllowed!==false||r.mountAllowed!==false||r.rampCertified!==true)throw Error('X02 unexpected scope');
 // Gear and ramp have the original finite support surfaces. Returning the same
 // body transform to cockpit/gear avoids mixing zero-yaw hatch and reversed ramp.
 return {candidateOnly:true,mountAllowed:false,craftAndGear:{position:r.gearPlacementENH,rotation:r.rotationENH,scale:[1,1,1]},gearId:r.gearAsset,gearSha:r.gearSha256,
 ramp:r.rampTransformENH,rampId:r.rampAsset,rampSha:r.rampSha256,ground:r.groundContinuationWorldENH};
}
