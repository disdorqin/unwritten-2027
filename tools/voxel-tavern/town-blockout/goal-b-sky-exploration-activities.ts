import { BoxGeometry, Group, Mesh, MeshStandardMaterial, TorusGeometry } from 'three';
import { skyCityDistrictPlots } from './sky-city-district.js';
import { skyObservatoryHall } from './sky-city-observatory-hall.js';

export type SkyActivityInput = 'keyboard' | 'touch';
export type SkyActivityState = 'idle' | 'focused' | 'active' | 'success' | 'cancel';
export type SkyActivityId = 'sky-city.seed-classification' | 'sky-city.star-map-calibration';
export type SkyActivityFoot = Readonly<{ x:number; y:number; z:number }>;
export type SkyActivityResult = Readonly<{
  accepted:boolean; activityId:SkyActivityId; domainId:'sky-city-Y750'; partId:string;
  state:SkyActivityState; reason?:'unknown-activity'|'out-of-reach'|'occluded'|'not-focused'|'not-active'|'invalid-input'|'expired';
  progress:number; total:number; input?:SkyActivityInput; localOnly:true;
}>;

const SEED_TARGETS = Object.freeze(['grain','herb','flower','grain','herb','flower'] as const);
const STAR_TARGETS = Object.freeze([2,5,1] as const);
const seedPlot=skyCityDistrictPlots.find(plot=>plot.use==='seed')!;
// Keep the sorting tray on the walkable west approach, clear of the seed house wall.
const seedStation=Object.freeze({x:seedPlot.x-seedPlot.w/2-1.6,y:0,z:seedPlot.z-seedPlot.d/2+1});
// Place the calibration console beside the hall's clear entrance aisle rather
// than behind the telescope body; the chart table and stair keep their paths.
const starStation=Object.freeze({x:skyObservatoryHall.x-1,y:0,z:skyObservatoryHall.z+2.6});

/** Decorative controls are attached to the existing candidate scene only. */
export function buildGoalBSkyActivityStations(){
  const group=new Group();group.name='goal-b-sky-exploration-stations';
  group.userData={domainId:'sky-city-Y750',activityAuthority:false,network:false,persistence:false};
  const cardGeometry=new BoxGeometry(.18,.12,.12),dialGeometry=new TorusGeometry(.13,.025,5,12);
  const seedTopGeometry=new BoxGeometry(1.46,.12,.80),seedLegGeometry=new BoxGeometry(.10,.72,.10),seedBinGeometry=new BoxGeometry(.34,.06,.22);
  const consoleTopGeometry=new BoxGeometry(1.16,.12,.62),consoleLegGeometry=new BoxGeometry(.09,.72,.09);
  const seedMaterials=['#bd8060','#779e58','#d7d9a4'].map(color=>new MeshStandardMaterial({color,roughness:.82}));
  const brass=new MeshStandardMaterial({color:'#b89963',metalness:.36,roughness:.58});
  const consoleWood=new MeshStandardMaterial({color:'#80694c',roughness:.88});
  const seedWood=new MeshStandardMaterial({color:'#947653',roughness:.9});
  const seedBinMaterials=['#bd8060','#779e58','#d7d9a4'].map(color=>new MeshStandardMaterial({color,roughness:.86}));
  const seedTop=new Mesh(seedTopGeometry,seedWood);seedTop.name='sky-seed-classification-table';seedTop.position.set(seedStation.x,.84,seedStation.z);seedTop.userData={activityId:'sky-city.seed-classification',domainId:'sky-city-Y750',partId:'seed-table-top',interactive:false,authority:false,collision:false};group.add(seedTop);
  for(const dx of [-.62,.62])for(const dz of [-.30,.30]){const leg=new Mesh(seedLegGeometry,seedWood);leg.name='sky-seed-classification-table-leg';leg.position.set(seedStation.x+dx,.40,seedStation.z+dz);leg.userData={activityId:'sky-city.seed-classification',domainId:'sky-city-Y750',partId:'seed-table-leg',interactive:false,authority:false,collision:false};group.add(leg);}
  for(let i=0;i<3;i++){const bin=new Mesh(seedBinGeometry,seedBinMaterials[i]!);bin.name=`sky-seed-classification-bin-${i}`;bin.position.set(seedStation.x-.42+i*.42,.96,seedStation.z+.42);bin.userData={activityId:'sky-city.seed-classification',domainId:'sky-city-Y750',partId:`seed-bin-${i}`,interactive:false,authority:false,collision:false};group.add(bin);}
  const consoleTop=new Mesh(consoleTopGeometry,consoleWood);consoleTop.name='sky-star-map-console-top';consoleTop.position.set(starStation.x,.82,starStation.z+1.4);consoleTop.userData={activityId:'sky-city.star-map-calibration',domainId:'sky-city-Y750',partId:'console-top',interactive:false,authority:false,collision:false};group.add(consoleTop);
  for(const dx of [-.48,.48])for(const dz of [-.22,.22]){const leg=new Mesh(consoleLegGeometry,consoleWood);leg.name='sky-star-map-console-leg';leg.position.set(starStation.x+dx,.40,starStation.z+1.4+dz);leg.userData={activityId:'sky-city.star-map-calibration',domainId:'sky-city-Y750',partId:'console-leg',interactive:false,authority:false,collision:false};group.add(leg);}
  for(let i=0;i<6;i++){
    const token=new Mesh(cardGeometry,seedMaterials[i%3]!);
    token.name=`sky-seed-sort-card-${i}`;
    token.position.set(seedStation.x-.32+(i%3)*.32,1.02,seedStation.z-.18+Math.floor(i/3)*.28);
    token.userData={activityId:'sky-city.seed-classification',domainId:'sky-city-Y750',partId:`seed-${i}`,interactive:true,authority:false,collision:false};group.add(token);
  }
  const dials=new Group();dials.name='sky-star-map-calibration-dials';
  for(let i=0;i<3;i++){
    const dial=new Mesh(dialGeometry,brass);dial.name=`sky-star-map-dial-${i}`;
    dial.position.set(starStation.x-.42+i*.42,1.08,starStation.z+1.4);dial.userData={activityId:'sky-city.star-map-calibration',domainId:'sky-city-Y750',partId:`dial-${i}`,interactive:true,authority:false,collision:false};dials.add(dial);
  }
  group.add(dials);
  let disposed=false;
  return Object.freeze({group,seedStation,starStation,dispose(){if(disposed)return;disposed=true;cardGeometry.dispose();dialGeometry.dispose();seedTopGeometry.dispose();seedLegGeometry.dispose();seedBinGeometry.dispose();consoleTopGeometry.dispose();consoleLegGeometry.dispose();seedMaterials.forEach(m=>m.dispose());seedBinMaterials.forEach(m=>m.dispose());brass.dispose();consoleWood.dispose();seedWood.dispose();group.removeFromParent();group.clear();}});
}

/**
 * Local-only, repeatable 30–120 s optional activities. Host supplies current
 * footpoint, visibility/occlusion and time; this module never writes story,
 * dream, inventory, radio, achievement, presence, persistence or transfer state.
 */
export function createGoalBSkyExplorationActivities(){
  type RecordState={state:SkyActivityState;input?:SkyActivityInput;startedAt:number;seeds:(string|undefined)[];dials:number[];lastInput?:SkyActivityInput};
  const records=new Map<SkyActivityId,RecordState>([
    ['sky-city.seed-classification',{state:'idle',startedAt:0,seeds:Array(6).fill(undefined),dials:[]}],
    ['sky-city.star-map-calibration',{state:'idle',startedAt:0,seeds:[],dials:[0,0,0]}],
  ]);
  const spec=(id:SkyActivityId)=>id==='sky-city.seed-classification'
    ?{partId:'seed-classification-tray',point:seedStation,radius:3.2,total:6}
    :{partId:'star-map-calibration-console',point:starStation,radius:4,total:3};
  const result=(id:SkyActivityId,accepted:boolean,reason?:SkyActivityResult['reason']):SkyActivityResult=>{
    const r=records.get(id)!;const progress=id==='sky-city.seed-classification'?r.seeds.filter(Boolean).length:r.dials.filter((v,i)=>v===STAR_TARGETS[i]).length;
    return Object.freeze({accepted,activityId:id,domainId:'sky-city-Y750',partId:spec(id).partId,state:r.state,reason,progress,total:spec(id).total,input:r.lastInput,localOnly:true});
  };
  const resolve=(id:string)=>records.has(id as SkyActivityId)?id as SkyActivityId:undefined;
  function focus(idValue:string,foot:SkyActivityFoot,visible=true,nowMs=0){
    const id=resolve(idValue);if(!id)return {accepted:false as const,reason:'unknown-activity' as const};
    const r=records.get(id)!;const p=spec(id).point;
    if(![foot?.x,foot?.y,foot?.z,nowMs].every(Number.isFinite)||Math.hypot(foot.x-p.x,foot.z-p.z)>spec(id).radius||Math.abs(foot.y-p.y)>3.2){
      release(id,'cancel');return result(id,false,'out-of-reach');
    }
    if(!visible){release(id,'cancel');return result(id,false,'occluded');}
    if(r.state==='active'&&nowMs-r.startedAt>120_000){release(id,'cancel');return result(id,false,'expired');}
    if(r.state==='idle'||r.state==='cancel'||r.state==='success')r.state='focused';
    return result(id,true);
  }
  function start(idValue:string,input:SkyActivityInput,nowMs:number){
    const id=resolve(idValue);if(!id)return {accepted:false as const,reason:'unknown-activity' as const};
    const r=records.get(id)!;if(input!=='keyboard'&&input!=='touch')return result(id,false,'invalid-input');
    if(r.state!=='focused')return result(id,false,'not-focused');
    if(!Number.isFinite(nowMs))return result(id,false,'invalid-input');
    r.state='active';r.input=input;r.lastInput=input;r.startedAt=nowMs;
    if(id==='sky-city.seed-classification')r.seeds=Array(6).fill(undefined);
    else r.dials=[0,0,0];
    return result(id,true);
  }
  function active(id:SkyActivityId,input:SkyActivityInput,nowMs:number){
    const r=records.get(id)!;
    if(r.state!=='active')return result(id,false,'not-active');
    if(input!=='keyboard'&&input!=='touch')return result(id,false,'invalid-input');
    if(!Number.isFinite(nowMs)||nowMs-r.startedAt>120_000){release(id,'cancel');return result(id,false,'expired');}
    r.lastInput=input;return undefined;
  }
  function placeSeed(slot:number,category:string,input:SkyActivityInput,nowMs:number){
    const id='sky-city.seed-classification',r=records.get(id)!,fail=active(id,input,nowMs);if(fail)return fail;
    if(!Number.isInteger(slot)||slot<0||slot>=SEED_TARGETS.length||!['grain','herb','flower'].includes(category))return result(id,false,'invalid-input');
    r.seeds[slot]=category;
    if(r.seeds.every((value,index)=>value===SEED_TARGETS[index]))r.state='success';
    return result(id,true);
  }
  function turnDial(dial:number,delta:number,input:SkyActivityInput,nowMs:number){
    const id='sky-city.star-map-calibration',r=records.get(id)!,fail=active(id,input,nowMs);if(fail)return fail;
    if(!Number.isInteger(dial)||dial<0||dial>=3||!Number.isInteger(delta)||Math.abs(delta)!==1)return result(id,false,'invalid-input');
    r.dials[dial]=(r.dials[dial]+delta+8)%8;
    if(r.dials.every((value,index)=>value===STAR_TARGETS[index]))r.state='success';
    return result(id,true);
  }
  function release(idValue:string,outcome:'cancel'|'success'='cancel'){
    const id=resolve(idValue);if(!id)return;
    const r=records.get(id)!;
    const terminal:SkyActivityState=r.state==='success'?'success':outcome;
    if(r.state==='active'||r.state==='focused')r.state=terminal;
    const event=result(id,true);
    r.state='idle';r.input=undefined;r.lastInput=undefined;r.startedAt=0;
    r.seeds=Array(6).fill(undefined);r.dials=[0,0,0];
    return event;
  }
  function snapshot(){return Object.freeze(Object.fromEntries([...records].map(([id,r])=>[id,Object.freeze({state:r.state,progress:id==='sky-city.seed-classification'?r.seeds.filter(Boolean).length:r.dials.filter((v,i)=>v===STAR_TARGETS[i]).length,total:spec(id).total})])));}
  return Object.freeze({focus,start,placeSeed,turnDial,release,snapshot});
}
