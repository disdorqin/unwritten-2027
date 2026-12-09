/** Actual original mine geometry and passage query, no host or new gate permission. */
import assert from 'node:assert/strict';
import {createUndergroundMineLayout} from '../../../src/shared/underground-mine-layout.ts';
import {undergroundMineSpec} from '../../voxel-tavern/town-blockout/underground-domain-host.ts';
import {BufferGeometry,Float32BufferAttribute,Mesh,MeshBasicMaterial,DoubleSide,Raycaster,Vector3,Group} from 'three';
import {mountR30ReturnRelocationCandidate,surveyR30ReturnRelocation} from '../../voxel-tavern/town-blockout/town-c-r30-return-relocation-candidate.ts';
import {firstMineConnectionDatum} from '../../../src/shared/underground-second-mine-presence-domain.ts';
const mine=createUndergroundMineLayout(undergroundMineSpec),step=.5;
type P=[number,number]; const key=(p:P)=>p.join(','), xy=(s:string)=>s.split(',').map(Number) as P;
const passage=(p:P)=>{const standing=mine.queryPassage(p[0],p[1],.27,1.8,'closed');const q=standing??mine.queryPassage(p[0],p[1],.27,1.1,'closed');return q?{...q,bodyHeight:standing?1.8:1.1}:null;};
const cache=new Map<string,ReturnType<typeof passage>>();const get=(p:P)=>{const k=key(p);if(!cache.has(k))cache.set(k,passage(p));return cache.get(k)!;};
const dirs:P[]=[[1,0],[-1,0],[0,1],[0,-1]];
function find(start:P,goal:P){
 const startKey=key(start),target=key(goal),queue=[startKey],prev=new Map<string,string|null>([[startKey,null]]);
 assert.ok(get(start)&&get(goal));
 for(let i=0;i<queue.length&&!prev.has(target);i++){const a=xy(queue[i]);const h=get(a)!;
  for(const d of dirs){const b:P=[a[0]+step*d[0],a[1]+step*d[1]],k=key(b);
   if(prev.has(k)||b[0]<-120||b[0]>120||b[1]<.5||b[1]>145)continue;
   const q=get(b);if(!q||Math.abs(q.floor-h.floor)>.11)continue;
   let valid=true;for(let j=1;j<4;j++){const p:P=[a[0]+(b[0]-a[0])*j/4,a[1]+(b[1]-a[1])*j/4];if(!passage(p)){valid=false;break;}}
   if(valid){prev.set(k,queue[i]);queue.push(k);}
  }
 }
 assert.ok(prev.has(target),'no real path through closed original layout');
 const points:P[]=[];for(let k:string|null=target;k!==null;k=prev.get(k)!)points.push(xy(k));points.reverse();
 const simplified=points.filter((p,i)=>i===0||i===points.length-1||points[i-1][0]+points[i+1][0]!==2*p[0]||points[i-1][1]+points[i+1][1]!==2*p[1]);
 return {points:simplified,visited:queue.length};
}
const meshes=Object.entries(mine.mesh).filter(([kind])=>kind!=='water').map(([name,p])=>{const g=new BufferGeometry();g.setAttribute('position',new Float32BufferAttribute(p,3));const m=new Mesh(g,new MeshBasicMaterial({side:DoubleSide}));m.name=name;m.updateMatrixWorld(true);return m;});
const ray=new Raycaster(),sample=(points:P[])=>{
 let samples=0,crouch=0,wet=0,maxFloorError=0,minClear=Infinity,meshMiss=0;
 for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],count=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.125);
  for(let j=0;j<=count;j++){const p:P=[a[0]+(b[0]-a[0])*j/count,a[1]+(b[1]-a[1])*j/count],q=passage(p);assert.ok(q,JSON.stringify(p));samples++;if(q.bodyHeight===1.1)crouch++;if(q.waterDepth>0)wet++;minClear=Math.min(minClear,q.clearance);
   ray.set(new Vector3(p[0],q.floor+.12,p[1]),new Vector3(0,-1,0));ray.far=.24;const hit=ray.intersectObjects(meshes,false)[0];if(!hit)meshMiss++;else maxFloorError=Math.max(maxFloorError,Math.abs(hit.point.y-q.floor));
  }
 }
 return {samples,crouch,wet,maxFloorError,minClear,meshMiss};
};
const start:P=[0,2],side:P=[-99.5,72.5],sideExact:P=[-99.35,72.5],camp:P=[2.5,40];
const inbound=find(start,side),ret=find(side,camp);
inbound.points.push(sideExact);ret.points.unshift(sideExact);
const datum=firstMineConnectionDatum;const c=Math.cos(datum.yaw),s=Math.sin(datum.yaw);
const world=(p:P,h:number)=>({east:datum.landing.east+c*(p[0]-datum.localPool[0])+s*(p[1]-datum.localPool[2]),north:datum.landing.north+s*(p[0]-datum.localPool[0])-c*(p[1]-datum.localPool[2]),height:datum.landing.height+h-datum.localPool[1]});
const worldPoints=(pts:P[])=>pts.map(p=>{const q=passage(p)!;return {...world(p,q.floor),local:p,bodyHeight:q.bodyHeight,waterDepth:q.waterDepth};});
const orig=surveyR30ReturnRelocation(),parent=new Group(),room=mountR30ReturnRelocationCandidate(parent,{joinedTrial:true});
const output={candidateOnly:true,mountAllowed:false,closedGate:'closed',source:'createUndergroundMineLayout(undergroundMineSpec); exact queryPassage; actual mesh rays; fixed local pool and side wall',inbound:{...inbound,...sample(inbound.points),world:worldPoints(inbound.points)},returnToOriginalCamp:{...ret,...sample(ret.points),world:worldPoints(ret.points)},returnShaftSurvey:orig,limitations:'Pool water and original crouch required. Original camp recovery is not a return-shaft departure. No live movement, old wall cut, actual lift or permission changes.'};
console.log(JSON.stringify(output));
room.dispose();for(const m of meshes){m.geometry.dispose();m.material.dispose();}
