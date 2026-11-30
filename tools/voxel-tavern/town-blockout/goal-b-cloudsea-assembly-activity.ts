import type { createGoalBCloudSeaStarport } from './goal-b-cloudsea-starport.js';
type GoalBCloudSeaStarport=ReturnType<typeof createGoalBCloudSeaStarport>;

export type CloudSeaAssemblyInput='keyboard'|'touch';
export type CloudSeaAssemblyState='idle'|'focused'|'active'|'success'|'cancel';
export type CloudSeaAssemblyPart='snow-wing'|'booster'|'navigation-core';
export type CloudSeaAssemblyResult=Readonly<{
  accepted:boolean;activityId:'cloudsea.starport-assembly';domainId:'cloudsea-starport';partId:'three-part-assembly-station';
  state:CloudSeaAssemblyState;progress:number;total:3;stage:'staged'|'wing-installed'|'booster-installed'|'assembled';
  input?:CloudSeaAssemblyInput;reason?:'out-of-reach'|'occluded'|'not-focused'|'not-active'|'wrong-part'|'invalid-input'|'expired';localOnly:true;
}>;

/** Optional assembly exercise that drives only the existing visual preview. */
export function createGoalBCloudSeaAssemblyActivity(starport:GoalBCloudSeaStarport,
  setPreviewStage:(stage:CloudSeaAssemblyResult['stage'])=>void){
  const marker=starport.markers.find(item=>item.id==='assembly');
  if(!marker)throw new Error('Cloudsea assembly POI is missing.');
  const assemblyMarker=marker;
  let state:CloudSeaAssemblyState='idle',stage:CloudSeaAssemblyResult['stage']='staged';
  let startedAt=0,lastInput:CloudSeaAssemblyInput|undefined,disposed=false;
  const target=starport.supportAt(assemblyMarker.east,assemblyMarker.north);
  if(target===undefined)throw new Error('Assembly activity needs real canonical footing.');
  const targetHeight=target;
  const result=(accepted:boolean,reason?:CloudSeaAssemblyResult['reason']):CloudSeaAssemblyResult=>Object.freeze({
    accepted,activityId:'cloudsea.starport-assembly',domainId:'cloudsea-starport',partId:'three-part-assembly-station',
    state,progress:stage==='staged'?0:stage==='wing-installed'?1:stage==='booster-installed'?2:3,total:3,stage,input:lastInput,reason,localOnly:true,
  });
  const alive=()=>{if(disposed)throw new Error('Cloudsea assembly activity disposed.');};
  function focus(foot:{east:number;north:number;height:number},visible=true){
    alive();if(![foot?.east,foot?.north,foot?.height].every(Number.isFinite)||
      Math.hypot(foot.east-assemblyMarker.east,foot.north-assemblyMarker.north)>2.4||Math.abs(foot.height-targetHeight)>.08||
      !starport.isWalkable(foot.east,foot.north,.28)){
      release();return result(false,'out-of-reach');
    }
    if(!visible){release();return result(false,'occluded');}
    if(state==='idle'||state==='cancel'||state==='success')state='focused';
    return result(true);
  }
  function start(input:CloudSeaAssemblyInput,nowMs:number){
    alive();if(input!=='keyboard'&&input!=='touch'||!Number.isFinite(nowMs))return result(false,'invalid-input');
    if(state!=='focused')return result(false,'not-focused');
    state='active';stage='staged';startedAt=nowMs;lastInput=input;setPreviewStage(stage);return result(true);
  }
  function install(part:CloudSeaAssemblyPart,input:CloudSeaAssemblyInput,nowMs:number){
    alive();if(state!=='active')return result(false,'not-active');
    if(input!=='keyboard'&&input!=='touch'||!Number.isFinite(nowMs))return result(false,'invalid-input');
    if(nowMs-startedAt>120_000){release();return result(false,'expired');}
    const sequence:readonly CloudSeaAssemblyPart[]=['snow-wing','booster','navigation-core'];
    const nextIndex=stage==='staged'?0:stage==='wing-installed'?1:stage==='booster-installed'?2:3;
    if(sequence[nextIndex]!==part)return result(false,'wrong-part');
    stage=part==='snow-wing'?'wing-installed':part==='booster'?'booster-installed':'assembled';
    lastInput=input;setPreviewStage(stage);
    if(stage==='assembled')state='success';
    return result(true);
  }
  function release(){
    if(disposed)return;
    const completed=state==='success';
    state=completed?'success':'cancel';const event=result(true);
    state='idle';stage='staged';startedAt=0;lastInput=undefined;setPreviewStage('staged');
    return event;
  }
  function snapshot(){alive();return result(true);}
  return Object.freeze({focus,start,install,release,snapshot,dispose(){if(disposed)return;release();disposed=true;}});
}
