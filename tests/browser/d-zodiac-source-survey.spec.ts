/** Actual candidate V/S readback against original mounted Node activity coordinates.
 * No teleport, seeded progress, fabricated source, or authority grant. */
import {test,expect} from '@playwright/test';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
test('survey original zodiac sites in the real PlayCanvas host',async({page})=>{
 test.setTimeout(90000);
 await page.goto('/?name=D原星石源核查',{waitUntil:'domcontentloaded'});
 await expect.poll(()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;
  return !!(s?.presence.zodiacActivity&&s.sim.pose.grounded&&s.loader.hasTraversableChunkAt('town',s.sim.pose.east,s.sim.pose.north,s.sim.pose.height+.12));
 }),{timeout:50000}).toBe(true);
 const result=await page.evaluate(()=>{
  const s=(window as any).__uw4Slice,v=s.presence.zodiacActivity;
  const probe=(p:any)=>{
   const scope=s.loader.getSpatialScopeAt(p.layer,p.east,p.north,p.height),query={east:p.east,north:p.north,domainId:p.layer,...(scope??{})};
   const hit=s.support.query({...query,heightH:p.height+.12,maxDrop:.24});
   const nearest=s.support.query({...query,heightH:p.height+100,maxDrop:200});
   const blocked=s.support.bodyBlocked({...query,standH:p.height,supportHeight:hit?.topH,radius:.27});
   return {point:p,scope,hit:hit?{topH:hit.topH,canonicalId:hit.canonicalId,chunkId:hit.chunkId}:null,nearest:nearest?{topH:nearest.topH,canonicalId:nearest.canonicalId}:null,blocked,
    mounted:s.loader.getChunkStatesAt(p.layer,p.east,p.north,p.height).map((c:any)=>({chunkId:c.chunkId,state:c.state})),
    exact:!!hit&&Math.abs(hit.topH-p.height)<=.025&&!blocked&&s.loader.hasTraversableChunkAt(p.layer,p.east,p.north,p.height+.12)};
  };
  const sites=v.sites.map((site:any)=>({id:site.id,stand:probe(site.stand),origin:probe(site.origin),prepareStand:site.prepareStand?probe(site.prepareStand):null}));
  const nodes:string[]=[];const visit=(e:any)=>{if(/town.office|star.ring|cellar|chop|pine.camp|tiger|sculpture.island/i.test(e.name))nodes.push(e.name);for(const c of e.children)visit(c)};visit(s.host.app.root);
  const ring=probe(v.ring);
  return {domain:s.presence.currentDomain,revision:s.presence.domainRevisionValue,ring,sites,nodes: nodes.slice(0,100),authority:'original-mounted',playerPose:s.sim.pose,visibility:document.visibilityState,oxStatus:s.zodiacOxStatus,oxRoot:!!s.host.app.root.findByName('zodiac:original-ox:pine-chop'),device:s.deviceRecovery,log:s.log};
 });
 const dir=resolve(process.env.JA02_EVIDENCE_DIR!);await mkdir(dir,{recursive:true});await writeFile(resolve(dir,'d-zodiac-source-survey.json'),JSON.stringify(result,null,2));console.log('D_ZODIAC_SOURCE_SURVEY '+JSON.stringify(result));
 expect(result.domain).toBe('town');expect(result.sites.length).toBeGreaterThan(0);
});
