import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { chromium } from 'playwright';

export async function runGeometryHost(entry, exportName, staticResources = new Map()) {
  const bundle=await build({entryPoints:[entry],bundle:true,write:false,format:'esm',platform:'browser',
    target:'chrome120',logLevel:'silent'});
  const opts={channel:process.env.Q1_BROWSER_CHANNEL??'chrome',headless:true};
  console.log('Bundled native builders, launching Chromium');
  const browser=await chromium.launch({...opts,timeout:30000});
  let captures;
  try {
    const page=await browser.newPage();
    const errors=[];
    const requested=new Set();
    page.on('console', msg=>{if(msg.text().startsWith('Q1 geometry:'))console.log(msg.text());});
    page.on('pageerror',e=>errors.push(e.message));
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url==='http://q1.invalid/')return route.fulfill({contentType:'text/html',body:'<!doctype html><meta charset="utf-8">'});
      if(url==='http://q1.invalid/host.js')return route.fulfill({contentType:'application/javascript',body:Buffer.from(bundle.outputFiles[0].contents)});
      const local=staticResources.get(url);
      if(local){requested.add(url);return route.fulfill(local);}
      return route.abort();
    });
    await page.goto('http://q1.invalid/');
    console.log('Loaded isolated document');
    let deadline;
    try {
      captures=await Promise.race([page.evaluate(async name=> (await import('/host.js'))[name](), exportName),
        new Promise((_,reject)=>{deadline=setTimeout(()=>reject(Error('Builder export timed out')),90000);})]);
    } finally {clearTimeout(deadline);}
    assert.deepEqual(errors,[]);
    assert.deepEqual([...requested].sort(),[...staticResources.keys()].sort(),'missing requested source asset');
  } finally {await browser.close();}
  return captures;
}
