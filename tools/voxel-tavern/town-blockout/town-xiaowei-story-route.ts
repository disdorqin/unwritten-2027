import type {StarStoneLocation} from '../../../src/shared/zodiac-star-stones';
type Foot=StarStoneLocation;
/** Bounded search in the actual mounted pedestrian support field, never a scripted warp.
 * Search from the ring out through its real door to a certified plaza witness spot. */
export function surveyXiaoweiStoryRoute(ring:Foot,witness:Foot,heightAt:(e:number,n:number)=>number|undefined,
 supports:(p:Foot)=>boolean,step:(a:Foot,b:Foot)=>boolean):readonly Foot[]|undefined{
 const size=.4,margin=10;
 const minE=Math.min(ring.east,witness.east)-margin,maxE=Math.max(ring.east,witness.east)+margin;
 const minN=Math.min(ring.north,witness.north)-margin,maxN=Math.max(ring.north,witness.north)+margin;
 const key=(i:number,j:number)=>i+','+j;
 type Node={i:number;j:number;p:Foot;cost:number;score:number;parent?:Node};
 const queue:Node[]=[{i:0,j:0,p:ring,cost:0,score:Math.hypot(ring.east-witness.east,ring.north-witness.north)}];
 const best=new Map<string,number>([['0,0',0]]);
 const points=new Map<string,Foot|null>();
 const dirs=[[1,0],[-1,0],[0,1],[0,-1],[1,1],[-1,1],[1,-1],[-1,-1]];
 while(queue.length){
  queue.sort((a,b)=>b.score-a.score);
  const cur=queue.pop()!;
  if(best.get(key(cur.i,cur.j))!==cur.cost)continue;
  if(Math.hypot(cur.p.east-witness.east,cur.p.north-witness.north)<.7&&step(cur.p,witness)&&step(witness,cur.p)){
   const route=[witness];for(let n:Node|undefined=cur;n;n=n.parent)route.push(n.p);
   return route; // plaza -> ring
  }
  if(best.size>24000)return;
  for(const [di,dj] of dirs){
   const i=cur.i+di!,j=cur.j+dj!,k=key(i,j),east=ring.east+i*size,north=ring.north+j*size;
   if(east<minE||east>maxE||north<minN||north>maxN)continue;
   const cost=cur.cost+Math.hypot(di!,dj!)*size;
   if((best.get(k)??Infinity)<=cost)continue;
   let p=points.get(k);
   if(p===undefined){const h=heightAt(east,north);p=h===undefined?null:{east,north,height:h,layer:ring.layer};if(p&&!supports(p))p=null;points.set(k,p);}
   if(!p||!step(cur.p,p)||!step(p,cur.p))continue;
   best.set(k,cost);
   queue.push({i,j,p,cost,score:cost+1.4*Math.hypot(east-witness.east,north-witness.north),parent:cur});
  }
 }
}
