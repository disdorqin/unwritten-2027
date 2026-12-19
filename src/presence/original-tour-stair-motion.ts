import {LocalWalkSim,WALK_METRES_PER_SECOND} from '../client/engine/player/walk-sim.js';
import {parseCollisionSidecar,toSupportColliders} from '../client/engine/physics/collision-sidecar.js';
import {SupportIndex} from '../client/engine/physics/support.js';
import {originalTourRestoreHeight} from '../client/engine/world/original-tour-restore-foot.js';
import {originalTourTrackAsset,originalTourTrackChunk} from '../shared/world-v4/original-tour-package.js';
import type {Transform} from '../shared/world-v4/schema.js';
import type {MountedGuestMotion} from './mounted-cable-policy.js';

type Foot=Parameters<MountedGuestMotion['supportsStep']>[1];
type Check=(from:Foot,to:Foot,elapsed:number)=>boolean;
const onStationStair=(p:Foot)=>p.east>=262.4&&p.east<=273.05&&p.north>=172.6&&p.north<=173.8&&p.height>=10.2&&p.height<=16;

/** Only the independently verified track registry and sidecar may be supplied.
 * Reconstruct native walk contacts on this stair, never grant a route or tune
 * the general terrain tolerance. Each reconstructed foot still needs the
 * host's ordinary collision and authority checks. */
export function makeOriginalTourStairStep(registryBytes:Buffer,sidecarBytes:Buffer){
  const registry=JSON.parse(registryBytes.toString('utf8')) as {chunks:{chunkId:string;instances:{instanceId:string;assetId:string;transform:Transform}[]}[]};
  const instances=registry.chunks.filter(c=>c.chunkId===originalTourTrackChunk).flatMap(c=>c.instances);
  const track=instances[0];
  if(instances.length!==1||track?.assetId!==originalTourTrackAsset)throw Error('Original stair track ownership');
  const shapes=toSupportColliders(parseCollisionSidecar(JSON.parse(sidecarBytes.toString('utf8')),originalTourTrackAsset),track.instanceId,track.transform,{domainId:'town'});
  const support=new SupportIndex();
  for(const shape of [...shapes.floors,...shapes.blockers])support.insert({...shape,chunkId:originalTourTrackChunk});
  return (a:Foot,b:Foot,elapsed:number|undefined,accepted:Check)=>{
    if(!onStationStair(a)||!onStationStair(b)||elapsed===undefined||!(elapsed>0&&elapsed<=.2))return false;
    const de=b.east-a.east,dn=b.north-a.north,distance=Math.hypot(de,dn);
    if(!(distance>0&&distance<=WALK_METRES_PER_SECOND*elapsed+.014))return false;
    if(originalTourRestoreHeight(a,support)===undefined||!accepted(a,a,0))return false;
    const steps=Math.ceil(distance/.125),dt=Math.min(elapsed,distance/WALK_METRES_PER_SECOND)/steps;
    const sim=new LocalWalkSim(a,support);
    sim.setDomainId('town');
    for(let i=0;i<steps;i++){
      const prev=sim.pose,next=sim.update(dt,{right:de/distance,forward:dn/distance,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
      if(!onStationStair(next)||!next.grounded||sim.blockedCount||originalTourRestoreHeight(next,support)===undefined||!accepted(prev,next,dt))return false;
    }
    return Math.hypot(sim.pose.east-b.east,sim.pose.north-b.north)<=.014&&Math.abs(sim.pose.height-b.height)<=.011&&accepted(b,b,0);
  };
}
