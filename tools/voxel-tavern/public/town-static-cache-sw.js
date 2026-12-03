/* Standalone opt-in, SHA pinned, network-only for HTML/presence/auth.
 * Classic service worker: no external scripts, no skipWaiting or forced claim. */
'use strict';

const MiB=2**20, manifestName='/town-static-cache-manifest.json', prefix='unwritten-static-v1-';
const shaPattern=/^[a-f0-9]{40}$/, hex256=/^[a-f0-9]{64}$/;
const assetPath=/^\/assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,64}\.(?:m?js|css|wasm|png|jpe?g|webp|avif|svg|woff2?|glb|ktx2|mp3|ogg|wav|webm|mp4)$/;
const maxAssetBytes=4*MiB,maxManifestBytes=256*1024,maxFiles=640;
const maxPrefetchBytes=12*MiB,maxPrefetchFiles=12;
const destinations=new Set(['','script','style','image','font','audio','video','worker','sharedworker']);

function manifestFor(value,release){
  if(!value||value.schema!==1||!shaPattern.test(release)||value.release!==release||
    !Array.isArray(value.assets)||value.assets.length>2048||!Array.isArray(value.entry)||value.entry.length>12)return null;
  const assets=new Map();
  for(const row of value.assets){
    if(!row||typeof row.path!=='string'||!assetPath.test(row.path)||assets.has(row.path)||
      !Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>maxAssetBytes||!hex256.test(row.sha256))return null;
    assets.set(row.path,{bytes:row.bytes,sha256:row.sha256});
  }
  const entry=[];
  let bytes=0;
  for(const p of value.entry){
    if(typeof p!=='string'||entry.includes(p)||!assets.has(p)||!/\.(?:m?js|css)$/.test(p))return null;
    bytes+=assets.get(p).bytes;
    if(bytes>maxPrefetchBytes)return null;
    entry.push(p);
  }
  return {assets,entry};
}
function eligiblePath(req,origin,assets){
  if(req.method!=='GET'||req.mode==='navigate'||!destinations.has(req.destination)||
    ['range','authorization','proxy-authorization','if-range','if-match','if-none-match','if-modified-since','if-unmodified-since'].some(h=>req.headers.has(h)))return '';
  const u=new URL(req.url);
  if(u.origin!==origin||u.username||u.password||u.search||u.hash||!assetPath.test(u.pathname))return '';
  return assets.has(u.pathname)?u.pathname:'';
}
function responseAllowed(r,url){
  if(!r.ok||r.status!==200||r.type!=='basic'||r.redirected||r.url!==url)return false;
  if(/(?:^|,)\s*(?:no-store|no-cache|private)\b/i.test(r.headers.get('cache-control')||''))return false;
  if(r.headers.has('content-range')||r.headers.has('www-authenticate'))return false;
  if((r.headers.get('vary')||'').split(',').some(x=>x.trim()&&x.trim().toLowerCase()!=='accept-encoding'))return false;
  // Deny error documents and any possible auth/session JSON even if a host
  // accidentally falls through its static route. Check exact bytes as well.
  const type=(r.headers.get('content-type')||'').split(';')[0].trim().toLowerCase();
  if(/\.(?:m?js)$/.test(url))return /^(?:application|text)\/(?:java|ecma)script$/.test(type);
  if(url.endsWith('.css'))return type==='text/css';
  if(url.endsWith('.wasm'))return type==='application/wasm';
  if(/\.(?:woff2?|ktx2|glb)$/.test(url))return /^(?:font\/woff2?|image\/ktx2|model\/gltf-binary|application\/(?:octet-stream|font-woff|x-font-woff))$/.test(type);
  if(/\.(?:avif|jpe?g|png|svg|webp)$/.test(url))return /^image\//.test(type);
  return /^(?:audio|video)\//.test(type)||type==='application/ogg';
}
function budgetFor(userAgent,estimate){
  const mobile=/Android|iPhone|iPad/i.test(userAgent||'');
  if(!Number.isFinite(estimate?.quota)||!Number.isFinite(estimate?.usage)||estimate.quota<0||estimate.usage<0)
    return (mobile?12:24)*MiB;
  const freelyAvailable=Math.max(0,estimate.quota-estimate.usage);
  return Math.floor(Math.min((mobile?160:512)*MiB,freelyAvailable/4));
}
function planEviction(keys,assets,incoming,budget){
  const next=assets.get(incoming);
  if(!next||next.bytes>budget)return null;
  let total=0,count=0;
  const remove=[],valid=[];
  for(const key of keys){
    if(key===incoming)continue;
    const known=assets.get(key);
    if(!known){remove.push(key);continue;}
    valid.push([key,known.bytes]);total+=known.bytes;count++;
  }
  for(const [key,size] of valid){
    if(total+next.bytes<=budget&&count<maxFiles)break;
    remove.push(key);total-=size;count--;
  }
  return remove;
}
async function readBounded(body,limit){
  if(!body)throw Error('Missing body');
  const reader=body.getReader(), chunks=[];
  let length=0,ended=false;
  try{
    for(;;){
      const part=await reader.read();
      if(part.done){ended=true;break;}
      length+=part.value.byteLength;
      if(length>limit)throw Error('Too many bytes');
      chunks.push(part.value);
    }
    const out=new Uint8Array(length);
    let off=0;
    for(const c of chunks){out.set(c,off);off+=c.byteLength;}
    return out;
  }finally{
    if(!ended)void reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
async function verifyBytes(response,expected,subtle){
  const bytes=await readBounded(response.body,expected.bytes);
  if(bytes.byteLength!==expected.bytes)return false;
  const sum=new Uint8Array(await subtle.digest('SHA-256',bytes));
  return Array.from(sum,b=>b.toString(16).padStart(2,'0')).join('')===expected.sha256;
}

if(typeof module==='object')module.exports={manifestFor,eligiblePath,responseAllowed,budgetFor,planEviction,verifyBytes};
if(typeof self==='object'&&self.registration&&self.clients)setup(self);

function setup(sw){
  const origin=sw.location.origin,release=new URL(sw.location.href).searchParams.get('release')||'';
  if(!shaPattern.test(release))return;
  const name=prefix+release, manifestUrl=origin+manifestName;
  const manifestKey=manifestUrl+'?release='+release;
  let state,initializing,failedAt=0,queued=0,writeTail=Promise.resolve(),prefetching=false;

  async function load(){
    const cache=await sw.caches.open(name);
    const response=await cache.match(manifestKey);
    if(response){
      try{
        const raw=JSON.parse(new TextDecoder().decode(await readBounded(response.body,maxManifestBytes)));
        const index=manifestFor(raw,release);
        if(index)return {cache,index};
      }catch{/* Revalidate and replace malformed cache metadata from origin. */}
    }
    const network=await fetch(manifestUrl,{credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(5000)});
    if(!network.ok||network.url!==manifestUrl||network.type!=='basic')return null;
    const raw=JSON.parse(new TextDecoder().decode(await readBounded(network.body,maxManifestBytes)));
    const index=manifestFor(raw,release);
    if(!index)return null;
    // If CacheStorage is unavailable or full, do not claim to be ready.
    await cache.put(manifestKey,new Response(JSON.stringify(raw),{headers:{'content-type':'application/json'}}));
    return {cache,index};
  }
  function prepare(){
    if(state)return Promise.resolve(state);
    if(Date.now()-failedAt<10000)return Promise.resolve(undefined);
    return initializing??=(load().then(value=>(state=value||undefined)).catch(()=>undefined)
      .finally(()=>{if(!state)failedAt=Date.now();initializing=undefined;}));
  }
  async function budget(){
    let estimate;
    try{
      if(sw.navigator.storage){
        let timer;
        try{estimate=await Promise.race([sw.navigator.storage.estimate(),new Promise(r=>{timer=setTimeout(r,750);})]);}
        finally{clearTimeout(timer);}
      }
    }catch{/* private storage */ }
    return budgetFor(sw.navigator.userAgent,estimate);
  }
  async function keep(response,path,current){
    const asset=current.index.assets.get(path),url=origin+path;
    if(!asset||!responseAllowed(response,url)||queued>=2)return false;
    let copy,read;
    try{copy=response.clone();read=copy.clone();}catch{return false;}
    queued++;
    // Reserve at most two clones, serialize writes/eviction, no quota retries
    // that might delete everything while another page is loading.
    const operation=writeTail.then(async()=>{
      if(!await verifyBytes(read,asset,sw.crypto.subtle))return false;
      const keys=(await current.cache.keys()).map(r=>r.url).filter(u=>u!==manifestKey);
      const names=keys.map(u=>new URL(u).pathname);
      const e=planEviction(names,current.index.assets,path,await budget());
      if(!e)return false;
      for(const old of e)await current.cache.delete(origin+old);
      await current.cache.put(url,copy);
      return true;
    }).catch(()=>false).finally(()=>{queued--;void copy.body?.cancel().catch(()=>{});});
    writeTail=operation;
    return operation;
  }
  async function hit(current,path){
    try{
      const url=origin+path,response=await current.cache.match(url);
      return response&&responseAllowed(response,url)?response:undefined;
    }catch{return undefined;}
  }
  async function serve(request,path,current){
    const found=await hit(current,path);
    if(found)return {response:found};
    try{
      const plain=new Request(request,{credentials:'omit',redirect:'error'});
      const response=await fetch(plain);
      // Never swap in an error/redirect from a speculative anonymous fetch.
      if(!responseAllowed(response,origin+path))return {response:await fetch(request)};
      return {response,writing:keep(response,path,current)};
    }catch{return {response:await fetch(request)};}
  }

  sw.addEventListener('install',event=>event.waitUntil(prepare()));
  // The old worker is replaced only after its clients are gone. Touch only
  // this worker's versioned cache namespace, never another app's caches.
  sw.addEventListener('activate',event=>event.waitUntil((async()=>{
    const ready=await prepare();
    if(!ready)return;
    const keys=await sw.caches.keys();
    for(const key of keys)if(key!==name&&key.startsWith(prefix)&&shaPattern.test(key.slice(prefix.length)))
      await sw.caches.delete(key).catch(()=>false);
  })().catch(()=>{})));
  sw.addEventListener('fetch',event=>{
    if(!state){
      // A stopped worker has to read its index again. While that happens
      // don't intercept any asset, especially not guessed paths.
      if(assetPath.test(new URL(event.request.url).pathname))event.waitUntil(prepare());
      return;
    }
    const path=eligiblePath(event.request,origin,state.index.assets);
    if(!path)return;
    const result=serve(event.request,path,state);
    event.respondWith(result.then(r=>r.response));
    event.waitUntil(result.then(r=>r.writing).catch(()=>{}));
  });
  sw.addEventListener('message',event=>{
    const port=event.ports?.[0], data=event.data;
    if(!port||!data||data.release!==release||!event.source?.url||
      !['town-cache:status','town-cache:prefetch'].includes(data.type))return;
    const from=new URL(event.source.url);
    if(from.origin!==origin||!['/','/town-blockout.html'].includes(from.pathname))return;
    const reply=(type,value={})=>{try{port.postMessage({type,release,...value});}catch{/* caller gone */}};
    event.waitUntil((async()=>{
      const current=await prepare();
      if(data.type==='town-cache:status'){reply('town-cache:ready',{ok:!!current,maxBytes:current?await budget():0});return;}
      let done=0,cached=0,failed=0;
      if(!current||prefetching){reply('town-cache:complete',{done,total:0,cached,failed,ok:false});return;}
      prefetching=true;
      const controller=new AbortController();
      port.onmessage=e=>{
        if(e.data?.type==='town-cache:cancel'&&e.data.release===release)controller.abort();
      };
      let total=0;
      try{
      const full=data.scope==='full-static';
      const deadline=Date.now()+Math.max(1,Math.min(full?45000:12000,Number.isFinite(data.budgetMs)?data.budgetMs:12000));
      const hard=await budget();
      const cap=Math.min(hard,Number.isFinite(data.maxBytes)?Math.max(0,data.maxBytes):hard);
      const paths=full?[...new Set([...current.index.entry,...current.index.assets.keys()])]:current.index.entry.slice(0,maxPrefetchFiles);
      let bytes=0;
      const plan=paths.filter(path=>{
        const size=current.index.assets.get(path)?.bytes??0;
        if(size===0||bytes+size>cap)return false;
        bytes+=size;return true;
      }).slice(0,maxFiles);
      total=plan.length;
        for(const path of plan){
          if(controller.signal.aborted||Date.now()>=deadline)break;
          try{
            if(await hit(current,path))cached++;
            else{
              const url=origin+path;
              const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(Math.max(1,Math.min(5000,deadline-Date.now())))]);
              const r=await fetch(url,{credentials:'omit',redirect:'error',signal});
              if(await keep(r,path,current))cached++;else failed++;
            }
          }catch{failed++;}
          done++;
          reply('town-cache:progress',{done,total,cached,failed});
        }
      }finally{
        prefetching=false;port.onmessage=null;
        reply('town-cache:complete',{done,total,cached,failed,ok:done===total&&failed===0});
      }
    })().catch(()=>reply(data.type==='town-cache:status'?'town-cache:ready':'town-cache:complete',{ok:false})));
  });
}
