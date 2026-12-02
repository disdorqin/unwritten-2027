import {resolveOrbitalGateTravel,type OrbitalGatePose} from '../../../src/presence/orbital-gates';
import type {WorldTransferPolicy} from '../../../src/presence/world-domain-transfer-router';
import type {createMountedPresenceSky} from './mounted-presence-sky';
import type {createGoalBMountedExpedition} from './goal-b-mounted-expedition';
/** Original starport/S-1 gate, bound to the actual Y750 island tower
 * and the original docking cabin. The separate core gate is NOT installed
 * here. No key, log page, zodiac, dream or chapter state is produced. */
export function createGoalBMountedOrbitalGate(sky:ReturnType<typeof createMountedPresenceSky>,ship:ReturnType<typeof createGoalBMountedExpedition>,
 authorized:(id:string,direction:'enter'|'return')=>boolean):WorldTransferPolicy{
 return {
  accepts:(s,t)=>s==='sky'&&t==='weiyang-hub'||s==='weiyang-hub'&&t==='sky',
  async resolve(r,id){
   const entering=r.sourceDomain==='sky'&&r.targetDomain==='weiyang-hub',returning=r.sourceDomain==='weiyang-hub'&&r.targetDomain==='sky';
   if(!id||r.principalId!==id||(!entering&&!returning))return {kind:'rejected',reason:'locked'};
   const direction=entering?'enter':'return';
   const sourceOk=()=>entering?sky.atOrbitalApproach(r.acceptedPose):ship.atDockingApproach(r.acceptedPose);
   if(!authorized(id,direction))return {kind:'rejected',reason:'locked'};
   if(!sourceOk())return {kind:'rejected',reason:'out-of-reach'};
   if(entering&&!await ship.prepare('weiyang-hub'))return {kind:'rejected',reason:'unavailable'};
   const ground=sky.orbitalApproach(),airlock=ship.dockingApproach();
   const pose=(p:typeof ground,yaw:number):OrbitalGatePose|undefined=>p&&({...p,yaw});
   const result=resolveOrbitalGateTravel({gate:'starport',direction},{site:entering?'starport':'airlock',pose:r.acceptedPose},{
    isOpen:gate=>gate==='starport'&&authorized(id,direction),
    isAtOpening:(endpoint,p)=>endpoint==='starport-ground'?sky.atOrbitalApproach(p):endpoint==='starport-airlock'&&ship.atDockingApproach(p),
    landingAt:endpoint=>{
     const landing=endpoint==='starport-ground'?pose(ground,Math.PI):endpoint==='starport-airlock'?pose(airlock,Math.PI):undefined;
     return landing?{site:endpoint==='starport-ground'?'starport':'airlock',pose:landing}:undefined;
    },
    isLegalLanding:(endpoint,p)=>endpoint==='starport-ground'?sky.atOrbitalApproach(p):endpoint==='starport-airlock'&&ship.atDockingApproach(p),
   });
   if(!result.ok)return {kind:'rejected',reason:result.reason};
   return {kind:'accepted',targetDomain:r.targetDomain,landing:result.state.pose};
  },
 };
}
