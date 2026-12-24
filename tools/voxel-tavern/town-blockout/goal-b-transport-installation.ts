import type {createMountedD09FleetCandidate} from '../../../src/presence/d09-mounted-fleet-candidate';
import {createWeiyangElevatorFileStore} from '../../../src/presence/weiyang-elevator-journal';
import type {GoalBTransportPeerPorts,MountedGoalBTransportFactory} from '../../../src/presence/mounted-goal-b-transport-port';
import type {SkyWingHost} from './goal-b-sky-wing-runtime';
import type {createGoalBSkyWingRuntime} from './goal-b-sky-wing-runtime';
import type {createGoalBExpeditionService} from './goal-b-expedition-service';
import type {createMountedD09ExpeditionCandidate} from '../../../src/presence/d09-mounted-expedition-candidate';
import type {createMountedD07ServiceCandidate} from '../../../src/presence/d07-service-mounted-candidate';
import type {createMountedD07Candidate} from '../../../src/presence/d07-mounted-candidate';
import {installMountedWeiyangElevator} from './goal-b-elevator-installation';
/** All mutable character state uses the existing guest writer. This combines
 * the previously delivered adapters; no extra socket, timer or entitlement. */
export function createGoalBTransportFactory(options:{
 guestDirectory:string;
 service:Pick<ReturnType<typeof createGoalBExpeditionService>,'installElevator'|'expedition'>;
 createWing:(host:SkyWingHost)=>ReturnType<typeof createGoalBSkyWingRuntime>;
 canUseSnowWing(id:string):boolean;
 nativeD09Fleet?:(ports:GoalBTransportPeerPorts,canonical:ReturnType<typeof createMountedD07Candidate>,service:ReturnType<typeof createMountedD07ServiceCandidate>)=>ReturnType<typeof createMountedD09FleetCandidate>;
 nativeD09Expedition?:(ports:GoalBTransportPeerPorts,canonical:ReturnType<typeof createMountedD07Candidate>,service:ReturnType<typeof createMountedD07ServiceCandidate>)=>ReturnType<typeof createMountedD09ExpeditionCandidate>;
 nativeD07Service?:(ports:GoalBTransportPeerPorts,canonical:ReturnType<typeof createMountedD07Candidate>)=>ReturnType<typeof createMountedD07ServiceCandidate>;
 nativeD07?:(ports:GoalBTransportPeerPorts)=>ReturnType<typeof createMountedD07Candidate>;
}):MountedGoalBTransportFactory{
 return async ports=>{
  const wing=options.createWing({
   context:ports.context,read:ports.readWing,commit:ports.commitWing,now:ports.now,tickSeconds:()=>.1,
   canUseSnowWing:options.canUseSnowWing,
  });
  const elevator=await installMountedWeiyangElevator(options.service,{...ports,now:ports.wallNow,store:createWeiyangElevatorFileStore(options.guestDirectory)});
  if(!elevator)throw Error('Original Weiyang elevator installation failed');
  const nativeD07=options.nativeD07?.(ports);
  const nativeD07Service=nativeD07&&options.nativeD07Service?.(ports,nativeD07);
  const nativeD09Fleet=nativeD07&&nativeD07Service&&options.nativeD09Fleet?.(ports,nativeD07,nativeD07Service);
  const nativeD09Expedition=nativeD09Fleet?undefined:nativeD07&&nativeD07Service&&options.nativeD09Expedition?.(ports,nativeD07,nativeD07Service);
  return {
   ...(nativeD09Fleet?{nativeD09Fleet}:{}),
   ...(nativeD09Expedition?{nativeD09Expedition}:{}),
   ...(nativeD07Service?{nativeD07Service}:{}),
   ...(nativeD07?{nativeD07}:{}),
   blocksMotion:id=>wing.blocksMotion(id)||elevator.blocksMotion(id),
   allowsTransfer:(id,target)=>wing.allowsTransfer(id,target)&&elevator.allowsTransfer(id),
   async action(id,revision,kind,intent){
    const c=ports.context(id);if(!c||c.domainRevision!==revision||!c.fresh)return {accepted:false};
    if(kind==='weiyang-elevator-action')return c.domainId==='weiyang-hub'?await elevator.action(id,revision,intent):{accepted:false};
    if(c.domainId!=='sky')return {accepted:false};
    if((intent as {action?:unknown})?.action==='launch'&&!ports.checkpointWalk(id))return {accepted:false};
    return {accepted:await wing.action(id,intent)};
   },
   async tick(ids){await elevator.tick();for(const id of ids)if(wing.blocksMotion(id))await wing.tick(id);nativeD07?.tick();nativeD07Service?.tick();nativeD09Expedition?.tick();nativeD09Fleet?.tick(ids);},
   snapshot(id,revision,version,exitFoot){
    const c=ports.context(id);if(!c||c.domainRevision!==revision)return;
    if(c.domainId==='sky'){const state=wing.snapshot(id,version);return state&&{kind:'sky-wing-runtime',state};}
    if(c.domainId==='weiyang-hub'){const state=elevator.packet(id,revision,version,exitFoot);return state&&{kind:'weiyang-elevator-runtime',state};}
   },
   transfer:wing.transfer,disconnect(id){wing.disconnect(id);nativeD07?.disconnect(id);nativeD07Service?.disconnect(id);nativeD09Expedition?.disconnect(id);nativeD09Fleet?.disconnect(id);},
  };
 };
}
