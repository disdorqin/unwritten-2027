import {chromium} from 'playwright';import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
const dir=process.argv[2];const source=JSON.parse(fs.readFileSync(path.join(dir,'envelope.json'))).resources.filter(x=>x.kind==='S');assert.equal(source.length,50);
const rows=source.map(p=>{const b=fs.readFileSync(path.join(dir,path.basename(p.uri)));assert.equal(b.length,p.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256);return [path.basename(p.uri),b.toString('base64')]});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--disable-gpu','--disable-dev-shm-usage','--no-sandbox']});
try{const page=await browser.newPage();const result=await page.evaluate(async rows=>{
 const td=new TextDecoder(),stages={};let decoded=0;
 for(const [id,original] of rows){
  const b=Uint8Array.fromBase64(original),times={},stamp=k=>{const n=performance.now();times[k]=n-t;t=n};let t=performance.now();
  const envelope=JSON.parse(td.decode(b));stamp('outerJSON');const c=Uint8Array.fromBase64(envelope.data);stamp('base64');
  const out=new Uint8Array(envelope.decodedBytes),reader=new Blob([c]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();let off=0;
  for(;;){const {done,value}=await reader.read();if(done)break;out.set(value,off);off+=value.length}reader.releaseLock();
  if(off!==out.length)throw Error('wrong decode length');stamp('inflateWall');
  const raw=td.decode(out);stamp('text');const parsed=JSON.parse(raw);stamp('innerJSON');if(!parsed||!Object.keys(parsed).length)throw Error('invalid');decoded+=off;
  for(const [k,ms] of Object.entries(times))(stages[k]??=[]).push({id,ms});
 }return {samples:rows.length,decoded,ua:navigator.userAgent,scope:'one sequential CPU-only decode pass; inflate wall includes asynchronous waits; no GPU/frames or support construction',stages:Object.fromEntries(Object.entries(stages).map(([k,a])=>{a.sort((x,y)=>x.ms-y.ms);return [k,{p50:a[24].ms,p95:a[47].ms,worst:a[49]}]}))};
},rows);console.log(JSON.stringify(result,null,2))}finally{await browser.close()}
