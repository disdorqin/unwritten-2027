import {expect,test} from '@playwright/test';
import {publicFireworksStand as stand} from '../../src/presence/firework-sites';

/** Fresh guest, normal keyboard controls and a server relay; no checkpoints or injected inputs. */
test('ordinary visitor walks to the original plaza fireworks stand, presses E and receives the show',async({page})=>{
 test.setTimeout(150_000);
 const shows:Record<string,unknown>[]=[];
 const relay=(raw:string)=>{try{const m=JSON.parse(raw);if(m.type==='event'&&m.kind==='fireworks')shows.push(m)}catch{}};
 page.on('websocket',ws=>ws.on('framereceived',f=>{if(typeof f.payload==='string')relay(f.payload)}));
 page.on('response',async r=>{if(r.ok()&&new URL(r.url()).pathname.startsWith('/presence/poll'))try{
  for(const m of (await r.json()).messages??[])if(m.t==='text')relay(m.d);
 }catch{}});
 await page.setViewportSize({width:360,height:240});
 await page.goto('/?name=PlazaF2&backend=webgl2');
 const read=()=>page.evaluate(()=>{
  const s=(window as any).__uw4Slice;if(!s)return null;
  const p=s.sim.pose,button=document.getElementById('scene-interact')!;
  return {p,id:s.presence.id,domain:s.presence.currentDomain,status:s.presence.currentStatus,
   covered:!document.getElementById('loading-cover')!.hidden,offer:!button.hidden&&button.textContent?.includes('点放广场烟花')};
 });
 await expect.poll(async()=>{const q=await read();return q?.p.grounded&&!q.covered&&['connected','polling'].includes(q.status)},{timeout:60_000}).toBe(true);
 await page.locator('#app-canvas').click({position:{x:180,y:120}});
 let held:string[]=[];
 try{
  for(let i=0;i<210;i++){
   const q=await read();if(!q)throw Error('lost ordinary session');if(q.offer)break;
   const de=stand.east-q.p.east,dn=stand.north-q.p.north,angle=Math.atan2(de,dn)-q.p.yaw;
   const keys=[['w'],['w','d'],['d'],['s','d'],['s'],['s','a'],['a'],['w','a']][(Math.round(angle/(Math.PI/4))%8+8)%8]!;
   for(const k of held)if(!keys.includes(k))await page.keyboard.up(k);
   for(const k of keys)if(!held.includes(k))await page.keyboard.down(k);
   held=keys;await page.waitForTimeout(Math.max(130,Math.min(700,Math.hypot(de,dn)*90)));
  }
 }finally{for(const k of held)await page.keyboard.up(k)}
 const at=await read();expect(at?.domain).toBe('town');expect(at?.offer).toBe(true);
 expect(Math.hypot(stand.east-at!.p.east,stand.north-at!.p.north)).toBeLessThanOrEqual(2);
 await page.keyboard.press('e');
 await expect.poll(()=>shows.some(e=>e.from===at!.id&&e.theme==='ice-blue'&&Number.isInteger(e.startAt)),{timeout:8000}).toBe(true);
});
