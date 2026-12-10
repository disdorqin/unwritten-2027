import {chromium} from 'playwright';import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import assert from 'node:assert/strict';
// No rendering: compare only the base64 stage, not decompression, GPU or game frames.
const dir=process.argv[2]??'public/models/world-v4/legacy/c/crater-r1';
const env=JSON.parse(fs.readFileSync(path.join(dir,'envelope.json')));
const inputs=env.resources.filter(x=>x.kind==='S').map(p=>{const buf=fs.readFileSync(path.join(dir,path.basename(p.uri)));assert.equal(createHash('sha256').update(buf).digest('hex'),p.sha256);return JSON.parse(buf)}).filter(v=>v.encoding==='gzip-json-base64-v1').map(v=>v.data);
const br=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,headless:true,args:['--disable-gpu','--disable-dev-shm-usage','--no-sandbox','--renderer-process-limit=1']});try{
const page=await br.newPage();const result=await page.evaluate(inputs=>{const old=t=>{const b=atob(t),out=new Uint8Array(b.length);for(let i=0;i<b.length;i++)out[i]=b.charCodeAt(i);return out};
const neo=t=>Uint8Array.fromBase64(t);const stats=a=>{a.sort((a,b)=>a-b);return {n:a.length,p50:a[Math.ceil(.5*a.length)-1],p95:a[Math.ceil(.95*a.length)-1],max:a.at(-1)}};
if(inputs.length!==50)throw Error('expected 50 signed crater S resources');let bytes=0;
for(const i of inputs){const a=old(i),b=neo(i);if(a.length!==b.length||a.some((v,k)=>v!==b[k]))throw Error('unequal bytes');bytes+=a.length}
const times=[[],[]];let checksum=0;for(let round=0;round<8;round++)for(const arm of [0,1,1,0]){const t=performance.now();for(const input of inputs){const v=(arm?neo:old)(input);checksum+=v[v.length-1]+v.length}times[arm].push(performance.now()-t)}
return {count:inputs.length,bytes,checksum,old:stats(times[0]),native:stats(times[1]),ua:navigator.userAgent}
},inputs);console.log(JSON.stringify(result));}finally{await br.close()}
