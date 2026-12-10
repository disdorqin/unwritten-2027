import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {createCP01PinnedJson,createCFullPinnedJson} from '../../../src/server/c-p01-pinned-json.mjs';
const root=path.resolve('public');
const read=async p=>JSON.parse(await readFile(p,'utf8'));
test('C-P01 actual browser PlayCanvas asset decode, DomainLoader V/S, walk, caps, exit',{timeout:220000},async()=>{
 const code=(await build({entryPoints:['tests/world-v4/underground/c-p01-runtime.browser.ts'],bundle:true,write:false,platform:'browser',format:'iife',logLevel:'warning'})).outputFiles[0].text;
 const audit=await read('assets-source/world-v4/underground/c6-pre/first-item-mine-camp.json');
 const envelope=await read('public/models/world-v4/underground/runtime/c-p01-closed.envelope.json');
 const canonical=createCFullPinnedJson(path.join(root,'models'));
 for(const [uri,bytes] of createCP01PinnedJson(path.join(root,'models'))){
  if(canonical.has(uri))assert.deepEqual(canonical.get(uri),bytes,uri);
  canonical.set(uri,bytes);
 }
 const fetched=new Set(), missing=[];
 const server=createServer(async(req,res)=>{
  try{
   const url=new URL(req.url,'http://127.0.0.1');
   if(url.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body><script src="/runtime.js"></script></body></html>');return}
   if(url.pathname==='/favicon.ico'){res.statusCode=204;res.end();return}
   if(url.pathname==='/runtime.js'){res.setHeader('Content-Type','text/javascript');res.end(code);return}
   const file=path.resolve(root,'.'+decodeURIComponent(url.pathname));
   if(!file.startsWith(root+path.sep)||!(await stat(file)).isFile())throw Error('no file');
   res.setHeader('Content-Type',({'.png':'image/png','.jpg':'image/jpeg','.json':'application/json','.glb':'model/gltf-binary'})[path.extname(file)]??'application/octet-stream');
   fetched.add(url.pathname);res.end(canonical.get(url.pathname)??await readFile(file));
  }catch{missing.push(req.url);res.statusCode=404;res.end('not found')}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),headless:true,args:['--disable-gpu','--disable-dev-shm-usage']});
  const page=await browser.newPage();page.on('pageerror',e=>console.error('browser page error',e));page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const result=await page.evaluate(({routes,caps})=>window.runCP01(routes,caps),{routes:audit.offline.routes,caps:envelope.closedFrontiers});
  console.log('C_P01_BROWSER '+JSON.stringify({...result,actualHttpResources:fetched.size}));
  assert.deepEqual(missing,[],'actual V/S dependencies must resolve');assert.equal(result.report.chunks,9);assert.equal(result.supportAfter,0);assert.equal(result.results.length,2);assert(fetched.size>80);
  {
   const full=await page.evaluate(()=>window.runCFull());
   console.log('C_FULL_BROWSER '+JSON.stringify({...full,actualHttpResources:fetched.size}));
   assert.deepEqual(missing,[],'full V/S dependencies must resolve');
   assert.deepEqual(full.failures,[]);
   assert.equal(full.results.reduce((n,d)=>n+d.mounted,0),94);
   assert.equal(full.results.reduce((n,d)=>n+d.instances,0),3533);
   assert.equal(full.supportAfter,0);
   const budget=await page.evaluate(start=>window.runCBudget(start),audit.offline.routes[0].points[0]);
   console.log('C_WORKSET_BUDGET '+JSON.stringify(budget));
   assert.equal(budget.after.reservations,0);assert.equal(budget.predictiveAfter.reservations,0);
   const terrain=await page.evaluate(()=>window.runCosmosPc());
   console.log('C_COSMOS_PC '+JSON.stringify(terrain));
   assert.equal(terrain.split.active,4);assert.equal(terrain.released.bytes,0);
   assert.deepEqual(missing,[],'Cosmos runtime artifacts must resolve');
  }
 }finally{await browser?.close();await new Promise(r=>server.close(r))}
});
