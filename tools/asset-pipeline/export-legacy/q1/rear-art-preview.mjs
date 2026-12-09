import { build } from 'esbuild';
import { chromium } from 'playwright';
import { readFileSync,mkdirSync,writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
const root=new URL('../../../../',import.meta.url),out=new URL('assets-source/world-v4/legacy/q1/rear-art/views/',root);
mkdirSync(out,{recursive:true});
const placementBytes=readFileSync(new URL('assets-source/world-v4/legacy/q1/rear-art/placements.json',root));
const data=JSON.parse(placementBytes);
const bundle=await build({entryPoints:[fileURLToPath(new URL('rear-art-preview.ts',import.meta.url))],bundle:true,write:false,format:'esm',platform:'browser',target:'chrome120',logLevel:'silent'});
const browser=await chromium.launch({channel:'chrome',headless:true});
try{
 const page=await browser.newPage({viewport:{width:1280,height:720}}),errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.request().url().endsWith('/host.js')?route.fulfill({contentType:'text/javascript',body:Buffer.from(bundle.outputFiles[0].contents)}):route.request().url()==='http://q1.invalid/'?route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8">'}):route.abort());
 await page.goto('http://q1.invalid/');
 await page.evaluate(async data=>{window.q1Review=await(await import('/host.js')).prepareRearArtPreview(data);},data);
 const views=[['south',[0,1100,-1800],[0,380,750]],['north',[0,1250,3000],[0,400,850]],['west',[-2300,1100,850],[0,400,850]],['east',[2300,1100,850],[0,400,850]],['front-look',[0,470,-350],[0,600,850]],['summit',[200,900,1180],[62.5,790,975]],['west-peak',[-740,660,740],[-550,540,900]],['east-peak',[790,740,940],[590,590,1080]],['valley',[-600,450,250],[-300,420,620]],
   ['foot-south',[-260,210,-190],[-180,230,180]],['scarp-west',[-900,420,420],[-620,380,640]],['ridge-east',[980,560,620],[600,470,900]],['icefall',[420,760,1030],[180,700,1180]]];
 const close=data.placements.find(p=>p.kind==='pine'&&Math.abs(p.east)<800&&p.north>150&&p.north<450)??data.placements[0];
 if(close)views.push(['forest',[close.east+25,close.height+15,close.north-30],[close.east,close.height+4,close.north]]);
 const records=[];
 for(const [name,position,target] of views){
  for(const night of name==='forest'||name==='summit'?[false,true]:[false]){
   const baseline=await page.evaluate(({position,target,night})=>window.q1Review.render(position,target,night,false),{position,target,night});
   const metrics=await page.evaluate(({position,target,night})=>window.q1Review.render(position,target,night),{position,target,night});
   const file=name+(night?'-night':'-day')+'.png',bytes=await page.screenshot({path:fileURLToPath(new URL(file,out))});
   records.push({file,...metrics,baselineWithoutArt:{calls:baseline.calls,triangles:baseline.triangles},position,target,sha256:createHash('sha256').update(bytes).digest('hex')});
  }
 }
 if(errors.length)throw Error(errors.join('\n'));
 const renderer=await page.evaluate(()=>{const gl=document.querySelector('canvas').getContext('webgl2');const ext=gl.getExtension('WEBGL_debug_renderer_info');return ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER);});
 writeFileSync(new URL('index.json',out),JSON.stringify({scope:'Detached actual four-sector Three source plus Q1 decorative placements. Visual review only, not D Host acceptance or performance certification.',placementSha256:createHash('sha256').update(placementBytes).digest('hex'),renderer,views:records},null,2)+'\n');
 console.log(JSON.stringify({renderer,views:records.length,maxDraws:Math.max(...records.map(r=>r.calls))}));
 await page.evaluate(()=>window.q1Review.dispose());
}finally{await browser.close();}
