import type { PerspectiveCamera } from 'three';
export type TownYawWarmupReport = {
  reason:string; completed:number; planned:number; elapsedMs:number; budgetMs:number;
  overrunMs:number; passes:{yawRad:number;ms:number}[]; coverage:string; error?:string;
};
export function runTownPrecontrolYawWarmup(options:{
  camera:PerspectiveCamera; render:(yawRadians:number)=>void; canRender?:()=>boolean;
  isVisible?:()=>boolean; onProgress?:(report:TownYawWarmupReport)=>void;
  signal?:AbortSignal; budgetMs?:number; headings?:number; now?:()=>number;
  requestFrame?:(callback:FrameRequestCallback)=>number; cancelFrame?:(id:number)=>void;
  delay?:(callback:()=>void,ms:number)=>number; clearDelay?:(id:number)=>void;
}):Promise<TownYawWarmupReport>;
