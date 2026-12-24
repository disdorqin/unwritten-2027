/** Ordinary-input QA continuation, never a gameplay or inventory authority. */
import type {Page} from '@playwright/test';
import {expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {planOriginalPumpWalk} from './original-pump-walk';
type P={east:number;north:number;height:number};
type Actor=P&{id:string;hits:number;phase:string};
type Group={id:string;closest:P;actorIds:string[]};
export type OriginalMineCombatPlan={scope:string;groups:Group[];order:string[];actors:{id:string;species:string}[];routes:Record<string,{chain:P[];metres:number}>};
type Options={page:Page;plan?:OriginalMineCombatPlan;walk:(p:P,tolerance:number)=>Promise<unknown>;start:'secondShaft'|'camp';mark?:(kind:string,data:unknown)=>Promise<unknown>|unknown;health?:()=>number|undefined;faceInput?:(yaw:number,pitch:number)=>Promise<void>};
const dist=(a:P,b:P)=>Math.hypot(a.east-b.east,a.north-b.north);
const buttonId='#scene-interact';
/** CPU-only original closed-gate S survey. Frozen bytes (no guest state):
 * source a72e006fe008741a1a6da9beba3e84036234e7c8; surveyOriginalMineRoutes
 * + compactSurveyChain, then exact shortest 16-group tour on its BFS tree.
 * It is not a gameplay proof or a globally shortest physical route. */
export const originalMineCombatPlanPin=Object.freeze({
 sourceSha:'a72e006fe008741a1a6da9beba3e84036234e7c8',
 sha256:'7dcb7de6d4ad9eccec9e93418a0d133708ba5c0e73acf4dc537065b2427493f6',
 bytes:1662631,actors:28,groups:16,routes:342,reachable:117773
});
const sha=(data:Buffer|string)=>createHash('sha256').update(data).digest('hex');
function validatePlan(plan:OriginalMineCombatPlan){
 if(sha(JSON.stringify(plan))!==originalMineCombatPlanPin.sha256||
    plan.scope!=='original native closed-gate S only; never gameplay or grants'||
    plan.actors.length!==originalMineCombatPlanPin.actors||plan.groups.length!==originalMineCombatPlanPin.groups||
    Object.keys(plan.routes).length!==originalMineCombatPlanPin.routes||
    new Set(plan.actors.map(a=>a.id)).size!==28||new Set(plan.groups.map(g=>g.id)).size!==16||
    plan.order.length!==18||plan.order[0]!=='secondShaft'||plan.order.at(-1)!=='crystalWinch')
  throw Error('original closed-gate mine QA source plan pin mismatch');
 return plan;
}
/** Repository pin is the default. An explicit old isolated TEMP path is
 * compatible only if its exact bytes match; no new routes are calculated. */
export function readOriginalMineCombatPlan(path?:string):OriginalMineCombatPlan{
 const bytes=readFileSync(path??new URL('./original-mine-combat-plan.json',import.meta.url));
 if(bytes.byteLength!==originalMineCombatPlanPin.bytes||sha(bytes)!==originalMineCombatPlanPin.sha256)throw Error('original mine plan byte pin mismatch');
 return validatePlan(JSON.parse(bytes.toString('utf8')));
}
export async function clearOriginalMineForWinch(o:Options){
 const {page,walk}=o,plan=o.plan?validatePlan(o.plan):readOriginalMineCombatPlan(),button=page.locator(buttonId);
 if(plan.scope!=='original native closed-gate S only; never gameplay or grants'||plan.actors.length!==28||plan.groups.length!==16)throw Error('exact source survey required');
 const mark=(kind:string,data:unknown)=>o.mark?.(kind,data);
 const read=()=>page.evaluate(()=>{const s=(window as any).__uw4Slice,p=s.presence;
  return {domain:p.currentDomain,rev:p.domainRevisionValue,pose:{...s.sim.pose},active:s.input.state.active,arrival:p.protectedArrival?.receipt?.kind,
    snow:p.originalSnow?.ammo,actors:p.originalSnakeViews.map((a:any)=>({id:a.id,east:a.east,north:a.north,height:-91,hits:a.hits,phase:a.phase})),label:document.getElementById('scene-interact')?.textContent,winch:p.originalCrystalGate};
 });
 let hp:number|undefined,version=-1,rev=-1;
 const packet=(raw:unknown)=>{try{const m=typeof raw==='string'?JSON.parse(raw):raw as any,s=m?.kind==='underground-runtime'?m.state:null;
  if(s?.domainId!=='underground/mine'||!Number.isFinite(s.survival?.health)||!Number.isSafeInteger(s.domainRevision)||!Number.isSafeInteger(s.version))return;
  if(s.domainRevision>rev||s.domainRevision===rev&&s.version>version){rev=s.domainRevision;version=s.version;hp=s.survival.health;}
 }catch{}};
 page.on('websocket',w=>w.on('framereceived',f=>packet(f.payload)));
 page.on('response',async r=>{if(new URL(r.url()).pathname!=='/presence/poll')return;try{for(const f of (await r.json()).messages??[])if(f.t==='text')packet(f.d);}catch{}});
 const health=()=>o.health?.()??hp;
 const active=async()=>{if(!(await read()).active){await page.locator('#app-canvas').click({position:{x:640,y:400}});await expect.poll(async()=>(await read()).active,{timeout:8000}).toBe(true);}};
 async function face(target:P,pitch?:number){
  if(o.faceInput){const p=(await read()).pose;await o.faceInput(Math.atan2(target.east-p.east,target.north-p.north),pitch??Math.atan2(target.height-p.height-1.65,dist(p,target)));return;}
  await active();for(let i=0;i<12;i++){
   const p=(await read()).pose,yaw=Math.atan2(target.east-p.east,target.north-p.north),dyaw=Math.atan2(Math.sin(yaw-p.yaw),Math.cos(yaw-p.yaw)),dp=(pitch??Math.atan2(target.height-p.height-1.65,dist(p,target)))-p.pitch;
   if(Math.abs(dyaw)<.025&&Math.abs(dp)<.025)return;
   await page.mouse.move(640,400);await page.mouse.down();await page.mouse.move(640+Math.max(-350,Math.min(350,Math.round(-dyaw/.002))),400+Math.max(-220,Math.min(220,Math.round(dp/.002))),{steps:4});await page.mouse.up();
  }
  throw Error('native look did not settle');
 }
 const near=async(goal:P,tol=.1)=>{const p=(await read()).pose;if(dist(p,goal)<tol)return true;
  const route=await planOriginalPumpWalk(page,goal,tol,.30,86,22000,1.1);if(!route.length)return false;
  for(const q of route)await walk(q,.085);return true;
 };
 let anchor:string=o.start;
 const routeTo=async(to:string)=>{
  if(anchor===to)return;
  const chain=plan.routes[anchor+'|'+to]?.chain;if(!chain?.length)throw Error('missing exact closed gate S route '+anchor+'|'+to);
  if(!await near(chain[0]!, .16))throw Error('live capsule cannot rejoin source route '+anchor);
  for(let i=1;i<chain.length;i++){const q=chain[i]!,a=chain[i-1],b=chain[i+1],bend=a&&b&&Math.abs(Math.atan2(q.east-a.east,q.north-a.north)-Math.atan2(b.east-q.east,b.north-q.north))>.4;
   const narrow=q.east>=4.2&&q.east<=7.5&&q.north>=162.4&&q.north<=163.5;await walk(q,narrow?.045:bend?.075:.14);
  }
  anchor=to;
 };
 const actorCenter=async(id:string)=>page.evaluate(id=>{
  const s=(window as any).__uw4Slice,a=s.presence.originalCreature(id),e=s.host.app.root.findByTag('original-mine-creature:'+id)[0];
  if(!a||!e?.enabled)return null;
  const m=e.findComponents('render').filter((r:any)=>r.enabled&&r.entity.enabled).flatMap((r:any)=>r.meshInstances??[])
   .filter((m:any)=>m.visible&&Math.hypot(m.aabb.center.x-a.east,-m.aabb.center.z-a.north)<1.2&&Math.abs(m.aabb.center.y-s.sim.pose.height)<2)
   .sort((a:any,b:any)=>b.aabb.halfExtents.lengthSq()-a.aabb.halfExtents.lengthSq())[0];
  return m?{east:m.aabb.center.x,north:-m.aabb.center.z,height:m.aabb.center.y}:null;
 },id);
 const species=(id:string)=>plan.actors.find(a=>a.id===id)?.species;
 const meleeLabel=(s:string)=>s==='skeleton-miner'?'挥镐击退骷髅矿工':s==='zombie-miner'?'挥镐击退僵尸矿工':'挥镐击退岩蛇';
 const groupById=new Map(plan.groups.map(g=>[g.id,g]));
 async function heal(group:string){
  const h=health();if(h===undefined||h>=55)return;
  // Live authenticated recovery route; do not disconnect or reset encounters.
  await routeTo('camp');await expect.poll(()=>health(),{timeout:35000}).toBeGreaterThanOrEqual(93);
  await mark('mine-real-heal',{health:health()});await routeTo(group);
 }
 async function attack(id:string,group:string){
  const s=species(id);if(!s)throw Error('unknown original actor '+id);
  const snow=s==='snow-clump';
  for(let attempt=0;attempt<18;attempt++){
   const q=await read();if(q.domain!=='underground/mine'||q.arrival||health()===0)throw Error('actual protected/down state; do not fake recovery');
   const a=q.actors.find((x:Actor)=>x.id===id);if(!a)throw Error('missing original actor '+id);if(a.hits===0)return;
   await heal(group);
   const state=await read(),now=state.actors.find((x:Actor)=>x.id===id)!;if(!now.hits)return;
   const p=state.pose,d=dist(p,now);
   if(snow&&(state.snow??0)<1)throw Error('real ammunition exhausted');
   // Approach a real supported near-side point, not an actor overlap.
   // Snow uses a distance of 3.5-5m when available; melee 1.35m.
   if(d>(snow?8.4:1.78)||snow&&d<2.5||attempt>0&&attempt%3===0){
    const base=Math.atan2(p.east-now.east,p.north-now.north),radius=snow?4:1.35;
    let found=false;
    const turns=[0,.70,-.70,1.4,-1.4,Math.PI];const shift=attempt?1+(attempt-1)%5:0;
    for(const turn of [...turns.slice(shift),...turns.slice(0,shift)]){
     const angle=base+turn,target={east:now.east+radius*Math.sin(angle),north:now.north+radius*Math.cos(angle),height:p.height};
     if(await near(target,.18)){found=true;break;}
    }
    if(!found){await page.waitForTimeout(250);continue;}
   }
   const before=await read(),target=before.actors.find((x:Actor)=>x.id===id)!;
   if(!target.hits)return;
   const aim=snow?await actorCenter(id):target;if(!aim){await page.waitForTimeout(150);continue;}
   await face(aim,snow?undefined:0);
   const label=snow?'投掷雪球':meleeLabel(s);
   if(!((await button.textContent())??'').includes(label)){await page.waitForTimeout(200);continue;}
   const beforeHits=before.actors.reduce((n:number,x:Actor)=>n+x.hits,0);
   await page.keyboard.press('e');
   // The original host has 650ms attack cooldown. Read actual accepted
   // snapshots, including a different same-room actor if native E chose it.
   await page.waitForTimeout(760);
   const after=await read(),afterHits=after.actors.reduce((n:number,x:Actor)=>n+x.hits,0);
   if(afterHits<beforeHits)await mark('mine-original-hit',{id,targetHits:after.actors.find((x:Actor)=>x.id===id)?.hits,totalHits:afterHits,snow:after.snow,health:health()});
  }
  throw Error('targeted original combat did not complete '+id+'; preserve real receipt, do not blind click');
 }
 const first=await read();if(first.domain!=='underground/mine'||first.arrival)throw Error('same ordinary authenticated mine guest required');
 if(first.winch==='open'){const result={actors:first.actors.length,defeated:first.actors.filter((a:Actor)=>a.hits===0).length,gate:'open',alreadyOpen:true};await mark('original-crystal-winch-already-open',result);return result;}
 if(first.actors.length!==28)throw Error('all 28 original actor views required');
 await expect.poll(()=>health(),{timeout:15000,message:'real private health must be observed on this live guest before clearing'}).toBeGreaterThan(0);
 const initialSnow=first.actors.filter((a:Actor)=>a.hits>0&&species(a.id)==='snow-clump').length;
 if((first.snow??0)<initialSnow)throw Error('not enough genuine snowballs for remaining original snow clumps');
 for(const id of plan.order.filter(id=>groupById.has(id))){
  const g=groupById.get(id)!,current=await read();if(g.actorIds.every(id=>current.actors.find((a:Actor)=>a.id===id)?.hits===0))continue;
  await routeTo(id);
  for(const actor of g.actorIds)await attack(actor,id);
  const after=await read();if(!g.actorIds.every(id=>after.actors.find((a:Actor)=>a.id===id)?.hits===0))throw Error('original group did not all defeat');
  await mark('mine-group-cleared',{group:id,remaining:after.actors.filter((a:Actor)=>a.hits>0).length,snow:after.snow,health:health()});
 }
 const complete=await read();if(complete.actors.length!==28||complete.actors.some((a:Actor)=>a.hits!==0))throw Error('all 28 original actors must be defeated on this live connection');
 await routeTo('crystalWinch');await face({east:13.66196798073382,north:158.88792515486927,height:-91},0);
 if((await read()).winch!=='open'){await expect(button).toContainText('转动晶门绞盘',{timeout:10000});await page.keyboard.press('e');await expect.poll(async()=>(await read()).winch,{timeout:18000}).toBe('open');}
 await mark('original-mine-crystal-winch-open',{actors:28,defeated:28,snow:(await read()).snow,health:health()});
 return {actors:28,defeated:28,gate:'open'};
}
