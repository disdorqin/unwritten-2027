/** Scoped original pool/shore/gallery connection to the reviewed relocated
 * return room. The original layout defines the floor and capsule clearance;
 * this is not a new mine, water surface, portal or transport authority. */
import type {SupportIndex,SupportSurfaceProvider} from './support';
import {createUndergroundMineLayout,type UndergroundMineSpec} from '../../../shared/underground-mine-layout';
import {createOriginalReturnRoom,type OriginalReturnRoomPolicy} from './original-return-room';

const spec:UndergroundMineSpec={
 pool:{length:4,width:6,depth:1.2,shaftAperture:{width:2,length:2}},shoreLength:8,
 gallery:{length:20,drop:1,railGauge:1,railWidth:.08},collapse:{length:3,width:1.2,height:1.3},
 camp:{length:10,side:'right',extension:5,openBackForExpansion:true,crystalGate:true,thinWalls:true,supportAnnex:true,returnBay:true,runningMainline:true},
 walker:{radius:.27,standingHeight:1.8,crouchingHeight:1.1,maxGrade:.2},
};
let layout:ReturnType<typeof createUndergroundMineLayout>|undefined;
const closedThinWalls:ReadonlySet<string>=new Set();
const owns=(x:number,z:number)=>(x>=-.8&&x<=.8&&z>=1&&z<=16.5)||(x>=-2.27&&x<=.8&&z>=15.3&&z<=16.3);
export function createOriginalMineReturnLink(data:OriginalReturnRoomPolicy,chunkId:string){
 const room=createOriginalReturnRoom(data),{yaw}=data.datum;
 const c=Math.cos(yaw),s=Math.sin(yaw);
 layout??=createUndergroundMineLayout(spec);
 const world=(x:number,z:number,h:number)=>room.toWorld(x,z,h);
 function passage(x:number,z:number,r:number,h:number){
  if(!owns(x,z))return;
  return layout!.queryPassage(x,z,r,h,'closed',closedThinWalls,true);
 }
 const corners=[[-2.27,1],[-2.27,16.5],[.8,1],[.8,16.5]].map(([x,z])=>world(x,z,-91.2));
 const provider:SupportSurfaceProvider={
  id:'original-mine-return-link:'+chunkId,domainId:'underground/mine',chunkId,
  bounds:{west:Math.min(...corners.map(p=>p.east)),east:Math.max(...corners.map(p=>p.east)),south:Math.min(...corners.map(p=>p.north)),north:Math.max(...corners.map(p=>p.north)),bottomH:-91.2,topH:-90},
  sample(e,n){const {x,z}=room.toLocal(e,n),q=passage(x,z,0,1.8);if(!q)return null;const slope=z>=4&&z<12?.15:z>=12?-.05:0,k=Math.hypot(slope,1);return {heightH:world(x,z,q.floor).height,normal:[-slope*s/k,slope*c/k,1/k]}},
  walkSupport(q){const {x,z}=room.toLocal(q.east,q.north);if(!owns(x,z))return undefined;const p=passage(x,z,q.radius,1.8);return p?world(x,z,p.floor).height:null},
  blocksBody(q){const {x,z}=room.toLocal(q.east,q.north);if(!owns(x,z))return false;const p=passage(x,z,q.radius,q.bodyHeight);return !p||q.standH<world(x,z,p.floor).height-.025||q.standH+q.bodyHeight>world(x,z,p.floor+p.clearance).height+.025}
 };
 const waypoints=[[0,2],[0,12],[0,15.8],...data.plan.path.slice(0,-1),[data.plan.approach[0],data.plan.path.at(-1)![1]],[data.plan.approach[0],data.plan.approach[2]]] as readonly (readonly [number,number])[];
 return {provider,waypoints:waypoints.map(([x,z])=>{const p=passage(x,z,.27,1.8);return p?world(x,z,p.floor):room.toWorld(x,z)}),poolBed:world(0,2,-91.2),samplePassage:passage};
}
export function leaseOriginalMineReturnLink(index:SupportIndex,data:OriginalReturnRoomPolicy,chunkId:string){return index.registerSurface(createOriginalMineReturnLink(data,chunkId).provider)}
