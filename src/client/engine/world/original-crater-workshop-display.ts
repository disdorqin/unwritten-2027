import type {GraphicsDevice,GraphNode} from 'playcanvas';
import type {DisplayLayer} from './original-crater-mesh.js';
import {mountOriginalCraterTurnout,originalTurnoutPin} from './original-crater-turnout-display.js';
import {mountOriginalScaleOrSorter,crateStationPins} from './original-crater-scale-sort.js';
import {mountOriginalBellOrDial,bellDialPins,type OriginalWorkshopFrame} from './original-crater-bell-dial.js';
export const originalCraterStationPins={turnout:originalTurnoutPin,...crateStationPins,...bellDialPins} as const;
export type OriginalCraterStation=keyof typeof originalCraterStationPins;
type TransportFrame={receivedAt:number;domain:string;workshop:OriginalWorkshopFrame};
/** Streaming owner mounts only the in-range station, and must call dispose on domain/lease retirement.
 * now and receivedAt must share the same monotonic receipt clock. No identity, stock mutation or input. */
export async function mountOriginalCraterStation(id:OriginalCraterStation,raw:ArrayBuffer,dev:GraphicsDevice,parent:GraphNode,layer:DisplayLayer){
 const m=id==='turnout'?await mountOriginalCraterTurnout(raw,dev,parent,layer):id==='weighing'||id==='sorting'?
  await mountOriginalScaleOrSorter(id,raw,dev,parent,layer):await mountOriginalBellOrDial(id,raw,dev,parent,layer);
 let closed=false;return {sourceFootprint:m.sourceFootprint,base:m.base,draws:m.draws,
 project(frame:TransportFrame|undefined,domain:string,now:number){if(closed)return false;
  const ok=domain==='west'&&frame?.domain==='west'&&Number.isFinite(now)&&Number.isFinite(frame.receivedAt)&&now>=frame.receivedAt&&now-frame.receivedAt<=1000;
  if(!ok){m.project(undefined);return false;}if(id==='turnout'){const b=frame.workshop?.track?.thrown;if(typeof b!=='boolean'){m.project(undefined);return false;}
   (m as Awaited<ReturnType<typeof mountOriginalCraterTurnout>>).project(b);return true;}
  return (m as Awaited<ReturnType<typeof mountOriginalBellOrDial>>).project(frame.workshop);
 },dispose(){if(!closed){closed=true;m.dispose();}}};
}
