import test from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {readFile,mkdir,mkdtemp,rm} from 'node:fs/promises';
import {resolve,sep,extname} from 'node:path';import {build} from 'esbuild';import {chromium} from 'playwright';
test('D07 service candidate native V/S mount and all forty fixture poses, no real guest or release grant',{timeout:180000},async()=>{
 const code=(await build({entryPoints:['tests/world-v4/space/d07-native-service.browser.ts'],bundle:true,write:false,platform:'browser',format:'iife'})).outputFiles[0].text;
 const root=resolve('public'),source=resolve('assets-source/world-v4'),missing=[];
 const server=createServer(async(req,res)=>{try{const u=new URL(req.url,'http://localhost');
  if(u.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<html><body><script src="/test.js"></script></body></html>');return;}
  if(u.pathname==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(code);return;}
  if(u.pathname==='/favicon.ico'){res.statusCode=204;res.end();return;}
  const sourcePrefix='/__d07_source/assets-source/world-v4/';
  const isSource=u.pathname.startsWith(sourcePrefix),r=isSource?source:root;
  const file=resolve(r,isSource?u.pathname.slice(sourcePrefix.length):'.'+u.pathname);
  if(!file.startsWith(r+sep))throw Error('path');
  res.setHeader('Content-Type',extname(file)==='.json'?'application/json':extname(file)==='.png'?'image/png':'model/gltf-binary');res.end(await readFile(file));
 }catch{missing.push(req.url);res.statusCode=404;res.end();}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));await mkdir('.evidence',{recursive:true});const tmp=await mkdtemp(resolve('.evidence','d07-native-'));
 const old=Object.fromEntries(['TEMP','TMP','TMPDIR'].map(k=>[k,process.env[k]]));for(const k of Object.keys(old))process.env[k]=tmp;
 let browser;
 try{browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-gpu','--force_high_performance_gpu','--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:960,height:540}});page.on('pageerror',e=>console.error(e));await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const result=await page.evaluate(()=>window.runD07NativeService());console.log('D07_SERVICE_NATIVE_CANDIDATE '+JSON.stringify(result));
  assert.deepEqual(result.oversize,[]);assert.equal(result.ao.textures,1);assert.equal(result.ao.hits,3);assert.equal(result.steps,40);assert.equal(result.openedBlocked,0);assert.deepEqual(missing,[]);
 }finally{await browser?.close();await new Promise(r=>server.close(r));for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v;await rm(tmp,{recursive:true,force:true});}
});