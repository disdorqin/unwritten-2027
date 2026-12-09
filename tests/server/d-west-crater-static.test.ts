import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createWestCraterStatic,isWestCraterUri} from '../../src/server/west-crater-static';
import {loadOriginalWestCraterWalk,westCrossing} from '../../src/client/engine/world/original-west-crater-walk';
test('all 205 exact ordinary west package resources, no donor S or arbitrary URI',async()=>{
 const h=await createWestCraterStatic('public/models');
 const root='/models/world-v4/legacy/',envelope=root+'c/crater-r1/envelope.json',manifest=root+'original-town-west-seam-r1/manifest.json';
 const e=JSON.parse((await h.read(envelope))!.bytes.toString()),m=JSON.parse((await h.read(manifest))!.bytes.toString());
 const pins=[...e.resources,{uri:e.registryUri,sha256:e.registrySha256,bytes:e.registryBytes},m.visual,m.collision];
 assert.equal(h.size,205);assert.equal(pins.length,203);
 let bytes=0;
 for(const p of pins){const r=await h.read(p.uri);assert(r,p.uri);assert.equal(r.bytes.length,p.bytes);assert.equal(createHash('sha256').update(r.bytes).digest('hex'),p.sha256);assert.equal(r.etag,'"'+p.sha256+'"');bytes+=r.bytes.length;}
 for(const uri of [root+'q1/crater/q1-crater.registry.json',root+'q1/crater/q1-crater.0.0.collision.json',root+'c/crater-r1/../envelope.json',root+'original-town-west-seam-r1/unknown.gltf']){assert(isWestCraterUri(uri));assert.equal(await h.read(uri),undefined);}
 const selected=await loadOriginalWestCraterWalk({fetchBytes:async u=>Uint8Array.from((await h.read(u.split('?')[0]))!.bytes).buffer});
 assert.equal(selected.registry.chunks.filter(c=>c.domainId==='west').length,50);
 assert.equal(selected.registry.chunks.filter(c=>c.domainId==='town').length,1);
 assert.equal(selected.registry.chunks.some(c=>c.domainId==='crater'),false);
 assert.equal(e.entryAllowed,false);assert.equal(e.authority,'none');
 assert.deepEqual(westCrossing('town',{east:.1,north:159,height:10.77},{east:-.1,north:159}),{point:{east:0,north:159,height:10.77},target:'west'});
 assert.equal(westCrossing('town',{east:.1,north:300,height:10},{east:-.1,north:300}),undefined);
 console.log('D_WEST_PIN_CLOSURE '+JSON.stringify({pins:h.size,verifiedBytes:bytes,westChunks:50,townSeam:1,authority:'original only'}));
});
