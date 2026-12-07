import test from 'node:test';import assert from 'node:assert/strict';
import {createServer} from 'node:http';import {readFile,stat} from 'node:fs/promises';
import path from 'node:path';import {build} from 'esbuild';import {chromium} from 'playwright';
test('real WebGL2 software render parity for public Q2 instancing path',{timeout:180000},async()=>{
 const code=(await build({entryPoints:['tests/world-v4/underground/instancing-pixels.browser.ts'],bundle:true,write:false,platform:'browser',format:'iife'})).outputFiles[0].text;
 const root=path.resolve('public'),missing=[];
 const server=createServer(async(req,res)=>{
  try{
   const u=new URL(req.url,'http://localhost');
   if(u.pathname==='/'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body><script src="/test.js"></script></body></html>');return}
   if(u.pathname==='/test.js'){res.setHeader('Content-Type','text/javascript');res.end(code);return}
   if(u.pathname==='/favicon.ico'){res.statusCode=204;res.end();return}
   const file=path.resolve(root,'.'+decodeURIComponent(u.pathname));if(!file.startsWith(root+path.sep)||!(await stat(file)).isFile())throw Error('not file');
   res.setHeader('Content-Type',({'.png':'image/png','.json':'application/json','.glb':'model/gltf-binary'})[path.extname(file)]??'application/octet-stream');res.end(await readFile(file));
  }catch{missing.push(req.url);res.statusCode=404;res.end('not found')}
 });await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
  const page=await browser.newPage();page.on('console',m=>{if(m.type()==='error')console.error(m.text())});
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const result=await page.evaluate(()=>window.runInstancingPixels());
  console.log('C_Q2_WEBGL '+JSON.stringify(result));
  assert.match(result.renderer,/SwiftShader/i);assert.equal(result.after,0);assert.deepEqual(missing,[]);
 }finally{await browser?.close();await new Promise(r=>server.close(r))}
});
