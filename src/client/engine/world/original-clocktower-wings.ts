/** Restore the 3.6 camera culling of the existing, named glTF wing interiors. */
import type {Entity} from 'playcanvas';
import {clocktowerWingVisibility} from '../../../shared/clocktower-wing-visibility';
const nodes=['Clocktower · west exhibition','Clocktower · east stair and overlook'] as const;
export function createOriginalClocktowerWings(){
 let tower:Entity|undefined,parts:readonly [Entity,Entity]|undefined,prior:readonly [boolean,boolean]|undefined;
 const attach=(source:Entity|undefined)=>{
  if(source===tower)return;
  if(parts&&prior)for(const i of [0,1] as const)parts[i].enabled=prior[i];
  tower=undefined;parts=undefined;prior=undefined;
  if(!source)return;
  const west=source.findByName(nodes[0]) as Entity|null,east=source.findByName(nodes[1]) as Entity|null;
  if(!west||!east||west===east)throw Error('original clocktower wings are missing from the mounted GLB');
  tower=source;parts=[west,east];prior=[west.enabled,east.enabled];
 };
 return {attach,dispose:()=>attach(undefined),update(eye:Readonly<{x:number;y:number;z:number}>){
  if(!tower||!parts)return;
  const origin=tower.getPosition(),show=clocktowerWingVisibility(eye.x-origin.x,origin.z-eye.z,eye.y-origin.y);
  if(parts[0].enabled!==show.west)parts[0].enabled=show.west;
  if(parts[1].enabled!==show.east)parts[1].enabled=show.east;
 }};
}
