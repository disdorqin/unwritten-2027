// Exact existing original R30 mine winch; grants no gate, item, foot or transfer.
export const mineWinchArt={uri:'/models/world-v4/legacy/original-mine-encounter-r1/mine-winch.glb',bytes:68900,sha256:'7c30f6d248fc238fda20705eb450c53020eb671f1841e12ec0579e59b37afe0d',kind:'V'} as const;
const site={east:13.628987416697143,north:158.7313611666861,height:-91},aim={east:13.66196798073382,north:158.88792515486927};
const frame={east:26.310951532507644,north:158.38991400343332,height:-90.936,yaw:4.504772120660682};
export type MineGateStage='closed'|'ajar'|'open';
const obj=(x:unknown):x is Record<string,any>=>!!x&&typeof x==='object'&&!Array.isArray(x);
export function readMineGate(raw:unknown,acceptedDomain:string='underground/mine'):MineGateStage|undefined{
 if(!obj(raw)||!obj(raw.crystal))return;const {stage,revision,frame:f,lightBudget}=raw.crystal;
 const expectedLight=acceptedDomain==='underground/mine'?0:acceptedDomain==='underground/crystal'?2:undefined;
 if(expectedLight===undefined||!obj(f)||f.domainId!=='underground/crystal'||lightBudget!==expectedLight||!Object.entries(frame).every(([k,n])=>Number.isFinite(f[k])&&Math.abs(f[k]-n)<.00002))return;
 if((stage==='closed'&&revision===0)||(stage==='ajar'&&revision===1)||(stage==='open'&&revision===2))return stage;
}
export function nearMineWinch(p:{east:number;north:number;height:number;yaw:number}){
 const a=aim.east-p.east,b=aim.north-p.north,d=Math.hypot(a,b);return Math.hypot(site.east-p.east,site.north-p.north)<=.7&&Math.abs(site.height-p.height)<=.3&&(d<=.05||(a*Math.sin(p.yaw)+b*Math.cos(p.yaw))/d>=Math.cos(.35));
}
// This is a UI offer only. The sole transfer router still checks the source and landing.
export function readCrystalCrossing(raw:unknown,acceptedDomain:string){
 if(readMineGate(raw,acceptedDomain)!=='open'||!obj(raw)||!obj(raw.crystal))return;
 const to=acceptedDomain==='underground/mine'?'underground/crystal':'underground/mine';
 return raw.crystal.crossingTo===to?to:undefined;
}
