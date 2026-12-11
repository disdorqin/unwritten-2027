import test from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {build} from 'esbuild';
import {chromium} from 'playwright';
test('real RTX4060 restored original outdoor companions shader, pixels and lifecycle',{timeout:90000},async()=>{
 const code=(await build({entryPoints:['tests/world-v4/b-original-content-gpu.browser.ts'],bundle:true,write:false,platform:'browser',format:'iife'})).outputFiles[0].text;
 const server=createServer((req,res)=>{if(req.url==='/runtime.js'){res.setHeader('Content-Type','text/javascript');res.end(code);}else if(req.url==='/favicon.ico'){res.statusCode=204;res.end();}else{res.setHeader('Content-Type','text/html');res.end('<!doctype html><html><body style="margin:0"><script src="/runtime.js"></script></body></html>');}});
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||(process.platform==='win32'?'C:/Program Files/Google/Chrome/Application/chrome.exe':undefined),headless:true,args:['--enable-gpu',...(process.platform==='win32'?['--use-angle=d3d11']:[]),'--force_high_performance_gpu']});
  const page=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1}),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));page.on('console',m=>{if(m.type()==='error')errors.push(m.text());});
  await page.goto('http://127.0.0.1:'+server.address().port+'/');
  const r=await page.evaluate(()=>window.runOriginalContentGpu());console.log('B_ORIGINAL_CONTENT_RTX '+JSON.stringify(r));assert.deepEqual(errors,[]);assert.equal(r.after.buffers,0);assert.equal(r.plaza.parts,883);assert.equal(r.plaza.lamps,80);assert(r.clouds.every(c=>c.changed>3000));
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
});
