/** Scoped original pool/shore/gallery connection to the reviewed relocated
 * return room. The original layout defines the floor and capsule clearance;
 * this is not a new mine, water surface, portal or transport authority. */
import type {SupportIndex,SupportSurfaceProvider} from './support';
import {createUndergroundMineLayout,type UndergroundMineSpec} from '../../../shared/underground-mine-layout';
import {createOriginalReturnRoom,type OriginalReturnRoomPolicy} from './original-return-room';
import type {MineGateStage} from '../../../shared/original-crystal-winch';

export const spec:UndergroundMineSpec={
 pool:{length:4,width:6,depth:1.2,shaftAperture:{width:2,length:2}},shoreLength:8,
 gallery:{length:20,drop:1,railGauge:1,railWidth:.08},collapse:{length:3,width:1.2,height:1.3},
 camp:{length:10,side:'right',extension:5,openBackForExpansion:true,crystalGate:true,thinWalls:true,supportAnnex:true,returnBay:true,runningMainline:true},
 walker:{radius:.27,standingHeight:1.8,crouchingHeight:1.1,maxGrade:.2},
};
let layout:ReturnType<typeof createUndergroundMineLayout>|undefined;
const closedThinWalls:ReadonlySet<string>=new Set();
// The pinned original mine-cut GLB includes this intact continuation to
// the first old workface. Keep the separately mounted camp's S exclusive.
const originalWorkface=(x:number,z:number)=>x>=-12&&x<=10&&z>45&&z<=76;
const owns=(x:number,z:number)=>(x>=-.8&&x<=.8&&z>=1&&z<=16.5)||(x>=-2.27&&x<=.8&&z>=15.3&&z<=16.3)||originalWorkface(x,z);
export function createOriginalMineReturnLink(data:OriginalReturnRoomPolicy,chunkId:string,blocked?:(x:number,z:number,e:number,n:number,y:number,r:number,h:number)=>boolean,lateRegion?:(x:number,z:number)=>boolean,frontier?:{contains:(x:number,z:number)=>boolean;bounds:readonly [number,number,number,number]},crystalStage?:()=>MineGateStage|undefined){
 const room=createOriginalReturnRoom(data),{yaw}=data.datum;
 const c=Math.cos(yaw),s=Math.sin(yaw);
 layout??=createUndergroundMineLayout(spec);
 const world=(x:number,z:number,h:number)=>room.toWorld(x,z,h);
 function lateBounds(x:number,z:number){return !!lateRegion&&x>=-13&&x<19.4&&z>76&&z<138.2;}
 const mouth=(x:number,z:number)=>!!crystalStage&&Math.abs(x)<=2&&z>=137.7&&z<=140;
 const hasOwnership=(x:number,z:number)=>owns(x,z)||lateBounds(x,z)||frontier?.contains(x,z)===true||mouth(x,z);
 function passage(x:number,z:number,r:number,h:number){
  const stage=crystalStage?.()??'closed';
  // No additional closed/ajar S outside the pinned original masks. Only the
  // accepted open stage can use the original mouth's newly exposed passage.
  if(!owns(x,z)&&!(lateBounds(x,z)&&lateRegion!(x,z))&&!frontier?.contains(x,z)&&!(mouth(x,z)&&stage==='open'))return;
  if(mouth(x,z)&&z>=138.8&&stage!=='open')return;
  const p=layout!.queryPassage(x,z,r,h,stage,closedThinWalls,true);
  if(p&&originalWorkface(x,z)){
    const w=world(x,z,p.floor);
    if(!blocked||blocked(x,z,w.east,w.north,p.floor,r,h))return;
  }
  return p;
 }
 // The signed frontier mask describes floor coverage, not all wall edges.
 // At the two surveyed A03 inside bends do not let generic floor probes bypass the
 // original capsule clearance when the centre lies outside that mask.
 const blocksA03Bend=(x:number,z:number,r:number,h:number)=>!!frontier&&
  ((x>=-65.6&&x<=-64.9&&z>=71.35&&z<=72.15)||(x>=-65.75&&x<=-64.06&&z>=67.90&&z<=68.72))&&
  !!layout!.queryPassage(x,z,0,.1,'closed',closedThinWalls,true)&&
  !layout!.queryPassage(x,z,r,h,'closed',closedThinWalls,true);
 const corners=lateRegion?[[-13,1],[-13,138.2],[19.4,1],[19.4,138.2]]:[[-12,1],[-12,76],[10,1],[10,76]];
 if(frontier){const [west,east,south,north]=frontier.bounds;corners.push([west,south],[west,north],[east,south],[east,north]);}
 if(crystalStage)corners.push([-2,137.7],[-2,140],[2,137.7],[2,140]);
 const worldCorners=corners.map(([x,z])=>world(x,z,-91.2));
 const provider:SupportSurfaceProvider={
  id:'original-mine-return-link:'+chunkId,domainId:'underground/mine',chunkId,
  bounds:{west:Math.min(...worldCorners.map(p=>p.east)),east:Math.max(...worldCorners.map(p=>p.east)),south:Math.min(...worldCorners.map(p=>p.north)),north:Math.max(...worldCorners.map(p=>p.north)),bottomH:-91.2,topH:-90},
  sample(e,n){const {x,z}=room.toLocal(e,n),q=passage(x,z,0,1.8);if(!q)return null;const slope=z>=4&&z<12?.15:z>=12&&z<=16.5?-.05:0,k=Math.hypot(slope,1);return {heightH:world(x,z,q.floor).height,normal:[-slope*s/k,slope*c/k,1/k]}},
  walkSupport(q){const {x,z}=room.toLocal(q.east,q.north);if(!hasOwnership(x,z))return undefined;const p=passage(x,z,q.radius,1.8);return p?world(x,z,p.floor).height:null},
  blocksBody(q){const {x,z}=room.toLocal(q.east,q.north);if(!hasOwnership(x,z))return blocksA03Bend(x,z,q.radius,q.bodyHeight);const p=passage(x,z,q.radius,q.bodyHeight);return !p||q.standH<world(x,z,p.floor).height-.025||q.standH+q.bodyHeight>world(x,z,p.floor+p.clearance).height+.025}
 };
 const waypoints=[[0,2],[0,12],[0,15.8],...data.plan.path.slice(0,-1),[data.plan.approach[0],data.plan.path.at(-1)![1]],[data.plan.approach[0],data.plan.approach[2]]] as readonly (readonly [number,number])[];
 return {provider,waypoints:waypoints.map(([x,z])=>{const p=passage(x,z,.27,1.8);return p?world(x,z,p.floor):room.toWorld(x,z)}),poolBed:world(0,2,-91.2),samplePassage:passage};
}
export function leaseOriginalMineReturnLink(index:SupportIndex,data:OriginalReturnRoomPolicy,chunkId:string){return index.registerSurface(createOriginalMineReturnLink(data,chunkId).provider)}
