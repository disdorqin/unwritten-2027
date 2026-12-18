import {readFile} from 'node:fs/promises';
import {SupportIndex} from '../../src/client/engine/physics/support';
import {loadOriginalSecondShaft,secondShaftChunk,secondShaftDomain} from '../../src/client/engine/world/original-second-shaft';
import {loadOriginalSecondMineGallery,secondMineGalleryChunk} from '../../src/client/engine/world/original-second-mine-gallery';
import {loadOriginalRiverBanks,originalRiverNearChunk} from '../../src/client/engine/world/original-river-banks';
import {originalPumpSockets} from '../../src/client/engine/world/original-pump-interaction';
import {secondMineToLocal,secondMineToWorld} from '../../src/shared/underground-second-mine-presence-domain';

type P={east:number;north:number;height:number};
const distance=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north);

/** Read only the exact shipped geometry. A browser consumes these aims
 * as keyboard targets, not as foot overrides or action authorization. */
export async function surveyOriginalPumpApproach(){
 const signal=new AbortController().signal,read=async(uri:string)=>Uint8Array.from(await readFile('public'+uri.split('?')[0])).buffer;
 const shaft=await loadOriginalSecondShaft(signal,read),gallery=await loadOriginalSecondMineGallery(signal,shaft.sourceGridSurfaces.get(secondShaftChunk)!,read);
 const banks=await loadOriginalRiverBanks(signal,gallery.sourceGridSurfaces.get(secondMineGalleryChunk)!,read);
 const support=new SupportIndex(),bank=banks.sourceGridSurfaces.get(originalRiverNearChunk)!;
 const release=support.registerSurface(bank);
 const from={east:0,north:112.8,height:0},goal=secondMineToLocal(originalPumpSockets.pump.foot);
 try{
  const hits=new Map<string,P|null>();let checks=0;
  function pos(east:number,north:number):P|null{
   const key=east+':'+north;if(hits.has(key))return hits.get(key)!;
   const query=secondMineToWorld({east,north,height:0});
   const h=support.query({domainId:secondShaftDomain,...query,heightH:query.height+.12,maxDrop:.24});
   const result=h&&!support.bodyBlocked({domainId:secondShaftDomain,...query,standH:h.topH,supportHeight:h.topH,radius:.27})
    ?{east,north,height:secondMineToLocal({...query,height:h.topH}).height}:null;
   hits.set(key,result);return result;
  }
  function edge(a:P,b:P){
   const n=Math.ceil(distance(a,b)/.12);let prev=secondMineToWorld(a);
   for(let i=1;i<=n;i++){
    const next=pos(a.east+(b.east-a.east)*i/n,a.north+(b.north-a.north)*i/n);checks++;
    if(!next)return false;
    const q=secondMineToWorld(next);
    if(!support.allowsGroundStep(secondShaftDomain,prev,q)||!support.allowsGroundStep(secondShaftDomain,q,prev))return false;
    prev=q;
   }
   return true;
  }
  const step=.35,key=(a:number,b:number)=>a+':'+b;
  if(!pos(from.east,from.north)||!pos(goal.east,goal.north))throw Error('Original crank guide lacks real bank support: '+JSON.stringify({from,goal,first:pos(from.east,from.north),last:pos(goal.east,goal.north)}));
  const nodes=[{a:0,b:0,p:from,prev:-1}],seen=new Set([key(0,0)]);let end=-1;
  for(let i=0;i<nodes.length;i++){
   const row=nodes[i]!;
   if(distance(row.p,goal)<1.8&&edge(row.p,goal)){end=i;break;}
   for(const [da,db] of [[-1,0],[1,0],[0,-1],[0,1],[-1,-1],[-1,1],[1,-1],[1,1]] as const){
    const a=row.a+da,b=row.b+db,east=from.east+a*step,north=from.north+b*step,k=key(a,b);
    if(seen.has(k)||east< -40||east>4||north<106||north>126)continue;
    const next=pos(east,north);
    if(!next||!edge(row.p,next))continue;
    seen.add(k);nodes.push({a,b,p:next,prev:i});
   }
  }
  if(end<0)throw Error('Original crank approach has no legal ordinary bank path: '+JSON.stringify({nodes:nodes.length,checks}));
  const rev=[goal];
  for(let i=end;i>=0;i=nodes[i]!.prev)rev.push(nodes[i]!.p);
  const full=rev.reverse(),cut=[full[0]!];
  for(let i=0;i<full.length-1;){let j=full.length-1;while(j>i+1&&!edge(full[i]!,full[j]!))j--;cut.push(full[j]!);i=j;}
  if(!cut.slice(1).every((v,i)=>edge(cut[i]!,v)&&edge(v,cut[i]!)))throw Error('unproved pump bank segment');
  return {checks,visited:nodes.length,waypoints:cut.map(secondMineToWorld)};
 }finally{release();}
}
