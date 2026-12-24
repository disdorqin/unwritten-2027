// Read-only check of an isolated candidate package, NOT a production cutover or gameplay sign-off.
// node tools/verify-v4-package.mjs http://127.0.0.1:PORT /path/to/built/dist/client <40-char-source-SHA>
// Start the real candidate host with JA02_TAG set to that SHA and an isolated guest ledger.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const sha256 = bytes => createHash('sha256').update(bytes).digest('hex');
export async function verifyV4Package(base, dist, sha, source, mounted = false, previewCookie) {
  assert.ok(previewCookie===undefined||mounted&&typeof previewCookie==='boolean','preview cookie verification requires mounted entry');
  assert.match(sha, /^[a-f0-9]{40}$/, 'expected exact source SHA');
  const url = new URL(base);
  assert.ok(url.protocol === 'http:' && ['127.0.0.1','[::1]'].includes(url.hostname)
    && !url.username && !url.password && url.pathname === '/' && !url.search && !url.hash, 'isolated loopback origin required');
  const request = async (path, mime, size, cache) => {
    const fetchPath=options=>fetch(new URL(path,url),{...options,redirect:'error',signal:AbortSignal.timeout(10000)});
    const checkCookieMode=headers=>{if(path==='/healthz'&&previewCookie!==undefined)assert.equal(headers.get('x-uw4-guest-cookie-mode'),previewCookie?'isolated-preview':null,'actual health response has wrong preview guest cookie mode')};
    const h=await fetchPath({method:'HEAD'});checkCookieMode(h.headers);
    assert.equal(h.status,200,path+' HEAD');
    assert.match(h.headers.get('content-type')??'',mime,path+' HEAD');
    if(cache)assert.match(h.headers.get('cache-control')??'',cache,path+' HEAD cache policy');
    if(h.headers.has('content-length'))assert.equal(Number(h.headers.get('content-length')),size,path+' HEAD length');
    assert.equal((await h.arrayBuffer()).byteLength,0,path+' HEAD body');
    // A nonmatching validator must re-fetch; never accept a stale 304 from
    // another release. This candidate does not promise an ETag implementation.
    const r=await fetchPath({headers:{'If-None-Match':'"uw4-preflight-unmatched-release"','Cache-Control':'no-cache'}});
    checkCookieMode(r.headers);
    assert.equal(r.status, 200, path); assert.match(r.headers.get('content-type') ?? '', mime, path);
    if(cache)assert.match(r.headers.get('cache-control')??'',cache,path+' cache policy');
    const chunks = []; let n = 0;
    for await (const c of r.body) { n += c.length; assert.ok(n <= size, path+' exceeds expected length'); chunks.push(c); }
    return Buffer.concat(chunks);
  };
  const exact = async (path, mime, expected, cache) => {
    const bytes = await request(path, mime, expected.length, cache);
    assert.equal(sha256(bytes), sha256(expected), path+' differs from candidate build/source');
  };
  const health = Buffer.from((mounted?'town-preview ':'v4-slice ja02 ')+sha);
  await exact('/healthz', /^text\/plain\b/i, health,/^no-store$/);
  const html = await readFile(resolve(dist,'v4-slice.html'));
  await exact('/', /^text\/html\b/i, html,/^no-store$/);
  await exact('/v4-slice.html', /^text\/html\b/i, html,/^no-store$/);
  const modules = [...html.toString().matchAll(/<script\b[^>]*\bsrc=["']([^"']+)["']/gi)].map(m=>m[1]);
  assert.ok(modules.length && modules.every(p=>/^\/assets\/[a-z\d_.-]+\.js$/i.test(p)), 'expected built JS, not a Vite source tree');
  for (const p of new Set(modules)) await exact(p, /^(?:application|text)\/(?:javascript|ecmascript)\b/i, await readFile(resolve(dist,p.slice(1))),/^public, max-age=31536000, immutable$/);
  const registry = 'assets-source/world-v4/legacy/legacy-world.registry.json';
  await exact('/vertical-slice/legacy-world.registry.json', /^application\/json\b/i, source(registry),/^no-cache$/);
  // The ordinary spawn must have its complete V/S closure, not just the
  // registry and optional destination packages. Legacy JSON may differ only
  // by checkout CRLF; parse-equivalence is not accepted in lieu of byte identity.
  const rootRegistry=JSON.parse(source(registry));
  const coreAssets=[...new Set(rootRegistry.chunks.flatMap(c=>c.assetIds??[])
    .filter(id=>/^uw[.]town[.]town-(?:core|street|skyline)[.]/.test(id)))];
  const streetId='uw.town.town-street.original-town-walk.01';
  const shards=coreAssets.filter(id=>id.startsWith(streetId+'.subtree-'));
  if(shards.length || rootRegistry.sharedAssets[streetId]?.visual.lods.some(lod=>lod.uri.startsWith('glb/town-walk-subtrees/'))){
    const index=JSON.parse(source('assets-source/world-v4/legacy/town-walk-subtrees.index.json'));
    const expected=index.parts.map((row,n)=>[n===0?streetId:streetId+'.subtree-'+row.rootId,row]);
    assert.deepEqual([streetId,...shards].sort(),expected.map(([id])=>id).sort(),'all authored street shards admitted');
    for(const [id,row] of expected){
      assert.deepEqual(rootRegistry.sharedAssets[id].visual.lods,[{level:0,uri:row.uri,byteLength:row.bytes,sha256:row.sha256}],id+' source V closure');
    }
  }
  let coreChecks=0,x01Checks=0;
  for(const id of coreAssets){
    const a=rootRegistry.sharedAssets[id];assert(a,id);
    for(const lod of a.visual.lods){
      assert.match(lod.uri,/^(?:glb(?:\/town-walk-subtrees)?|runtime)\/[a-z0-9_.-]+\.glb$/i);
      const bytes=source('assets-source/world-v4/legacy/'+lod.uri);
      assert.equal(bytes.length,lod.byteLength,lod.uri);assert.equal(sha256(bytes),lod.sha256,lod.uri);
      await exact('/vertical-slice/'+lod.uri,/^model\/gltf-binary\b/i,bytes,/^no-cache$/);coreChecks++;
    }
    const uri=a.collision.uri;
    if(id==='uw.town.town-skyline.original-r31-summit.01'){
      assert.equal(a.collision.supportRequired,false,'original public skyline cannot be a support owner');
      assert.equal(uri,'unresolved://original-r31-visual-only');
      continue;
    }
    if(shards.includes(id)){
      assert.equal(a.collision.supportRequired,false,id+' must not duplicate the canonical S lease');
      assert.equal(uri,'unresolved://town-walk-subtree/'+id.slice((streetId+'.subtree-').length));
      continue;
    }
    assert.match(uri,/^collision\/[a-z0-9.-]+\.collision\.json$/i);
    const expected=source('assets-source/world-v4/legacy/'+uri);
    const h=await fetch(new URL('/vertical-slice/'+uri,url),{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(10000)});
    assert.equal(h.status,200,uri);assert.match(h.headers.get('content-type')??'',/^application\/json\b/i);
    const r=await fetch(new URL('/vertical-slice/'+uri,url),{headers:{'Cache-Control':'no-cache'},redirect:'error',signal:AbortSignal.timeout(10000)});
    assert.equal(r.status,200,uri);assert.match(r.headers.get('content-type')??'',/^application\/json\b/i);assert.equal(r.headers.get('cache-control'),'no-cache',uri);
    const raw=Buffer.from(await r.arrayBuffer());
    const canonical=Buffer.from(raw.toString('utf8').replace(/\r\n/g,'\n'));
    assert.equal(sha256(canonical),sha256(expected),uri+' original collision bytes');coreChecks++;
  }
  assert.ok(coreChecks>=32,'full ordinary town V/S closure');
  const pins = JSON.parse(source('src/client/engine/world/original-upper-cabin-visual-pins.json')).cabins;
  assert.ok(pins.length > 0);
  for(const pin of pins){
    assert.match(pin.uri,/^\/models\/world-v4\/legacy\/original-upper-cabins-r1\/cabin-\d+\.glb$/);
    const bytes=await request(pin.uri,/^model\/gltf-binary\b/i,pin.bytes,/^no-cache$/);
    assert.equal(bytes.length,pin.bytes,pin.uri); assert.equal(sha256(bytes),pin.sha256,pin.uri);
  }
  const upperDockPins=JSON.parse(source('src/client/engine/world/original-upper-dock-visual-pins.json')).docks;
  for(const pin of upperDockPins){
    assert.match(pin.uri,/^\/models\/world-v4\/legacy\/original-upper-docks-r1\/(?:summit|cloud-deck)-[01]\.glb$/);
    const bytes=await request(pin.uri,/^model\/gltf-binary\b/i,pin.bytes,/^no-cache$/);
    assert.equal(bytes.length,pin.bytes,pin.uri);assert.equal(sha256(bytes),pin.sha256,pin.uri);
  }
  const wingRack=JSON.parse(source('src/shared/original-summit-wing-frame.json'));
  const rackSource=source('assets-source/world-v4/legacy/glb/uw.mountain.main-summit.wing-rack.01.glb');
  assert.equal(sha256(rackSource),wingRack.sha256);assert.equal(rackSource.length,wingRack.bytes);
  await exact(wingRack.uri,/^model\/gltf-binary\b/i,rackSource,/^no-cache$/);
  let registrationChecks=0;
  const furnishings=JSON.parse(source('src/shared/original-hut-furnishings-pin.json'));
  const furnishingBytes=source('public'+furnishings.uri);
  assert.equal(furnishingBytes.length,furnishings.bytes);assert.equal(sha256(furnishingBytes),furnishings.sha256);
  await exact(furnishings.uri,/^model\/gltf-binary\b/i,furnishingBytes,/^no-cache$/);registrationChecks++;

  for(const area of ['summit','cloud']){
    const pin=JSON.parse(source(`src/shared/original-${area}-registration-pin.json`));
    const bytes=source('public'+pin.uri);assert.equal(sha256(bytes),pin.sha256);assert.equal(bytes.length,pin.bytes);
    await exact(pin.uri,/^model\/gltf-binary\b/i,bytes,/^no-cache$/);registrationChecks++;
  }
  const terrace=JSON.parse(source('src/shared/original-cloud-terrace-pin.json'));
  const terraceBytes=source('public'+terrace.uri);assert.equal(sha256(terraceBytes),terrace.sha256);assert.equal(terraceBytes.length,terrace.bytes);
  await exact(terrace.uri,/^model\/gltf-binary\b/i,terraceBytes,/^no-cache$/);
  const farCable='/models/world-v4/legacy/original-front-cable-far.glb';
  await exact(farCable,/^model\/gltf-binary\b/i,source('public'+farCable),/^no-cache$/);
  const townForest=JSON.parse(source('src/client/engine/world/original-town-birth-forest-cells-pin.json'));
  const streetscape=JSON.parse(source('src/shared/original-town-streetscape-pin.json'));
  const housing=JSON.parse(source('src/shared/original-town-housing-pin.json'));
  const forestPins=[...townForest.cells.flatMap(c=>[c.far,c.near]),streetscape,housing];
  for(const pin of forestPins){
    const bytes=source('public'+pin.uri);
    assert.equal(bytes.length,pin.bytes,pin.uri);assert.equal(sha256(bytes),pin.sha256,pin.uri);
    await exact(pin.uri,/^model\/gltf-binary\b/i,bytes,/^no-cache$/);
  }
  const lantern=JSON.parse(source('src/shared/original-clocktower-east-lanterns-pin.json'));
  const lanternBytes=source('public'+lantern.uri);
  assert.equal(lanternBytes.length,lantern.bytes);assert.equal(sha256(lanternBytes),lantern.sha256);
  await exact(lantern.uri,/^model\/gltf-binary\b/i,lanternBytes,/^no-cache$/);
  const mineRock='/models/world-v4/legacy/original-mine-production-rock-r1/rock.glb';
  await exact(mineRock,/^model\/gltf-binary\b/i,source('public'+mineRock),/^no-cache$/);
  const galleryFrame='/models/world-v4/legacy/original-mine-production-rock-r1/gallery-frame.glb';
  const galleryFrameBytes=source('public'+galleryFrame);
  assert.equal(galleryFrameBytes.length,11720);assert.equal(sha256(galleryFrameBytes),'76ecba3ed239009c863232c272bc8a4ccb88aecd1df90443f0a7b3d7df64cd43');
  await exact(galleryFrame,/^model\/gltf-binary\b/i,galleryFrameBytes,/^no-cache$/);
  const upperBase='/models/world-v4/legacy/original-upper-tile-r1/',upper=upperBase+'manifest.json';
  const upperBytes=source('public'+upper),cut=JSON.parse(upperBytes);
  const cutNames=['0.-1.collision.json',...[0,1,2].map(i=>'q1-crater.0.-1.lod'+i+'.glb')];
  assert.deepEqual(cut.dependencies.map(p=>p.uri).sort(),cutNames.map(n=>upperBase+n).sort());
  await exact(upper,/^application\/json\b/i,upperBytes,/^no-cache$/);
  for(const pin of cut.dependencies){
    const resource=source('public'+pin.uri);
    assert.equal(resource.length,pin.bytes,pin.uri);
    assert.equal(sha256(resource),pin.sha256,pin.uri);
    await exact(pin.uri,pin.uri.endsWith('.glb')?/^model\/gltf-binary\b/i:/^application\/json\b/i,resource,/^no-cache$/);
  }
  const shaft='/models/world-v4/legacy/original-return-r1/shaft-headframe.glb';
  await exact(shaft,/^model\/gltf-binary\b/i,source('public'+shaft),/^no-cache$/);
  for(const file of ['camp.glb','support.json']){
    const uri='/models/world-v4/legacy/original-mine-camp-recovery-r1/'+file;
    await exact(uri,file.endsWith('.glb')?/^model\/gltf-binary\b/i:/^application\/json\b/i,source('public'+uri),/^no-cache$/);
  }
  const cosmos=JSON.parse(source('src/client/engine/world/cosmos-runtime-artifacts.generated.json'));
  for(const [pin,leaf,mime] of [[cosmos.wasm,/^cosmos-[a-f0-9]{16}\.wasm$/,/^application\/wasm\b/i],
    [cosmos.worker,/^cosmos-worker-[a-f0-9]{16}\.js$/,/^(?:application|text)\/javascript\b/i]]){
    const base='/models/world-v4/terrain/';
    assert.ok(pin.uri.startsWith(base)&&leaf.test(pin.uri.slice(base.length))&&pin.uri.includes(pin.sha256.slice(0,16)), 'expected exact content-addressed original Cosmos asset');
    const bytes=source('public'+pin.uri);
    assert.equal(bytes.length,pin.bytes,pin.uri);assert.equal(sha256(bytes),pin.sha256,pin.uri);
    await exact(pin.uri,mime,bytes,/^no-cache$/);
  }
  const workfaceFiles=[['original-first-mine-workface-r1','original-workface-1'],['original-mine-waterline-r1','original-waterline']].flatMap(([dir,ore])=>
    ['support.json','props.glb',...[0,1,2,3,'core'].map(i=>ore+'-'+i+'.glb')].map(file=>'/models/world-v4/legacy/'+dir+'/'+file));
  workfaceFiles.push(...['snake','skeleton-miner','zombie-miner','snow-clump'].flatMap(name=>['json','glb'].map(ext=>'/models/world-v4/legacy/original-mine-encounter-r1/'+name+'.'+ext)));
  workfaceFiles.push(...['snow-sites.glb','mine-winch.glb'].map(f=>'/models/world-v4/legacy/original-mine-encounter-r1/'+f));
  workfaceFiles.push(...['lower','middle','upper'].map(f=>'/models/world-v4/weiyang/original-ring-v1/'+f+'.glb'));
  const roomsPin=JSON.parse(source('src/shared/original-weiyang-rooms-pin.json'));
  const roomsBytes=source('public'+roomsPin.uri);
  assert.equal(roomsBytes.length,roomsPin.bytes);assert.equal(sha256(roomsBytes),roomsPin.sha256);
  const roomManifest=JSON.parse(roomsBytes);assert.equal(roomManifest.assets.length,10);
  workfaceFiles.push(roomsPin.uri);
  for(const pin of roomManifest.assets){const bytes=source('public'+pin.uri);assert.equal(bytes.length,pin.bytes);assert.equal(sha256(bytes),pin.sha256);workfaceFiles.push(pin.uri);}
  workfaceFiles.push(...['turnout','weighing','sorting','bellows','calibration'].map(f=>'/models/world-v4/legacy/original-crater-workshops-r1/'+f+'.json'));
  workfaceFiles.push(...['station.glb','plate.glb','cage.glb','bore.glb','travel-cage.glb','support.json','exit-support-r2.json'].map(f=>'/models/world-v4/legacy/original-second-shaft-arrival-r1/'+f));
  for(const [folder,files] of [
    ['original-crystal-r1',['span.gltf','0.gltf','1.gltf','2.gltf','dynamic.gltf','support.json','mine-gate.gltf']],
    ['original-second-mine-gallery-r1',['gallery.glb','support.json','headroom.json']],
    ['original-river-near-r1',['bank.glb','pump.glb','support.json']],
    ['original-river-far-r1',['bank.glb','support.json']],
    ['original-river-center-r1',['shell.glb','water.glb','support.json']],
    ['original-river-ferry-r1',['ferry.glb']],
    ['original-warrior-city-r1',['span.glb','0.glb','1.glb','2.glb','3.glb','4.glb','5.glb','forge.glb','support.json']],
    ['original-r30-corridors-r1',['envelope.json','registry.json','minus140-to-minus165.glb','minus140-to-minus165.collider.json','minus165-to-minus190.glb','minus165-to-minus190.collider.json']],
    ['original-palace-r1',['0.glb','1.glb','2.glb','3.glb','dynamic.glb','support.json']]
  ])workfaceFiles.push(...files.map(f=>'/models/world-v4/legacy/'+folder+'/'+f));
  const splitBase='/models/world-v4/legacy/original-crater-workshop-split-r3/';
  const split=JSON.parse(source('public'+splitBase+'manifest.json'));
  workfaceFiles.push(splitBase+'manifest.json',...split.cells.flatMap(c=>c.pins.map(p=>p.uri)));
  const detailBase='/models/world-v4/legacy/original-crater-ground-detail-r1/',detail=JSON.parse(source('public'+detailBase+'manifest.json'));
  assert.equal(detail.cells.length,4);assert.equal(detail.authority,'none');
  for(const p of [detail.texture,...detail.cells.map(c=>c.visual)]){const b=source('public'+p.uri);assert.equal(b.length,p.bytes);assert.equal(sha256(b),p.sha256);}
  workfaceFiles.push(detailBase+'manifest.json',detail.texture.uri,...detail.cells.map(c=>c.visual.uri));
  for(const uri of workfaceFiles){
    await exact(uri,uri.endsWith('.glb')?/^model\/gltf-binary\b/i:uri.endsWith('.gltf')?/^model\/gltf\+json\b/i:uri.endsWith('.png')?/^image\/png\b/i:/^application\/json\b/i,source('public'+uri),/^no-cache$/);
  }
  const tourBase='/models/world-v4/legacy/original-tour-r1/',tourEnvelope=source('public'+tourBase+'envelope.json'),tour=JSON.parse(tourEnvelope);
  await exact(tourBase+'envelope.json',/^application\/json\b/i,tourEnvelope,/^no-cache$/);
  await exact(tour.registryUri,/^application\/json\b/i,source('public'+tour.registryUri),/^no-cache$/);
  for(const pin of tour.resources){
    const bytes=source('public'+pin.uri);assert.equal(bytes.length,pin.bytes);assert.equal(sha256(bytes),pin.sha256);
    await exact(pin.uri,pin.kind==='V'?/^model\/gltf-binary\b/i:/^application\/json\b/i,bytes,/^no-cache$/);
  }
  await exact(tourBase+'route.json',/^application\/json\b/i,source('assets-source/world-v4/legacy/q1/railway/q1-tour-rail.json'),/^no-cache$/);
  const skyBase='/models/world-v4/sky/',skySidecars='assets-source/world-v4/sky/d-p01-closed-runtime-v1/';
  const skyEast=[
    [skyBase+'core-link-r3/east-overpass-lod0.glb','public'+skyBase+'core-link-r3/east-overpass-lod0.glb'],
    [skyBase+'main-island-r2/main-terrain-1--1-lod0.glb','public'+skyBase+'main-island-r2/main-terrain-1--1-lod0.glb'],
    [skyBase+'east-link-exact-r1/bridge.json',skySidecars+'uw.sky.core-link-r3.east-overpass.json'],
    [skyBase+'east-link-exact-r1/east-apron.json',skySidecars+'uw.sky.main-island-r2.main-terrain-1--1.json'],
    ...['main-island-r2/main-terrain-1-0-lod0.glb','functional-islands-v1/bridge-lod0.glb','residential-island-main-link-v2/terrain-0-0.glb'].map(path=>[skyBase+path,'public'+skyBase+path]),
    [skyBase+'annex-link-exact-r1/main-north.json',skySidecars+'uw.sky.main-island-r2.main-terrain-1-0.json'],
    [skyBase+'annex-link-exact-r1/bridge.json',skySidecars+'uw.sky.annex.bridge64.json'],
    [skyBase+'annex-link-exact-r1/receiving-terrain.json',skySidecars+'uw.sky.annex.terrain-0-0.json']
  ];
  for(const [uri,file] of skyEast){
    await exact(uri,uri.endsWith('.glb')?/^model\/gltf-binary\b/i:/^application\/json\b/i,source(file),/^no-cache$/);
  }
  const eastCliff=JSON.parse(source('src/shared/world-v4/original-rear-east-cliff-pins.json'));
  for(const pin of eastCliff.pins){
    const bytes=source('public'+pin.uri);
    assert.equal(bytes.length,pin.bytes,pin.uri);assert.equal(sha256(bytes),pin.sha256,pin.uri);
    await exact(pin.uri,pin.uri.endsWith('.glb')?/^model\/gltf-binary\b/i:/^application\/json\b/i,bytes,/^no-cache$/);
  }
  // X01 mission scene hulls: the client mounts these four through the exact
  // pin route, so the release package must actually serve those bytes.
  const x01=JSON.parse(source('assets-source/world-v4/space/d19-landing-kit/variant.json'));
  const x01Hulls=x01.assetDefinitions.filter(d=>/\.(?:expedition|interceptor|escort|transport-engineering)$/.test(d.assetId));
  assert.equal(x01Hulls.length,4,'four X01 hulls are authored');
  for(const hull of x01Hulls){
    const bytes=source('public'+hull.uri);
    assert.equal(bytes.length,hull.bytes,hull.uri);assert.equal(sha256(bytes),hull.sha256,hull.uri);
    await exact(hull.uri,/^model\/gltf-binary\b/i,bytes,/^no-cache$/);
    x01Checks++;
  }
  // Downloadable frozen GA21 V/S files do not grant a portal or player authority.
  const expeditionBase='src/shared/world-v4/space/';
  const redLanding=JSON.parse(source(expeditionBase+'original-expedition-red-landing-pins.json'));
  const ga21Sites=JSON.parse(source(expeditionBase+'original-ga21-expedition-pins.json'));
  assert.deepEqual(Object.keys(ga21Sites).sort(),['alien-red-quarry','alien-signal-observatory','alien-signal-relay']);
  const expeditionSites=[['red-landing',redLanding],...Object.entries(ga21Sites).map(([domain,site])=>[domain.slice('alien-'.length),site.pins])];
  const expeditionRows=[
    ['terrain','terrain.glb',/^model\/gltf-binary\b/i],
    ['art','art.glb',/^model\/gltf-binary\b/i],
    ['heights','heights.bin',/^application\/octet-stream\b/i],
    ['colliders','colliders.json',/^application\/json\b/i],
  ];
  let expeditionChecks=0;
  for(const [site,pins] of expeditionSites){
    assert.deepEqual(Object.keys(pins).sort(),expeditionRows.map(([name])=>name).sort(),site+' original V/S pins');
    for(const [name,leaf,mime] of expeditionRows){
      const pin=pins[name];
      assert.equal(pin.uri,'/models/world-v4/legacy/original-expedition-r1/'+site+'-'+leaf);
      const bytes=source('public'+pin.uri);
      assert.equal(bytes.length,pin.bytes,pin.uri);assert.equal(sha256(bytes),pin.sha256,pin.uri);
      await exact(pin.uri+'?v='+pin.sha256,mime,bytes,/^no-cache$/);
      expeditionChecks++;
    }
  }
  const banner=JSON.parse(source('src/shared/original-tavern-street-banner-pin.json'));
  const flagModel=source('public'+banner.visual.uri),flagAtlas=source('assets-source/world-v4/legacy'+banner.atlas.uri.slice('/vertical-slice'.length));
  for(const [pin,bytes,mime] of [[banner.visual,flagModel,/^model\/gltf\+json\b/i],[banner.atlas,flagAtlas,/^image\/png\b/i]]){
    assert.equal(bytes.length,pin.bytes);assert.equal(sha256(bytes),pin.sha256);
    await exact(pin.uri,mime,bytes,/^no-cache$/);registrationChecks++;
  }
  const gardens=JSON.parse(source('src/shared/world-v4/space/original-garden-expedition-pins.json'));
  for(const site of Object.values(gardens))for(const pin of Object.values(site.pins)){
    const bytes=source('public'+pin.uri);assert.equal(bytes.length,pin.bytes);assert.equal(sha256(bytes),pin.sha256);
    const mime=pin.uri.endsWith('.glb')?/^model\/gltf-binary\b/i:pin.uri.endsWith('.bin')?/^application\/octet-stream\b/i:/^application\/json\b/i;
    await exact(pin.uri,mime,bytes,/^no-cache$/);expeditionChecks++;
  }
  const obstacle=JSON.parse(source('src/shared/original-town-obstacles-pin.json'));
  const obstacleBytes=source('public'+obstacle.uri);
  assert.equal(obstacleBytes.length,obstacle.bytes);assert.equal(sha256(obstacleBytes),obstacle.sha256);
  await exact(obstacle.uri,/^application\/json\b/i,obstacleBytes,/^no-cache$/);registrationChecks++;
  const missing=await fetch(new URL('/__uw4_preflight_missing__/'+sha,url),{redirect:'error',signal:AbortSignal.timeout(10000)});
  assert.equal(missing.status,404,'unknown static path must not be a successful SPA shell');
  assert.equal(missing.headers.get('cache-control'),'no-store','missing static path must not be cached');
  await missing.arrayBuffer();
  return {sha,checks:18+registrationChecks+1+upperDockPins.length+forestPins.length+coreChecks+x01Checks+expeditionChecks+eastCliff.pins.length+skyEast.length+tour.resources.length+workfaceFiles.length+cut.dependencies.length+new Set(modules).size+pins.length,coreChecks,scope:'isolated 4.0 entry, HEAD/GET, built modules, canonical registry, cabin, return shaft, original workface and Cosmos bytes, and cache policy; not gameplay or deployment'};
}
if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  const root=fileURLToPath(new URL('../',import.meta.url));
  // In the smoke image compare with its packaged closure. Outside it, use the independent Git tree.
  const preview=process.argv.includes('--preview');
  const image=process.argv[2]==='--image'&&(process.argv.length===3||process.argv.length===4&&preview);
  if(preview){assert.ok(image&&process.env.UW4_MOUNTED_RELEASE==='on','preview requires the mounted isolated image');assert.equal(process.env.UW4_PREVIEW_GUEST_COOKIE,'on');assert.equal(process.env.PRESENCE_SECURE_GUEST_COOKIE,'on');}
  const [base,dist,sha]=image ? ['http://127.0.0.1:'+process.env.PRESENCE_PORT,process.env.PRESENCE_LOCAL_WEB_DIR,process.env.JA02_TAG] : process.argv.slice(2);
  const result=await verifyV4Package(base,dist,sha,p=>image ? readFileSync(resolve(root,p)) : execFileSync('git',['show',sha+':'+p],{cwd:root,maxBuffer:32*1024*1024}),image&&process.env.UW4_MOUNTED_RELEASE==='on',preview?true:undefined);
  console.log(JSON.stringify(result));
}
