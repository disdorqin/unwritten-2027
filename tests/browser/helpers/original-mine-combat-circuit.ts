
import {expect,type Page} from '@playwright/test';
import {snowSites} from '../../../src/shared/original-mine-encounter-pins';
import {offeredSnowSite} from '../../../src/client/engine/world/original-r30-snake';
import {approachOriginalMineSite,type MineRouteAtlas} from './original-mine-combat-atlas';
import {aimAtOriginalMineCreature} from './original-mine-snow-aim';
import {planOriginalPumpWalk} from './original-pump-walk';
type P={east:number;north:number;height:number};
type Actor={id:string;east:number;north:number;hits:number;phase:string};
type Frame={pose:P&{yaw:number;grounded:boolean};domain:string;ready:boolean;rev:number;snow?:number;locked?:boolean};
type Play={page:Page;atlas:MineRouteAtlas;members:string[];frame:()=>Promise<Frame>;
 walk:(p:P,tolerance?:number)=>Promise<void>;face:(yaw:number)=>Promise<void>;
 save:(step:unknown)=>Promise<void>};
const far=(a:Pick<P,'east'|'north'>,b:Pick<P,'east'|'north'>)=>Math.hypot(a.east-b.east,a.north-b.north);
const isSnow=(a:Actor)=>a.id.startsWith('mine1/90-A-');
/** Same player, real terrain, real ammo and server results for every attempted
 * encounter. Source waypoints are not grants and tests never set feet or aim. */
export async function continueOriginalMineCombat(o:Play,all:boolean){
 const {page}=o,button=page.locator('#scene-interact');
 const actors=()=>page.evaluate(()=>((window as any).__uw4Slice.presence.originalSnakeViews)
  .map((a:any)=>({id:String(a.id),east:Number(a.east),north:Number(a.north),hits:Number(a.hits),phase:String(a.phase)}))) as Promise<Actor[]>;
 const avail=()=>page.evaluate(()=>Array.from(((window as any).__uw4Slice.presence.originalSnow?.gatherSiteIds??[]) as Set<string>));
 const go=async(id:string)=>{
  const from=(await o.frame()).pose;
  if(/90-(D-01|D-03|C-02)/.test(id)&&from.east<7&&Math.abs(from.north-162.48)<12){
   // The generic nearest fork cuts across the waterline wall here. Reuse
   // the actual, separately walked southern bend before rejoining the atlas.
   const entry={east:4.27,north:162.48,height:-91},south={east:5.30,north:161.45,height:-91};
   const east={east:11.30,north:157.21,height:-91};
   if(!await near(entry,.16,68)||!await near(south,.14,26)||!await near(east,.19,39))
    throw Error('Original southern waterline passage could not be reached at '+JSON.stringify((await o.frame()).pose));
   await o.save({action:'waterline-south-branch',id,at:(await o.frame()).pose});
  }
  return approachOriginalMineSite(page,o.atlas,(await o.frame()).pose,id,o.walk);
 };
 const face=async(to:Pick<P,'east'|'north'>)=>{const p=(await o.frame()).pose;await o.face(Math.atan2(to.east-p.east,to.north-p.north));};
 const near=async(q:P,r=.2,extent=21)=>{
  const path=await planOriginalPumpWalk(page,q,r,.27,extent,6500,1.25);
  if(!path.length&&far((await o.frame()).pose,q)>r)return false;
  try{for(const p of path)await o.walk(p,.085);}
  catch(e){if(!String(e).includes('normal mine walk stopped at'))throw e;
   await o.save({action:'blocked-approach',goal:q,pose:(await o.frame()).pose,reason:String(e)});return false;}
  return true;
 };
 async function collect(){
  const start=(await o.frame()).snow??0;
  if(start>0)return;
  const seen=new Set<string>(),until=Date.now()+45000;
  while(Date.now()<until){
   const p=(await o.frame()).pose,options=(await avail()).filter(id=>!seen.has(id)&&Object.hasOwn(snowSites,id));
   const point=(id:string)=>{const [east,north,height]=snowSites[id as keyof typeof snowSites];return {east,north,height};};
   options.sort((a,b)=>far(p,point(a))-far(p,point(b)));
   const id=options[0];if(!id){await page.waitForTimeout(250);continue;}
   seen.add(id);const site=point(id);
   if(far(p,site)>2)await go(id);
   for(const dx of [0,.72,-.72]){
    if(!await near({...site,east:site.east+dx,north:site.north+.5,height:-91}))continue;
    await face(site);
    if(!(await button.textContent())?.includes('收集雪球'))continue;
    await page.waitForTimeout(190);await page.keyboard.press('e');
    const got=await expect.poll(async()=>(await o.frame()).snow,{timeout:2100}).toBeGreaterThan(start).then(()=>true,()=>false);
    await o.save({action:'gather',id,got,pose:(await o.frame()).pose});
    if(got){
     // Real players can stock a few rounds at one source. The authority's
     // own visible cooldown governs each press; never seed or advance time.
     if(all&&process.env.UW4_MINE_BATCHED_SNOW==='1'){
      for(let extra=0;extra<2;extra++){
       const ready=await expect.poll(async()=>{
        const f=await o.frame();
        return f.domain==='underground/mine'&&f.ready&&far(f.pose,site)<1.9&&(await avail()).includes(id);
       },{timeout:12500}).toBe(true).then(()=>true,()=>false);
       if(!ready)break;
       await face(site);
       if(!(await button.textContent())?.includes('收集雪球'))break;
       const ammo=(await o.frame()).snow??0;
       await page.keyboard.press('e');
       const stocked=await expect.poll(async()=>(await o.frame()).snow,{timeout:2200}).toBe(ammo+1).then(()=>true,()=>false);
       await o.save({action:'stock-visible-snow',id,stocked,ammo:(await o.frame()).snow});
       if(!stocked)break;
      }
     }
     return;
    }
   }
  }
  throw Error('No visible original snow source was accepted before the ordinary collection deadline');
 }
 // A short diagnostic may target C01 from the same unmodified admission
 // fixture. It can never satisfy the complete encounter or crystal gate.
 const focus=process.env.UW4_MINE_CIRCUIT_FOCUS;
 const probe=focus==='b03'?'mine1/90-B-03/1':focus==='c01'?'mine1/90-C-01/1':undefined;
 const selected=(a:Actor)=>probe?a.id===probe:all||a.id.startsWith('mine1/90-A-05/');
 const witness=await actors();expect(witness.map(a=>a.id).sort()).toEqual(o.members.slice().sort());
 for(;;){
  const p=(await o.frame()),view=await actors(),live=view.filter(a=>selected(a)&&a.hits>0);
  if(view.length!==witness.length){
   await o.save({action:'lost-authoritative-roster',frame:p,count:view.length,expected:witness.length});
   throw Error('The original mine roster disappeared; no closed encounter or crystal pass can be inferred');
  }
  if(!live.length)break;
  if(p.domain!=='underground/mine'||p.rev!==1||!p.ready)throw Error('The visitor left first-mine combat before the gate');
  live.sort((a,b)=>far(p.pose,a)-far(p.pose,b));const id=live[0]!.id,room=id.slice(0,id.lastIndexOf('/'));
  let progressed=false;
  for(let i=0;i<4&&!progressed;i++){
   const before=await actors(),a=before.find(a=>a.id===id)!;
   if(!a)throw Error('Original actor disappeared before an input: '+id);
   if(a.hits===0){progressed=true;break;}
   if(isSnow(a))await collect();
   if(far((await o.frame()).pose,a)>7)await go(id);
   const fresh=(await actors()).find(a=>a.id===id)!;
   const pose=(await o.frame()).pose,current=far(pose,fresh);
   // These actors charge during navigation. For the first encounter move
   // back into the already walked firing corridor, not toward a stale
   // snapshot on the far side of the pack. Rotate across real alternatives.
   const firstSnow=isSnow(a)&&room==='mine1/90-A-05';
   const pockets=[{east:-48.65,north:152.16},{east:-49.25,north:152.75},
    {east:-47.95,north:152.8},{east:-48.65,north:153.35}];
   if(firstSnow&&!await near({...pockets[i]!,height:pose.height},.18,24)){
    await o.save({action:'blocked-firing-pocket',id,attempt:i,p: (await o.frame()).pose});continue;
   }
   if(!firstSnow&&(i>0||current>(isSnow(a)?5:1.95)||current<(isSnow(a)?1.3:.6))){
    const heading=Math.atan2(pose.east-fresh.east,pose.north-fresh.north);
    let walked=false;
    // A missed offer is not improved by waiting at the same foot.
    const turns=i===0?[0,.65,-.65,1.2,-1.2]:i===1?[.95,1.42,0,-1.1]:i===2?[-1.05,-1.5,2.1]:[2,-2.2,3.1];
    for(const bend of turns){
     const range=isSnow(a)?(i>1?3.55:2.7):1.40,to={east:fresh.east+Math.sin(heading+bend)*range,north:fresh.north+Math.cos(heading+bend)*range,height:pose.height};
     if(await near(to,.18)){walked=true;break;}
    }
    if(!walked)continue;
   }
   if(isSnow(a))await aimAtOriginalMineCreature(page,id);else await face((await actors()).find(x=>x.id===id)!);
   const label=isSnow(a)?'投掷雪球':id.includes('/90-D-')?'挥镐击退岩蛇':id.includes('/90-B-')?'挥镐击退骷髅矿工':'挥镐击退僵尸矿工';
   const offered=await expect.poll(()=>button.textContent(),{timeout:650}).toContain(label).then(()=>true,()=>false);
   if(!offered){await o.save({action:'no-offer',id,attempt:i,label:await button.textContent(),
    frame:await o.frame(),actors:(await actors()).filter(x=>x.id.startsWith(room+'/')),
    support:await page.evaluate(id=>{
     const s=(window as any).__uw4Slice,domainId=s.presence.currentDomain,p=s.sim.pose;
     const actor=s.presence.originalSnakeViews.find((r:any)=>r.id===id);
     const root=s.host.app.root.findByTag('original-mine-creature:'+id)[0];
     const scope=s.loader.getSpatialScopeAt(domainId,p.east,p.north,p.height);
     const where={domainId,east:p.east,north:p.north,...(scope?.roomId?{roomId:scope.roomId}:{}),...(scope?.layerId?{layerId:scope.layerId}:{})};
     return {scope,player:s.support.query({...where,heightH:p.height+.12,maxDrop:.24})?.topH,
      playerBodyBlocked:s.support.bodyBlocked({...where,standH:p.height,supportHeight:p.height,radius:.27}),
      ready:s.worldGroundReady,mounted:s.loader.hasTraversableChunkAt(domainId,p.east,p.north,p.height+.12),
      escape:s.sim.needsEscape,transport:s.presence.legacyTransportLocked,
      actorFloor:actor&&s.support.query({domainId,east:actor.east,north:actor.north,heightH:-90.8,maxDrop:.5})?.topH,
      artHeight:root?.getPosition().y,artEnabled:!!root?.enabled};
    },id)});continue;}
   const inRoom=(list:Actor[])=>list.filter(x=>x.id.startsWith(room+'/')).reduce((n,x)=>n+x.hits,0);
   const overlappingSite=isSnow(a)?offeredSnowSite({ammo:(await o.frame()).snow??0,gatherSiteIds:new Set(await avail())},(await o.frame()).pose):undefined;
   const prev=inRoom(before);await page.keyboard.press('e');
   // A missing roster aimed at the winch is not damage. The exact actor
   // must remain in the accepted view when its hits are counted.
   const after=async()=>{
    const rows=await actors();return rows.length===witness.length&&rows.some(x=>x.id===id)?inRoom(rows):prev;
   };
   progressed=await expect.poll(after,{timeout:2150}).toBeLessThan(prev).then(()=>true,()=>false);
   const result=await o.frame();
   await o.save({action:'hit',id,progressed,overlappingSite,ammo:result.snow,remaining:await after()});
   if(result.locked){
    await o.save({action:'protected-motion-locked',id,at:result.pose});
    throw Error('Original mine player lost control during encounter '+id);
   }
  }
  if(!progressed)throw Error('Native combat did not clear the next real encounter '+id);
 }
 const clear=await actors();await o.save({action:'clear',defeated:clear.filter(x=>x.hits===0).map(x=>x.id)});
 if(probe){
  expect(clear.some(a=>a.id===probe&&a.hits===0&&a.phase==='defeated')).toBe(true);
  await o.save({action:'single-encounter-only',id:probe,frame:await o.frame()});
  return;
 }
 if(!all)return;
 expect(clear).toHaveLength(28);expect(clear.every(x=>x.phase==='defeated')).toBe(true);
 await go('crystalWinch');await face({east:13.66196798073382,north:158.88792515486927});
 await expect(button).toContainText('转动晶门绞盘',{timeout:8000});await page.keyboard.press('e');
 await expect.poll(()=>page.evaluate(()=>((window as any).__uw4Slice.presence.originalCrystalGate)),{timeout:9500}).toBe('open');
 await o.save({action:'winch',gate:'open',pose:(await o.frame()).pose});
}
