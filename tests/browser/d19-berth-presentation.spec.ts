import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
/** Run on a dedicated Vite fixture host only. Routes serve unchanged pinned
 * real local files; there is no fabricated inventory, Presence or telemetry. */
test('D19 actual selected native 25-root scene moves vessel, preserves dock on D22 handoff',async({page})=>{
 test.setTimeout(180000);
 const errors:string[]=[],bad:string[]=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('response',r=>{if(r.status()>=400&&!r.url().endsWith('/favicon.ico'))bad.push(r.status()+' '+r.url());});
 await page.route('**/__d19fixture/**',async route=>{
  const p=new URL(route.request().url()).pathname.slice('/__d19fixture/'.length);
  if(!p.startsWith('assets-source/world-v4/')||p.includes('..'))return route.abort();
  await route.fulfill({body:await readFile(p),contentType:'application/json'});
 });
 await page.route('**/__uw4/native-d07-source/**',async route=>{
  const p=new URL(route.request().url()).pathname.slice('/__uw4/native-d07-source/'.length);
  if(!p.startsWith('assets-source/world-v4/')||p.includes('..'))return route.abort();
  await route.fulfill({body:await readFile(p),contentType:'application/json'});
 });
 await page.goto('/tests/browser/d19-berth-presentation-harness.html');
 await expect.poll(()=>page.evaluate(()=>typeof (window as any).runD19BerthPresentation)).toBe('function');
 const r=await page.evaluate(()=> (window as any).runD19BerthPresentation());
 expect(r.initial.roots).toBe(25);expect(r.initial.ready.mountedGeneration).toBeGreaterThan(0);
 for(const p of r.poses){expect(p.roots).toBe(25);expect(p.deckY).toBe(r.initial.deckY);expect(p.surfaces).toBeGreaterThan(5);}
 expect(r.poses[2].gearY-r.initial.gearY).toBe(434);expect(r.poses[3].leafY-r.initial.leafY).toBe(434);
 expect(r.terminal).toEqual({roots:1,deckRetained:true,deckY:r.initial.deckY,surfaces:2});expect(r.released).toBe(0);
 expect(errors).toEqual([]);expect(bad).toEqual([]);
});
