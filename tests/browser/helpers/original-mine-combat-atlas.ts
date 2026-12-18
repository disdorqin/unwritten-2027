import type {Page} from '@playwright/test';
import type {P} from '../../world-v4/original-mine-route-survey';
import {planOriginalPumpWalk} from './original-pump-walk';

/** A route guide only. Every saved edge was measured with the original capsule;
 * it never moves the player or grants the server any runtime state. */
export type MineRouteAtlas=Readonly<Record<string,readonly P[]>>;
const key=(p:P)=>[p.east,p.north,p.height].map(v=>v.toFixed(5)).join(':');
const dist=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north,a.height-b.height);

/** The survey paths have a common root. Select an undirected path in that
 * tree without retracing the player's approach to the bed on each encounter. */
export function walkBetweenMineSites(atlas:MineRouteAtlas,source:P,target:string){
 const to=atlas[target];if(!to?.length)return;
 let near:readonly P[]|undefined,k=-1,d=Infinity;
 for(const route of Object.values(atlas))for(let i=0;i<route.length;i++){
  const r=dist(source,route[i]!);
  if(r<d){near=route;k=i;d=r;}
 }
 if(!near||k<0||d>3)return;
 let fork=-1;
 while(fork+1<=k&&fork+1<to.length&&key(near[fork+1]!)===key(to[fork+1]!))fork++;
 if(fork<0)return;
 const full=[...near.slice(fork,k+1).reverse(),...to.slice(fork+1)];
 const path:P[]=[];
 for(let i=0;i<full.length;i++){
  const p=full[i]!,last=path.at(-1),prev=full[i-1],next=full[i+1];
  const angle=(a:P,b:P)=>Math.atan2(b.north-a.north,b.east-a.east);
  const corner=prev&&next&&Math.abs(Math.sin((angle(prev,p)-angle(p,next))/2))>1e-5;
  if(corner||!last||i===full.length-1||dist(last,p)>=1.6)path.push(p);
 }
 return {join:near[k]!,joinDistance:d,path};
}

/** The real walk, not the survey, certifies destination use. Joining the
 * graph is also a real capsule check: the nearest point can be across a wall. */
export async function approachOriginalMineSite(page:Page,atlas:MineRouteAtlas,source:P,target:string,
  ordinaryWalk:(point:P,tolerance:number)=>Promise<void>){
 const route=walkBetweenMineSites(atlas,source,target);
 if(!route)throw Error('No certified original connector for '+target+' from '+JSON.stringify(source));
 if(route.joinDistance>.10){
  const join=await planOriginalPumpWalk(page,route.join,.12,.20,26,3200,1.1);
  if(!join.length)throw Error('Actual capsule cannot join original route for '+target);
  for(const p of join)await ordinaryWalk(p,.075);
 }
 for(let i=0;i<route.path.length;i++)await ordinaryWalk(route.path[i]!,i===0?.10:.075);
 return route.path.length;
}
