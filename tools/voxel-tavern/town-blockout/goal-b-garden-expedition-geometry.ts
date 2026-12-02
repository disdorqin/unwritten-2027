import {buildGoalBFloatingGardenSharedTerrainRooms} from './goal-b-floating-garden-rooms';
import {getGoalBExpeditionManifest} from './goal-b-expedition-manifest';
import type {GoalBExpeditionPolicyHost} from './goal-b-expedition-transfer-policy';
type Rooms=Awaited<ReturnType<typeof buildGoalBFloatingGardenSharedTerrainRooms>>;
type GardenId='alien-garden-dome'|'alien-garden-isles';
type Foot={east:number;north:number;height:number};
const isGarden=(id:string):id is GardenId=>id==='alien-garden-dome'||id==='alien-garden-isles';
/** Uses the actual GA21 scene, including trees and collision, not a flat pad. */
export function createGoalBGardenExpeditionGeometry(build:()=>Promise<Rooms>){
 let rooms:Rooms|undefined,pending:Promise<boolean>|undefined,disposed=false;
 const certified=new Set<string>();
 function canStand(id:string,p:Foot){
  const room=rooms?.getRoom(id);
  if(!room||![p.east,p.north,p.height].every(Number.isFinite)||p.east<0||p.north<0||p.east>512||p.north>512)return false;
  const h=room.scene.surfaceAt(p.east,p.north,p.height)?.height;
  return h!==undefined&&Math.abs(h-p.height)<=.025&&!room.scene.blocked(p.east,p.north,h,.28,1.7);
 }
 function resolve(id:string,anchor:Parameters<GoalBExpeditionPolicyHost['resolvePlanetAnchor']>[1]){
  if(!rooms||!isGarden(id))return;
  const m=getGoalBExpeditionManifest(id)!;
  const local=[m.entry,m.return].find(p=>p.east+m.origin.east===anchor.east&&p.north+m.origin.north===anchor.north&&p.yaw===anchor.yaw&&anchor.heightSource==='canonical-support');
  if(!local)return;
  const h=rooms.terrain[id].supportAt(local.east,local.north);
  if(h===undefined)return;
  const p={east:local.east,north:local.north,height:h};
  if(canStand(id,p))return p;
 }
 function prepare(id:string):Promise<boolean>{
  if(disposed||!isGarden(id))return Promise.resolve(false);
  if(rooms)return Promise.resolve(certified.has(id));
  if(!pending)pending=build().then(r=>{
   if(disposed){r.dispose();return false;}
   rooms=r;
   for(const d of ['alien-garden-dome','alien-garden-isles'] as const){
    const m=getGoalBExpeditionManifest(d)!;
    if([m.entry,m.return].every(p=>!!resolve(d,{...p,east:p.east+m.origin.east,north:p.north+m.origin.north})))certified.add(d);
   }
   return true;
  }).catch(()=>false).finally(()=>{pending=undefined;});
  return pending.then(ok=>ok&&certified.has(id));
 }
 function step(id:string,from:Foot,east:number,north:number){
  const scene=rooms?.getRoom(id)?.scene;
  if(!scene||!certified.has(id)||!canStand(id,from)||![east,north].every(Number.isFinite))return;
  const d=Math.hypot(east-from.east,north-from.north);if(d>.35)return;
  let p=from;const count=Math.max(1,Math.ceil(d/.04));
  for(let i=1;i<=count;i++){
   const e=from.east+(east-from.east)*i/count,n=from.north+(north-from.north)*i/count;
   if(e<0||e>512||n<0||n>512)return;
   const h=scene.surfaceAt(e,n,p.height)?.height;
   if(h===undefined||!Number.isFinite(h)||h-p.height>.22||p.height-h>.35||scene.blocked(e,n,h,.28,1.7))return;
   p={east:e,north:n,height:h};
  }
  return p;
 }
 return {prepare,ready:(id:string)=>!disposed&&certified.has(id),resolvePlanetAnchor:resolve,canStand,step,
  dispose(){disposed=true;certified.clear();rooms?.dispose();rooms=undefined;}};
}
