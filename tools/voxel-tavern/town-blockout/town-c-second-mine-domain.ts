import {Group} from 'three';
import type {TownC2R30FerryReceipt} from './town-c2-r30-ferry.js';
import {secondMineAnchors} from '../../../src/shared/underground-second-mine-layout.js';
import {createR30PumpHousePort,type R30PumpHouseBridge} from './town-c-r30-pump-port.js';
import type {C2PumpHouseActionRole} from './town-c2-r30-pump-house-adapter.js';
type PumpPort=Readonly<{bridge:R30PumpHouseBridge;readFoot:()=> (MinePoint&{domainId:string})|undefined;active:()=>boolean}>;
import {createSecondMineScene,type SecondMineLiftAperturePort} from './underground-second-mine.js';
import {resolveSecondMineSurvey,type SurveyRegistration,type MinePoint} from '../../../src/shared/town-c-second-mine-survey.js';
import type {MineRiverState} from '../../../src/shared/underground-second-mine-layout.js';
import {secondMineProductionRegistration} from '../../../src/shared/underground-second-mine-presence-domain.js';
import {readUndergroundWaterPresentation,type AcceptedWaterReader} from '../../../src/shared/town-c-water-snapshot-port.js';
/** Host adapter; does not create registration, grant passage, or derive water
 * phase. Existing authority supplies the accepted phase; C2 supplies the
 * replacement visual adapter once its state core has been integrated. */
/** Production host entry; accepted water is required and no transition is granted here. */
export function mountRegisteredSecondMineDomain(options:{parent:Group;readAcceptedWater:AcceptedWaterReader;liftAperture?:SecondMineLiftAperturePort;pumpPort?:PumpPort}){
 return mountSecondMineDomain({...options,registration:secondMineProductionRegistration});
}
export function mountSecondMineDomain(options:{
 parent:Group;registration?:SurveyRegistration;liftAperture?:SecondMineLiftAperturePort;pumpPort?:PumpPort;
 /** Formal batch96 authority. If present, no fallback even if missing. */
 readAcceptedWater?:AcceptedWaterReader;
 /** Legacy fixture compatibility only. */
 readAcceptedRiverState?():MineRiverState|undefined;
}){
 const registered=resolveSecondMineSurvey(options.registration);
 if(registered.kind!=='ready')return registered;
 const read=()=>options.readAcceptedWater?readUndergroundWaterPresentation(options.readAcceptedWater)?.riverState:options.readAcceptedRiverState?.();
 const accepted=read();
 const valid=(value:unknown):value is MineRiverState=>value==='high'||value==='middle'||value==='low';
 if(!valid(accepted))return {kind:'unregistered-water'} as const;
 let scene=createSecondMineScene({liftAperture:options.liftAperture});const {frame,toLocal,toWorld}=registered;
 scene.setRiverState(accepted);
 if(options.pumpPort&&options.readAcceptedWater){
   const port=options.pumpPort;
   const stand=(p:MinePoint)=>{const q=scene.passageLocal(p.east,p.north,.27,1.8);return !!q&&q.clearance>=1.8&&Math.abs(q.floor-p.height)<.025};
   const host=createR30PumpHousePort(registered,port.bridge,port.readFoot,port.active,stand,stand);
   if(host){
     const candidate=createSecondMineScene({liftAperture:options.liftAperture,pumpHouse:{readAcceptedWater:options.readAcceptedWater,host}});
     candidate.setRiverState(accepted);
     if(candidate.pumpHouse?.stats().mountKind==='ready'){scene.dispose();scene=candidate}else candidate.dispose();
   }
 }
 scene.group.position.set(frame.east,frame.height,-frame.north);scene.group.rotation.y=frame.yaw;
 options.parent.add(scene.group);let disposed=false,available=true;
 function sync(){
   if(disposed)return false;
   const next=read();
   available=valid(next);
   scene.group.visible=available;
   if(available&&valid(next)&&next!==scene.riverState)scene.setRiverState(next);
   scene.syncLiftAperture();scene.pumpHouse?.sync();
   return available;
 }
 function passageAt(east:number,north:number,radius=.27,height=1.8){
   if(disposed||!available||![east,north,radius,height].every(Number.isFinite)||radius<=0||height<=0)return;
   const local=toLocal({east,north,height:frame.height});
   const q=scene.passageLocal(local.east,local.north,radius,height);
   if(!q||q.clearance+1e-9<height)return;
   return {floor:frame.height+q.floor,domainId:frame.domainId,clearance:q.clearance};
 }
 return {kind:'ready',group:scene.group,registered,sync,passageAt,
   acceptsMouth:(mouth:unknown)=>!disposed&&available&&scene.acceptsMouth(mouth),
   lowerAperturePrepared:()=>!disposed&&!!scene.liftPlate,
   syncLiftAperture:()=>!disposed&&scene.syncLiftAperture(),
   toWorld:(local:MinePoint)=>toWorld(local),getRiverState:()=>available?scene.riverState:undefined,
   pumpStats:()=>scene.pumpHouse?.stats(),
   syncFerryReceipt:(receipt:TownC2R30FerryReceipt|undefined)=>!disposed&&available&&scene.ferry?.syncAccepted(receipt)===true,
   ferryCamera(){const b=scene.ferry?.stats();return b?.available?toWorld({...b.position,height:b.position.height+.4}):undefined;},
   supportsFerryPassenger(foot:MinePoint){
     if(disposed||!available||scene.riverState!=='middle'||!scene.ferry?.stats().available)return false;
     const local=toLocal(foot),b=scene.ferry.stats().position;
     // Original hull inner envelope; server still owns the exact foot.
     return [local.east,local.north,local.height].every(Number.isFinite)&&Math.abs(local.east-b.east)<=.75&&Math.abs(local.north-b.north)<=2&&local.height>=b.height+.08&&local.height<=b.height+.76;
   },
   ferryPiers:()=>!disposed&&available?{
     near:toWorld({...secondMineAnchors.nearPier,height:0}),
     far:toWorld({...secondMineAnchors.farPier,height:0}),
   }:undefined,
   pumpPrompt(){if(!disposed&&available&&options.pumpPort?.active()){scene.pumpHouse?.sync();return scene.pumpHouse?.prompt()}},
   pressPump(role:C2PumpHouseActionRole,hold=false){if(disposed||!available||!options.pumpPort?.active())return false;scene.pumpHouse?.sync();return scene.pumpHouse?.press(role,hold)===true;},
   dispose(){if(disposed)return;disposed=true;scene.dispose();}} as const;
}
