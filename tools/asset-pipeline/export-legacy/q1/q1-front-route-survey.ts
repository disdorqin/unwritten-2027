import {mountainActivation,mountainCrossing} from '../../../../src/client/engine/world/mounted-mountain-route';
import {a31OutdoorMountainNorth} from '../../../voxel-tavern/town-blockout/town-a31-outdoor-presence';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createMountedPresenceCablePolicy} from '../../../voxel-tavern/town-blockout/mounted-presence-cable-policy';
import {createCableLineAuthority} from '../../../../src/presence/cable-line-authority';
import {prepareLegacyFrontRidgeConnectorSupport,LEGACY_FRONT_RIDGE_CONNECTOR_SOURCE as pin} from '../../../../src/client/engine/physics/legacy-front-ridge';

type Foot={east:number;north:number;height:number};
const root=new URL('../../../../',import.meta.url),cm=(x:number)=>Math.round(x*100)/100;
const roundFoot=(p:Foot)=>({east:cm(p.east),north:cm(p.north),height:cm(p.height)});
const sha=(path:string)=>createHash('sha256').update(readFileSync(new URL(path,root),'utf8').replaceAll('\r\n','\n')).digest('hex');

/** Same pinned field, real original mounted obstacles, unchanged bidirectional
 * slope and authority predicates. Outputs route source data, never movement. */
export async function surveyQ1FrontRoute(mode:'historic'|'middle'|'summit'='historic'){
 // The original connector detours beyond N750 before climbing back south.
 // Keep the historical constrained fixture distinct from the full wire survey.
 const fullDomain=mode!=='historic';
 const domainAt=(p:Foot)=>fullDomain&&p.north>a31OutdoorMountainNorth?'mountain':'town';
 const raw=Uint8Array.from(readFileSync(new URL('public'+pin.supportUri,root))).buffer;
 const support=await prepareLegacyFrontRidgeConnectorSupport(raw,pin.reviewSha256);
 const originalPath='assets-source/world-v4/review-d6-pre/d-front-ridge-playtest-waypoints.json';
 const old:Foot[]=JSON.parse(readFileSync(new URL(originalPath,root),'utf8'));
 const now=()=>1795850001000;
 const scene=await createMountedPresenceCablePolicy({authority:createCableLineAuthority(now),now,dawnEpoch:now()-1000,candidateRearConnector:true});
 const sx=old[0]!.east,sy=old[0]!.north,goal=mode==='middle'?scene.front.baseToMiddleGuide.at(-1)!:old.at(-1)!;
 const step=1,key=(x:number,y:number)=>x+','+y;
 const nodes=new Map<string,Foot|null>(),edges=new Map<string,boolean>();
 let searched=0,edgeChecks=0;
 const point=(x:number,y:number)=>{
  const id=key(x,y);if(nodes.has(id))return nodes.get(id)!;
  const east=sx+x*step,north=sy+y*step,s=support.sample(east,north);
  const p=s&&east>=(fullDomain?180:270)&&east<=565&&north>=340&&north<=(fullDomain?799:675)?{east,north,height:s.heightH}:null;
  const accepted=p&&scene.mountedGuestMotion.supportsStep(domainAt(p),p,p,0)&&!scene.front.blocked(east,north,p.height,.27)?p:null;
  nodes.set(id,accepted);return accepted;
 };
 const edge=(a:Foot,b:Foot)=>{
  const distance=Math.hypot(b.east-a.east,b.north-a.north);
  if(Math.abs(b.height-a.height)>.72*distance)return false;
  const k=[a.east,a.north,b.east,b.north].join(',');if(edges.has(k))return edges.get(k)!;
  edgeChecks++;let previous=a,ok=true;
  const count=Math.ceil(distance/.125);
  for(let i=1;i<=count;i++){
   const east=a.east+(b.east-a.east)*i/count,north=a.north+(b.north-a.north)*i/count,s=support.sample(east,north);
   if(!s){ok=false;break;}const p={east,north,height:s.heightH};
   if(!scene.front.allowsUphill(previous,p)||!scene.front.allowsUphill(p,previous)||
     scene.front.blocked(east,north,p.height,.27)||
     !scene.mountedGuestMotion.supportsStep(domainAt(previous),roundFoot(previous),roundFoot(p),1/60)||
     !scene.mountedGuestMotion.supportsStep(domainAt(p),roundFoot(p),roundFoot(previous),1/60)){ok=false;break;}
   previous=p;
  }edges.set(k,ok);edges.set([b.east,b.north,a.east,a.north].join(','),ok);return ok;
 };
 type Item={x:number;y:number;id:string;cost:number;rank:number};
 const heap:Item[]=[];
 const push=(v:Item)=>{heap.push(v);let i=heap.length-1;while(i){const p=(i-1)>>1;if(heap[p]!.rank<=v.rank)break;heap[i]=heap[p]!;i=p;}heap[i]=v;};
 const pop=()=>{const top=heap[0]!,end=heap.pop()!;if(heap.length){let i=0;while(i*2+1<heap.length){let child=i*2+1;if(child+1<heap.length&&heap[child+1]!.rank<heap[child]!.rank)child++;if(heap[child]!.rank>=end.rank)break;heap[i]=heap[child]!;i=child;}heap[i]=end;}return top;};
 const costs=new Map<string,number>([[key(0,0),0]]),prev=new Map<string,string>();
 const h=(p:Foot)=>Math.hypot(p.east-goal.east,p.north-goal.north)+Math.abs(p.height-goal.height)*.3;
 let found:Item|undefined,closest:Foot|undefined,best=Infinity;
 try{
  const start=point(0,0);assert(start,'original station departure source unavailable');push({x:0,y:0,id:key(0,0),cost:0,rank:h(start)});
  while(heap.length){
   const current=pop();if(current.cost!==costs.get(current.id))continue;searched++;
   const a=point(current.x,current.y)!;
   if(h(a)<best){best=h(a);closest=a;}
   if(Math.hypot(a.east-goal.east,a.north-goal.north)<=1.5&&edge(a,goal)){found=current;break;}
   if(searched>180000)break;
   for(const[dx,dy]of[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]]){
    const x=current.x+dx!,y=current.y+dy!,b=point(x,y);if(!b||!fullDomain&&!edge(a,b))continue;
    const id=key(x,y),distance=Math.hypot(dx!,dy!),cost=current.cost+distance+Math.abs(b.height-a.height)*.18;
    if(cost>=(costs.get(id)??Infinity)||fullDomain&&!edge(a,b))continue;costs.set(id,cost);prev.set(id,current.id);push({x,y,id,cost,rank:cost+h(b)});
   }
  }
  assert(found,'no legal unchanged-source front route found; '+JSON.stringify({searched,edgeChecks,nodeCount:nodes.size,closest,goal,goalStanding:scene.mountedGuestMotion.supportsStep('town',goal,goal,0)}));
  const path:Foot[]=[goal];let at:string|undefined=found.id;
  while(at){const[x,y]=at.split(',').map(Number);path.push(point(x!,y!)!);at=prev.get(at);}path.reverse();
  let length=0,samples=0,rejected=0;const failureExamples=[];
  const transfers:{source:string;target:string;foot:Foot}[]=[];
  for(const reverse of[false,true]){
   const route=reverse?[...path].reverse():path;
   let domain:string=domainAt(route[0]!);
   if(fullDomain)assert(mountainActivation(domain,route[0]!));
   for(let j=1;j<route.length;j++){
    const a=route[j-1]!,b=route[j]!,d=Math.hypot(b.east-a.east,b.north-a.north),count=Math.ceil(d/.125);if(!reverse)length+=d;
    let previous=a;
    for(let i=1;i<=count;i++){
     const east=a.east+(b.east-a.east)*i/count,north=a.north+(b.north-a.north)*i/count,s=support.sample(east,north)!;
     const p={east,north,height:s.heightH};samples++;
     const checkStep=(from:Foot,to:Foot)=>{
      if(!scene.mountedGuestMotion.supportsStep(domain,roundFoot(from),roundFoot(to),1/60)){rejected++;failureExamples.push({domain,from,to});}
     };
     const crossing=fullDomain&&mountainCrossing(domain,previous,p);
     if(crossing){
      const {point,target}=crossing;
      const height=support.sample(point.east,point.north)!.heightH;
      assert(Math.abs(height-point.height)<=.45);
      const foot=roundFoot({...point,height});
      checkStep(previous,foot);
      const policy=scene.worldTransferPolicies!.find(x=>x.accepts(domain,target));
      assert(policy);
      const acceptedPose={...foot,yaw:0};
      const result=await policy.resolve({sourceDomain:domain,targetDomain:target,playerId:'offline-geometry-probe',
       sourceRevision:transfers.length,requestId:'survey-'+transfers.length,acceptedPose},'not-a-network-guest');
      assert(result.kind==='accepted',JSON.stringify({domain,target,foot,result}));
      assert.equal(result.targetDomain,target);
      assert.deepEqual(result.landing,acceptedPose);
      transfers.push({source:domain,target,foot});
      domain=target;
      previous=foot;
     }

     if(fullDomain)assert(mountainActivation(domain,p),JSON.stringify({domain,p}));
     checkStep(previous,p);
     previous=p;
    }
   }
  }
  if(mode==='middle')assert.deepEqual(transfers.map(t=>t.target),['mountain','town','mountain','town']);
  if(fullDomain)assert.deepEqual(transfers.map(t=>t.foot),transfers.map(t=>t.foot).reverse());
  assert.equal(rejected,0,JSON.stringify(failureExamples.slice(0,2)));
  const originalReceipt=JSON.parse(readFileSync(new URL('assets-source/world-v4/review-d6-pre/d-front-ridge-playtest-receipt.json',root),'utf8'));
  const reproduced=originalReceipt.map((r:{bad:{from:Foot;to:Foot}[]})=>r.bad.filter(({from,to})=>!scene.mountedGuestMotion.supportsStep('town',from,to,1/60)).length);
  return {schemaVersion:1,candidateOnly:true,mountAllowed:false,authority:'none',scope:'unchanged R2 source legal alternate walking centreline, offline original policy checks; no player movement, browser traversal or authority granted',
   support:{...pin},sources:[originalPath,'tools/voxel-tavern/town-blockout/mounted-presence-cable-policy.ts','tools/voxel-tavern/town-blockout/town-d-r30-production-ridge.ts'].map(path=>({path,sha256LF:sha(path)})),
   oldEvidence:{declaredDirectionalRejects:originalReceipt.map((r:{deny:number})=>r.deny),savedFailureExamples:originalReceipt.map((r:{bad:unknown[]})=>r.bad.length),reproducedSavedFailures:reproduced,reason:'original endpoints may stand while a centimetre-quantized continuous step crosses an unwalkable grade; no source terrain or guard is loosened'},
   route:{frame:'world ENH',start:path[0],end:path.at(-1),waypoints:path,metres:length,bidirectionalSamples:samples,rejected,...(fullDomain?{transfers}:{})},search:{searched,edgeChecks,nodeCount:nodes.size},
   remaining:['D normal-input player run and same-foot town/mountain boundary handoff','C same fixed source closure and actual route presentation; no cut/fill delta required'],newTerrainVertices:0,newColliders:0};
 }finally{scene.dispose?.();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
 if(process.argv.includes('--full-domain')||process.argv.includes('--middle-station')){
  const {route,search}=await surveyQ1FrontRoute(process.argv.includes('--middle-station')?'middle':'summit');
  console.log(JSON.stringify({end:route.end,metres:route.metres,samples:route.bidirectionalSamples,rejected:route.rejected,
   transfers:route.transfers,eastMin:Math.min(...route.waypoints.map(p=>p.east)),northMax:Math.max(...route.waypoints.map(p=>p.north)),search}));
 }else{
 const output=new URL('../../../../assets-source/world-v4/legacy/q1/q1-front-route-alternative.json',import.meta.url),result=await surveyQ1FrontRoute();
 if(process.argv.includes('--write'))writeFileSync(output,JSON.stringify(result,null,2)+'\n');
 else assert.deepEqual(JSON.parse(readFileSync(output,'utf8')),result);
 console.log(JSON.stringify({route:result.route.metres,samples:result.route.bidirectionalSamples,reproduced:result.oldEvidence.reproducedSavedFailures,search:result.search}));
}
}
