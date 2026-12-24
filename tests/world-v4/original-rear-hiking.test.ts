/** Source-level continuous route check. The original obstacle owner stays
 * mounted in isolation; the new 4.0 S is the only floor authority. No GPU,
 * authenticated domain transfer, or automatic admission. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {createTownD2R30ProductionHost} from '../../tools/voxel-tavern/town-blockout/town-d2-r30-production-host';
import {createA32SouthSectorInstaller} from '../../tools/voxel-tavern/town-blockout/town-a32-south-installer';
import {installWestSectorAsync,createEastSectorInstaller} from '../../tools/voxel-tavern/town-blockout/town-d2-r30-sector-installers';
import {retireA31LegacySectorOverlays} from '../../tools/voxel-tavern/town-blockout/town-a31-summit-visual-ownership';
import {hikingWaypoints,certifyHiking,createHikingProbe,type HikingFoot,type HikingPoint,type HikingSurface} from '../../tools/voxel-tavern/town-blockout/town-a32-summit-hiking';
import {nightBWestPeak} from '../../tools/voxel-tavern/town-blockout/town-night-b-summit-west-relief';
import {southGullyNorth} from '../../tools/voxel-tavern/town-blockout/town-night-a-summit-landform';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
import {loadOriginalRearGround} from '../../src/client/engine/world/original-rear-ground';
import {LocalWalkSim,WALK_METRES_PER_SECOND,BODY_RADIUS,STEP_HEIGHT} from '../../src/client/engine/player/walk-sim';
const bytes=async(uri:string)=>Uint8Array.from(readFileSync('public'+uri.split('?')[0])).buffer;
/** Offline A* proposal using the original .70 hiking grade, then exact
 * certification by the original .25m edge oracle. No altered terrain. */
function surveyBranch(host:HikingSurface,start:HikingPoint,goal:HikingPoint,grid={step:8,west:-700,east:100,south:220,north:1020}){
 const {step,west,east,south,north}=grid,cols=(east-west)/step+1,rows=(north-south)/step+1;
 const probe=createHikingProbe(host),cache=new Map<number,HikingFoot|undefined>();
 const at=(k:number)=>{if(!cache.has(k))cache.set(k,probe.foot(west+(k%cols)*step,south+Math.floor(k/cols)*step));return cache.get(k)};
 const near=(p:HikingPoint)=>Math.round((p.north-south)/step)*cols+Math.round((p.east-west)/step);
 const a=probe.foot(start.east,start.north),b=probe.foot(goal.east,goal.north);
 assert(a&&b,'branch endpoint not supported '+JSON.stringify({start,goal,a,b,heights:[host.supportAt(start.east,start.north),host.supportAt(goal.east,goal.north)]}));
 const connect=(p:HikingFoot)=>{
  const k=near(p),x=k%cols,y=Math.floor(k/cols),choices:number[]=[];
  for(let dx=-2;dx<=2;dx++)for(let dy=-2;dy<=2;dy++){const xx=x+dx,yy=y+dy;if(xx>=0&&xx<cols&&yy>=0&&yy<rows)choices.push(yy*cols+xx)}
  const distance=(j:number)=>Math.hypot(west+j%cols*step-p.east,south+Math.floor(j/cols)*step-p.north);
  choices.sort((a,b)=>distance(a)-distance(b)||a-b);
  const found=choices.find(j=>{const q=at(j);return q&&probe.edge(p,q)&&probe.edge(q,p)});
  assert(found!==undefined,'no legal lattice attachment '+JSON.stringify(p));return found;
 };
 const first=connect(a),last=connect(b);
 const heap:{id:number;cost:number;priority:number}[]=[],costs=new Map<number,number>([[first,0]]),parents=new Map<number,number>();
 const heuristic=(id:number)=>Math.hypot(west+(id%cols)*step-goal.east,south+Math.floor(id/cols)*step-goal.north);
 function push(v:typeof heap[number]){let i=heap.length;heap.push(v);while(i>0){const p=(i-1)>>1;if(heap[p].priority<=v.priority)break;heap[i]=heap[p];i=p;}heap[i]=v}
 function pop(){const top=heap[0],v=heap.pop()!;if(heap.length){let i=0;while(i*2+1<heap.length){let j=i*2+1;if(j+1<heap.length&&heap[j+1].priority<heap[j].priority)j++;if(heap[j].priority>=v.priority)break;heap[i]=heap[j];i=j;}heap[i]=v}return top}
 push({id:first,cost:0,priority:heuristic(first)});let expanded=0;
 while(heap.length){
  const cur=pop(),k=cur.id;if(cur.cost!==costs.get(k))continue;
  if(k===last){
   const path:HikingFoot[]=[b];for(let j=k;;j=parents.get(j)!){path.push(at(j)!);if(j===first)break}path.push(a);path.reverse();
   const compact:HikingFoot[]=[path[0]];
   for(let i=0;i<path.length-1;){let j=Math.min(path.length-1,i+6);while(j>i+1&&!probe.edge(path[i],path[j]))j--;compact.push(path[j]);i=j}
   const forward=certifyHiking(host,compact),back=certifyHiking(host,[...compact].reverse());
   assert(forward.ready&&back.ready,'compacted branch failed exact source certification');
   return {...forward,expanded,searchSamples:probe.samples()};
  }
  expanded++;const p=at(k)!,x=k%cols,y=Math.floor(k/cols);
  for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
   const xx=x+dx,yy=y+dy;if(xx<0||xx>=cols||yy<0||yy>=rows)continue;
   const j=yy*cols+xx,q=at(j);if(!q)continue;
   const d=Math.hypot(p.east-q.east,p.north-q.north),rise=Math.abs(p.height-q.height),cost=cur.cost+d+rise*.75;
   if(rise>.700001*d||cost>=(costs.get(j)??Infinity)||!probe.edge(p,q))continue;
   costs.set(j,cost);parents.set(j,k);push({id:j,cost,priority:cost+heuristic(j)});
  }
 }
 throw Error('no certified branch path '+JSON.stringify({start,goal,expanded,samples:probe.samples()}));
}
test('actual fixed rear S and original obstacle owner preserve the authored hiking route in both directions',async()=>{
 const {registry}=await loadOriginalRearGround({fetchBytes:bytes}),index=new SupportIndex(),releases:(()=>void)[]=[];
 const h=createTownD2R30ProductionHost({arrivalHeight:347,includeRopeway:false,deferDetails:true});
 try{
  for(const name of h.pendingDetails())h.mountDetails(name);
  h.install('A',createA32SouthSectorInstaller());
  await h.installAsync('B',(p,valid)=>installWestSectorAsync(p,{valid,yieldTask:async()=>{}}));
  h.install('C2',createEastSectorInstaller());
  retireA31LegacySectorOverlays(h.group);
  for(const c of registry.chunks){
   const a=registry.sharedAssets![c.assetIds![0]],i=c.instances[0],raw=JSON.parse(readFileSync('public'+a.collision.uri,'utf8'));
   for(const s of toSupportColliders(parseCollisionSidecar(raw,a.assetId),i.instanceId,i.transform,{domainId:c.domainId}).surfaces)releases.push(index.registerSurface({...s,chunkId:c.chunkId,instanceId:i.instanceId}));
  }
  const get=(e:number,n:number)=>index.query({east:e+300,north:n+676,heightH:900,maxDrop:1000,domainId:'summit'})?.topH;
  const probe: HikingSurface={surfaceAt:get,supportAt:get,blocked:(e,n,y,r,b)=>h.blocked(e,n,y,r,b)};
  const obstacle=index.registerSurface({id:'original-rear-obstacle-oracle',domainId:'summit',bounds:{west:-800,east:1400,south:666,north:2466,bottomH:0,topH:900},sample:()=>null,blocksBody:q=>h.blocked(q.east-300,q.north-676,q.standH,q.radius,q.bodyHeight)});
  releases.push(obstacle);
  const old=certifyHiking(h,hikingWaypoints),next=certifyHiking(probe,hikingWaypoints),back=certifyHiking(probe,[...hikingWaypoints].reverse());
  console.log('C_HIKING_CERT '+JSON.stringify({old:old.ready,next:next.ready,back:back.ready,failed:!next.ready&&next.failed,samples:next.samples,maxGrade:next.maxGrade,metres:next.metres}));
  assert(old.ready&&next.ready&&back.ready);
  const gully={east:-250,north:southGullyNorth(-250)};
  const southBranch=surveyBranch(probe,hikingWaypoints[8],gully);
  console.log('C_SOUTH_BRANCH '+JSON.stringify({metres:southBranch.metres,samples:southBranch.samples,path:southBranch.path}));
  const approach={east:nightBWestPeak.east+32,north:nightBWestPeak.north};
  const westBranch=surveyBranch(probe,gully,approach);
  const summitBranch=surveyBranch(probe,approach,nightBWestPeak,{step:.5,west:-570,east:-510,south:880,north:920});
  console.log('C_WEST_SUMMIT '+JSON.stringify(summitBranch));
  console.log('C_REAR_BRANCH_CERT '+JSON.stringify({south:southBranch,west:westBranch}));
  const route=[...next.path.slice(0,9),...southBranch.path.slice(1),...westBranch.path.slice(1),...summitBranch.path.slice(1),...summitBranch.path.slice(0,-1).reverse(),...westBranch.path.slice(0,-1).reverse(),...southBranch.path.slice(0,-1).reverse(),...next.path.slice(9)];
  let frames=0,metres=0,maxCentreDelta=0,maxContactError=0,maxStepDelta=0,airFrames=0;
  const sim=new LocalWalkSim({east:route[0].east+300,north:route[0].north+676,height:route[0].height},index);sim.setDomainId('summit');
  for(const p of [...route.slice(1),...next.path.slice(0,-1).reverse()]){
   for(let k=0;k<20000;k++){
    const before=sim.pose,de=p.east+300-before.east,dn=p.north+676-before.north,d=Math.hypot(de,dn);if(d<.005)break;
    const mag=Math.sqrt(Math.min(1,d/(WALK_METRES_PER_SECOND/60))),after=sim.update(1/60,{right:de/d*mag,forward:dn/d*mag,lookDx:0,lookDy:0,jumpPressed:false,sprintHeld:false});
    frames++;metres+=Math.hypot(after.east-before.east,after.north-before.north);airFrames+=Number(!after.grounded);
    const height=get(after.east-300,after.north-676);assert(height!==undefined);
    maxCentreDelta=Math.max(maxCentreDelta,Math.abs(after.height-height));
    // Continuous original rear terrain owns the centre foot. The four rim
    // probes may select authored solid treads but cannot borrow higher terrain.
    const contacts=[[0,0],[BODY_RADIUS,0],[-BODY_RADIUS,0],[0,BODY_RADIUS],[0,-BODY_RADIUS]].map(([e,n],i)=>index.query({east:after.east+e,north:after.north+n,heightH:before.height+STEP_HEIGHT,maxDrop:STEP_HEIGHT+.46,domainId:'summit',rim:i!==0})?.topH).filter((v):v is number=>v!==undefined);
    assert(contacts.length>0);
    maxContactError=Math.max(maxContactError,Math.abs(after.height-Math.max(...contacts)));
    maxStepDelta=Math.max(maxStepDelta,after.height-before.height);
    assert(Math.abs(after.height-Math.max(...contacts))<1e-6,'foot not on original eligible support');
    assert(after.height-before.height<=STEP_HEIGHT+1e-6,'step allowance exceeded');
    assert.equal(sim.blockedCount,0,'original obstacle route blocked '+JSON.stringify({before,after,p}));
    assert(k!==19999);
   }
   assert(Math.hypot(sim.pose.east-p.east-300,sim.pose.north-p.north-676)<.005);
  }
  console.log('C_HIKING_WALK '+JSON.stringify({frames,metres,maxCentreDelta,maxContactError,maxStepDelta,airFrames,final:sim.pose,authority:'none'}));
  assert.equal(airFrames,0);assert.equal(sim.pose.grounded,true);
  assert(maxContactError<1e-6&&maxStepDelta<=STEP_HEIGHT+1e-6);
  assert.equal(sim.pose.east,300);assert.equal(sim.pose.north,668);assert.equal(sim.pose.height,347);
 }finally{for(const release of releases.reverse())release();h.dispose()}
 assert.equal(index.diagnostics.analyticSurfaces,0);
});
