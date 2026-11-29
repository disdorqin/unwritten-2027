import {c2PumpHouseFixtureSceneSite,type C2PumpHouseAdapterHost} from './town-c2-r30-pump-house-adapter.js';
import type {resolveSecondMineSurvey,MinePoint} from '../../../src/shared/town-c-second-mine-survey.js';
type Registration=Extract<ReturnType<typeof resolveSecondMineSurvey>,{kind:'ready'}>;
type Foot=MinePoint&Readonly<{domainId:string}>;
/** World-space contract for the existing U-17 owner, never a second pump authority. */
export type R30PumpHouseBridge=Omit<C2PumpHouseAdapterHost,'site'|'readViewer'|'supportsSite'|'supportsActionFoot'>&Readonly<{
 supportsSite:NonNullable<C2PumpHouseAdapterHost['supportsSite']>;
 supportsActionFoot:NonNullable<C2PumpHouseAdapterHost['supportsActionFoot']>;
 readPlayerId:()=>string|undefined;
}>;
export function createR30PumpHousePort(reg:Registration,bridge:R30PumpHouseBridge,
 readFoot:()=>Foot|undefined,active:()=>boolean,stand:(p:MinePoint)=>boolean,
 surveyStand:(p:MinePoint)=>boolean){
 const site={...c2PumpHouseFixtureSceneSite,domainId:reg.frame.domainId};
 const worldSite={...reg.toWorld(site),domainId:reg.frame.domainId,yaw:reg.frame.yaw+site.yaw};
 if(!bridge.supportsSite(worldSite))return;
 const certified=()=>bridge.supportsSite(worldSite)===true;
 function readViewer(){
  const foot=readFoot(),id=bridge.readPlayerId();
  if(!active()||!certified()||!foot||foot.domainId!==reg.frame.domainId||!id)return;
  const local=reg.toLocal(foot);
  if(!stand(local))return;
  return {id,domainId:reg.frame.domainId,foot:local};
 }
 const host:C2PumpHouseAdapterHost={
  ...bridge,site,supportsSite:()=>certified(),
  supportsActionFoot:(role,p)=>surveyStand(p)&&bridge.supportsActionFoot(role,reg.toWorld(p)),
  readPumpSnapshot:()=>active()&&certified()?bridge.readPumpSnapshot?.():undefined,
  readViewer,canSee:(role,p)=>!!readViewer()&&bridge.canSee?.(role,reg.toWorld(p))===true,
  dispatch:intent=>{
   const viewer=readViewer(),snapshot=bridge.readPumpSnapshot?.();
   if(viewer?.id===intent.playerId&&snapshot?.revision===intent.revision)bridge.dispatch?.(intent);
  },
 };
 return host;
}
