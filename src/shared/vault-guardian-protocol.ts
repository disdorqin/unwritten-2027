/** Shared narrow intent and private accepted combat view. No client damage,
 * stage, ammo, pose, hit or door-opening claim is accepted. */
export type GuardianPoint=Readonly<{east:number;north:number;height:number}>;
export type GuardianView=Readonly<{
 pose:'kneeling'|'rising'|'fighting'|'transitioning'|'yielding'|'yielded';
 stage:1|2|3;stageRemaining:number;stageHealth:number;handCue:boolean;
 coreWindow:'stone'|'ice'|'both'|'neither';
 warning?:Readonly<{id:string;kind:'sweep'|'throw';readyAt:number;impact?:readonly [number,number,number]}>;
 vaultDoorOpen:boolean;coreChamberDoorOpen:false;
}>;
export const guardianBody={east:0,north:123,height:-2.4} as const;
export const guardianTargets=[
 {id:'guardian/joint-left',kind:'joint',east:-1.05,north:121.83,height:-1.0},
 {id:'guardian/joint-right',kind:'joint',east:1.05,north:121.83,height:-1.0},
 {id:'guardian/armour-left',kind:'armour',plateId:'left',east:-1.05,north:121.59,height:-1.0},
 {id:'guardian/armour-right',kind:'armour',plateId:'right',east:1.05,north:121.59,height:-1.0},
 {id:'guardian/stone-core',kind:'stone-core',east:-.54,north:121.42,height:-.72},
 {id:'guardian/ice-core',kind:'ice-core',east:.54,north:121.42,height:-.72},
] as const;
export type GuardianTarget=typeof guardianTargets[number];
export type GuardianIntent=Readonly<{action:'guardian';operation:'strike';targetId:string}>|Readonly<{action:'snow-combat';operation:'throw';direction:GuardianPoint}>;
const object=(v:unknown):v is Record<string,unknown>=>!!v&&typeof v==='object'&&!Array.isArray(v);
export function parseGuardianIntent(value:unknown):GuardianIntent|undefined{
 if(!object(value)||Object.keys(value).length!==3)return;
 if(value.action==='guardian'&&value.operation==='strike'&&typeof value.targetId==='string'&&guardianTargets.some(t=>t.id===value.targetId))return {action:'guardian',operation:'strike',targetId:value.targetId};
 const d=value.direction;
 if(value.action==='snow-combat'&&value.operation==='throw'&&object(d)&&Object.keys(d).length===3&&typeof d.east==='number'&&typeof d.north==='number'&&typeof d.height==='number'&&Math.abs(Math.hypot(d.east,d.north,d.height)-1)<.001)return {action:'snow-combat',operation:'throw',direction:{east:d.east,north:d.north,height:d.height}};
}
export function validGuardianView(v:unknown):v is GuardianView{
 if(!object(v)||!['kneeling','rising','fighting','transitioning','yielding','yielded'].includes(String(v.pose))||![1,2,3].includes(Number(v.stage))||typeof v.stageRemaining!=='number'||typeof v.stageHealth!=='number'||!Number.isFinite(v.stageRemaining)||!Number.isFinite(v.stageHealth)||v.stageHealth<=0||v.stageRemaining<0||v.stageRemaining>v.stageHealth||typeof v.handCue!=='boolean'||!['stone','ice','both','neither'].includes(String(v.coreWindow))||typeof v.vaultDoorOpen!=='boolean'||v.coreChamberDoorOpen!==false)return false;
 const w=v.warning;return w===undefined||object(w)&&typeof w.id==='string'&&Number.isFinite(w.readyAt)&&(w.kind==='sweep'||w.kind==='throw'&&Array.isArray(w.impact)&&w.impact.length===3&&w.impact.every(Number.isFinite));
}
