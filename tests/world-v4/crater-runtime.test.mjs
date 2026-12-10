import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain.ts';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road.ts';
import {rimPublicAccessFootway} from '../../tools/voxel-tavern/town-blockout/town-a-r30-west-landscape.ts';
import {buildBR30NativeRoute} from '../../tools/verify-b-r30-native-route.ts';
test('actual RTX crater V/S decode, first-piece road walk and whole region render',{timeout:180000},async()=>{
 const code=(await build({entryPoints:['tests/world-v4/crater-runtime.browser.ts'],bundle:true,write:false,platform:'browser',format:'iife'})).outputFiles[0].text;
 const root=path.resolve('public'),missing=[],resources=new Set();
 const server=createServer(async(req,res)=>{try{
  const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body style="margin:0"><script src="/runtime.js"></script></body></html>');return;}
  if(u.pathname==='/runtime.js'){res.setHeader('Content-Type','text/javascript');res.end(code);return;}
  if(u.pathname==='/favicon.ico'){res.statusCode=204;res.end();return;}
  const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(root+path.sep)||!(await stat(file)).isFile())throw Error('not file');
  res.setHeader('Content-Type',({'.json':'application/json','.glb':'model/gltf-binary'})[path.extname(file)]??'application/octet-stream');resources.add(u.pathname);res.end(await readFile(file));
 }catch{missing.push(req.url);res.statusCode=404;res.end('not found');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  const grid=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
  // Original west approach from its own E0 seam, not a spawned pit-floor avatar.
  const spiral=process.env.UW_CRATER_SPIRAL==='1';
  const native=spiral?buildBR30NativeRoute():undefined;
  const points=native?[...native.points,native.floor]:[[-.5,159],...rimPublicAccessFootway,[-71.53,159]].map(([east,north])=>({east,north,height:road.heightAt(east,north)}));
  const route=[...points,...points.slice(0,-1).reverse()];
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),headless:true,args:['--enable-gpu',...(process.platform==='win32'?['--use-angle=d3d11']:[]),'--force_high_performance_gpu']});
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
  page.on('pageerror',e=>console.error('pageerror',String(e)));
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const result=await page.evaluate(({route,ms})=>window.runCrater(route,ms),{route,ms:Number(process.env.UW_CRATER_SOAK_MS??15000)});
  console.log('C_CRATER_RTX '+JSON.stringify({...result,httpResources:resources.size,missing}));
  assert.deepEqual(missing,[]);assert.equal(result.chunks,50);assert.equal(result.after,0);assert.match(result.renderer,/NVIDIA.*RTX 4060/i);assert.equal(result.blocked,null);assert.ok(result.walked>20);assert.ok(result.frames>60);if(spiral){assert.ok(result.furthestIndex>=points.length-1);assert.ok(result.minHeight<=native.floor.height+.05);}else if(Number(process.env.UW_CRATER_SOAK_MS??15000)>=60000)assert.ok(result.roundTrips>=1);
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
