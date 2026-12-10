// A GET of every initial V/S from immutable git objects, not a health/HEAD probe.
import assert from 'node:assert/strict';import {createHash} from 'node:crypto';import {execFileSync} from 'node:child_process';import {pathToFileURL} from 'node:url';
const sum=b=>createHash('sha256').update(b).digest('hex');
const safe=p=>{assert(typeof p==='string'&&p.split('/').every(s=>/^[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(s)),'untrusted asset path');return p;};
export function manifest(read){
 const rows=new Map(),base='assets-source/world-v4/legacy/',prefix='/vertical-slice/';
 function add(url,path,pin,length){const b=read(path),sha256=sum(b);if(pin)assert.equal(sha256,pin,path);if(length!=null)assert.equal(b.length,length,path);
  if(url.endsWith('.glb'))assert.equal(b.subarray(0,4).toString(),'glTF',path);else JSON.parse(b);
  rows.set(url,{url,path,bytes:b.length,sha256,mime:url.endsWith('.glb')?'model/gltf-binary':'application/json'});return b;}
 const registry=JSON.parse(add(prefix+'legacy-world.registry.json',base+'legacy-world.registry.json'));
 const all=registry.chunks.filter(c=>c.domainId==='town');for(const id of ['town-core','town-street'])assert(all.some(c=>c.chunkId===id),'missing startup chunk '+id);
 const seen=new Set();function asset(id){if(seen.has(id))return;seen.add(id);const a=registry.sharedAssets[id];assert(a?.visual?.lods?.length&&a?.collision?.uri,'no V/S for '+id);
  for(const v of a.visual.lods){const p=safe(v.uri);assert(/^[a-f0-9]{64}$/.test(v.sha256)&&v.byteLength>0);add(prefix+p,base+p,v.sha256,v.byteLength);}
  const p=safe(a.collision.uri);add(prefix+p,base+p);for(const dep of a.dependencies??[])asset(dep);}
 for(const c of all)for(const id of c.assetIds)asset(id);
 const office='/models/world-v4/legacy/original-town-office-r1/';for(const name of ['envelope.json','registry.json','office.collision.json','office.glb'])add(office+name,'public'+office+name);
 return [...rows.values()];}
export async function verify(origin,rows,request=fetch,note=()=>{}){
 const host=new URL(origin);assert(!host.username&&!host.password&&host.pathname==='/'&&!host.search&&!host.hash);assert(host.protocol==='https:'||(['127.0.0.1','localhost','[::1]'].includes(host.hostname)&&host.protocol==='http:'));
 for(const r of rows){const at=performance.now(),ms=()=>Math.round(performance.now()-at);
  let n=0,status=null,headersMs=null,actualSha=null;const emit=(event,extra={})=>note({event,url:r.url,status,bytes:n,ms:ms(),headersMs,...extra});
  emit('request',{expectedBytes:r.bytes,expectedSha:r.sha256});try{const response=await request(new URL(r.url,host),{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(45000)});
  status=response.status;headersMs=ms();const mime=response.headers.get('content-type')?.split(';')[0]?.trim();emit('headers',{mime});assert.equal(status,200,r.url);assert.equal(mime,r.mime,r.url);
  const hash=createHash('sha256');let reported=0;for await(const bytes of response.body){n+=bytes.length;assert(n<=r.bytes,r.url+' oversized');hash.update(bytes);if(n-reported>=4*1024*1024){emit('progress');reported=n;}}
  actualSha=hash.digest('hex');assert.equal(n,r.bytes,r.url);assert.equal(actualSha,r.sha256,r.url);emit('verified',{actualSha});}catch(e){emit('failed',{actualSha,kind:e.code??e.name});throw e;}}
 return {files:rows.length,bytes:rows.reduce((n,r)=>n+r.bytes,0)};}
export function gitManifest(repo,sha){assert(/^[a-f0-9]{40}$/.test(sha),'full candidate SHA required');return manifest(p=>execFileSync('git',['-C',repo,'show',sha+':'+p],{maxBuffer:128*1024*1024}));}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){const [repo,sha,url]=process.argv.slice(2),rows=gitManifest(repo,sha);console.log(JSON.stringify({sha,...(url?await verify(url,rows):{manifestOnly:true,rows})}));}
