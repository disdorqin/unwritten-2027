import {Group,Raycaster,Vector3} from 'three';
import {crystalCavernTrailHeight} from './underground-crystal-cavern.js';
import type {CaveDetailPose,GoalACaveDetailLayer} from './underground-cave-detail-set.js';
type V=readonly [number,number,number];
type Site=Readonly<{id:string;origin:V;direction:V;distance:number}>;
/** Local Three XYZ (north=-Z). Only survey existing masonry faces from
 * interior dry space; no box-centre guess, fake floor or new collider. */
const sites:Record<GoalACaveDetailLayer,readonly Site[]>={
 'crystal-cavern':[-9,-8,-7.6].flatMap(n=>[-1,1].map(s=>({id:'mouth/'+n+'/'+s,origin:[s*1,crystalCavernTrailHeight(n)+1.28,-n] as V,direction:[s,0,0] as V,distance:1.2}))),
 'deep-mine':[32.6,48.6,64.6,80.6].flatMap(n=>[-1,1].map(s=>({id:'iron-gallery/'+n+'/'+s,origin:[s*3.15,1.05,-n] as V,direction:[s,0,0] as V,distance:1.1}))),
 'warrior-city':[14,16,19,22].flatMap(e=>[-1,1].map(s=>({id:'barbican/'+e+'/'+s,origin:[e,1.56,-s*6] as V,direction:[0,0,-s] as V,distance:1.2}))),
 'vault':[22,29,36,43].flatMap(n=>[-1,1].map(s=>({id:'colonnade/'+n+'/'+s,origin:[s*7.1,-1.05,-n] as V,direction:[s,0,0] as V,distance:1.25}))),
};
/** Every patch requires a contiguous physical face over the full relief
 * rectangle. Coplanar tiny brick seams are tolerated, missing rock is not.
 * All coordinates are converted back to the owning scene's local frame. */
export function surveyGoalACaveWallSites(layer:GoalACaveDetailLayer,target:Group):readonly CaveDetailPose[]{
 target.updateWorldMatrix(true,true);
 const result:CaveDetailPose[]=[];
 for(const s of sites[layer]){
  const dir=new Vector3(...s.direction),tangent=new Vector3(dir.z,0,-dir.x);
  const normal=dir.clone().negate(),up=new Vector3(0,1,0);
  const toWorldDirection=dir.clone().transformDirection(target.matrixWorld);
  const ray=new Raycaster();ray.near=.025;ray.far=s.distance;
  let distance:number|undefined,valid=true;
  for(const u of [-.19,0,.19])for(const v of [-.19,0,.19]){
   const origin=target.localToWorld(new Vector3(...s.origin).addScaledVector(tangent,u).addScaledVector(up,v));
   ray.set(origin,toWorldDirection);
   const hit=ray.intersectObject(target,true).find(hit=>{
    let node=hit.object;while(node!==target){if(!node.visible||node.name.startsWith('goal-a/'))return false;if(!node.parent)return false;node=node.parent;}
    return true;
   });
   if(!hit||Math.abs(hit.distance-(distance??hit.distance))>.025){valid=false;break}
   distance??=hit.distance;
  }
  if(!valid||distance===undefined)continue;
  const center=new Vector3(...s.origin).addScaledVector(dir,distance);
  result.push(Object.freeze({position:[center.x,center.y,center.z] as V,yaw:Math.atan2(normal.x,normal.z),scale:.18,reliefId:s.id,wallRelief:true as const}));
 }
 return Object.freeze(result);
}
