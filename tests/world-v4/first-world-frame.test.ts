import test from 'node:test';
import assert from 'node:assert/strict';
import {Entity} from 'playcanvas';
import {activeGameplayLink,confirmedCabinView,confirmedRailView,firstWorldFrame,mayRevealStartupFrame} from '../../src/client/engine/rendering/first-world-frame';
test('a no-render tick, other domain, HUD, or indexed yet invisible world cannot end the loading screen',()=>{
 const world=new Entity('mounted-town'),child=new Entity('world-mesh'),hud=new Entity('avatar');world.addChild(child);
 const drawn={rendered:true,draws:4},buckets={opaque:[{node:hud}],transparent:[{node:child}]};
 assert.equal(firstWorldFrame(drawn,buckets,[world]),true);
 assert.equal(firstWorldFrame(drawn,{opaque:[{node:world}],transparent:[]},[world]),true);
 for(const frame of [undefined,{rendered:false,draws:4},{draws:4},{rendered:true,draws:0}])assert.equal(firstWorldFrame(frame,buckets,[world]),false);
 for(const roots of [[],[new Entity('other-domain')]])assert.equal(firstWorldFrame(drawn,buckets,roots),false);
 assert.equal(firstWorldFrame(drawn,{opaque:[{node:hud}],transparent:[]},[world]),false);
 assert.equal(firstWorldFrame(drawn,undefined,[world]),false);
});
test('only a matching presentable accepted restored cabin admits the protected view',()=>{
 const ride={rideId:'r',line:2,cabin:1,domain:'summit',domainRevision:4},c={...ride};
 const base={ride,pending:false,recovery:false};
 const ok=(s=base,car:typeof c|undefined=c,d='summit',r=4)=>confirmedCabinView(s,car,d,r);
 assert.equal(ok(),true);
 assert.equal(confirmedCabinView({...base,ride:null},c,'summit',4),false);
 assert.equal(confirmedCabinView(base,undefined,'summit',4),false);
 for(const bad of [{...base,recovery:true},{...base,pending:true}])assert.equal(ok(bad),false);
 for(const bad of [{...c,rideId:'another'},{...c,line:1},{...c,cabin:0}])assert.equal(ok(base,bad),false);
 assert.equal(ok(base,c,'town'),false);assert.equal(ok(base,c,'summit',3),false);
});

test('only live WS and joined POLL permit recovery, neither grants a cabin',()=>{
 for(const s of ['connected','polling']) {assert.equal(activeGameplayLink(s),true);assert.equal(confirmedCabinView({ride:null,pending:false,recovery:false},undefined,'town',0),false);}
 for(const s of ['idle','connecting','reconnecting','closed','error','disconnected'])assert.equal(activeGameplayLink(s),false);
});


test('an authenticated mounted camp prompt can appear without authorizing walking',()=>{
 assert.equal(mayRevealStartupFrame(false,true,true,true,false),true);
 assert.equal(mayRevealStartupFrame(false,true,false,true,false),true);
 assert.equal(mayRevealStartupFrame(false,false,true,true,false),false);
 assert.equal(mayRevealStartupFrame(false,false,true,true,true),false);
 assert.equal(mayRevealStartupFrame(false,false,true,false,false),false);
 assert.equal(mayRevealStartupFrame(false,false,true,false,true),true);
});

test('central first view awaits all original street shards and skyline, not just one visible root',async()=>{
 const {originalPlazaStartupChunks,missingOriginalPlazaStartupChunks}=await import('../../src/client/engine/rendering/first-world-frame');
 const {readFileSync}=await import('node:fs');
 const real=JSON.parse(readFileSync('assets-source/world-v4/legacy/legacy-world.registry.json','utf8'));
 const ids=originalPlazaStartupChunks(real.chunks);
 assert(ids.includes('town-street')&&ids.includes('town-street-memorial-184')&&ids.includes('town-street-lighthouse-242')&&ids.includes('town-core-tavern-captured')&&ids.includes('town-skyline'));
 assert.equal(ids.length,16);
 const p={east:223,north:180},mounted=new Set(['town-street','town-core-tavern-captured']);
 const missing=missingOriginalPlazaStartupChunks(ids,'town',p,false,id=>mounted.has(id));
 assert(missing.includes('town-street-memorial-184')&&missing.includes('town-skyline'));
 assert.equal(missing.length,ids.length-2);
 assert.deepEqual(missingOriginalPlazaStartupChunks(ids,'town',p,false,()=>true),[]);
 assert.deepEqual(missingOriginalPlazaStartupChunks(ids,'town',p,true,()=>false),[]);
 assert.deepEqual(missingOriginalPlazaStartupChunks(ids,'town',{east:400,north:450},false,()=>false),[]);
 assert.deepEqual(missingOriginalPlazaStartupChunks(ids,'summit',p,false,()=>false),[]);
});

test('preserve original outdoor horizon in both mountain domains, without changing new worlds',async()=>{
 const {originalOutdoorFarClip}=await import('../../src/client/engine/rendering/first-world-frame');
 for(const d of ['town','west','mountain','summit'])assert.equal(originalOutdoorFarClip(true,d,1000),2400);
 for(const d of ['sky','underground/mine','weiyang-hub','space'])assert.equal(originalOutdoorFarClip(true,d,1000),1000);
 assert.equal(originalOutdoorFarClip(false,'town',1000),1000);
});

test('front detail gate retains the five closest tiles and original real visible peaks',async()=>{
 const {originalPlazaFrontChunks,originalPlazaStartupActive}=await import('../../src/client/engine/rendering/first-world-frame');
 const {readFileSync}=await import('node:fs');
 const real=JSON.parse(readFileSync('public/models/world-v4/legacy/original-front-ridge-connector-r2/review.json','utf8'));
 const owners=real.tiles.filter((t:any)=>t.scope.south<=650).map((t:any)=>({id:'front-r2/town/'+t.id,scope:t.scope,maxHeight:t.bounds.max[2]}));
 const p={east:223,north:180};const ids=originalPlazaFrontChunks(owners,p);
 assert.deepEqual(ids.slice(0,5).map(x=>x.replace('front-r2/town/','')),['d-r30-ridge-192-334','d-r30-ridge-128-334','d-r30-ridge-256-334','d-r30-ridge-64-334','d-r30-ridge-320-334']);
 // Rendered old-town landmark peaks, not just the low N334 foothills.
 for(const tile of ['d-r30-ridge-128-526','d-r30-ridge-256-526','d-r30-ridge-320-590','d-r30-ridge-384-526','d-r30-ridge-448-590'])
  assert(ids.includes('front-r2/town/'+tile),tile);
 assert(ids.length>5&&ids.length<=27);assert.equal(new Set(ids).size,ids.length);
 const lodBytes=real.tiles.filter((t:any)=>ids.includes('front-r2/town/'+t.id)).reduce((n:number,t:any)=>n+t.lods[t.scope.south<500?1:2].bytes,0);
 assert(lodBytes<1_200_000,'bounded original low/mid detail inputs');
  assert(originalPlazaStartupActive('town',p,false));assert(!originalPlazaStartupActive('town',p,true));
 assert(!originalPlazaStartupActive('mountain',p,false));
 assert.deepEqual(originalPlazaFrontChunks(owners,{east:223,north:0}),[]);
});

test('hide only wasted passive-plaza renders and clear the recovered timeout notice',async()=>{
 const {holdPassivePlazaDraws,clearRecoveredWorldWait,originalWorldWaitNotice}=await import('../../src/client/engine/rendering/first-world-frame');
 assert(holdPassivePlazaDraws(true,true,false,true));
 assert(!holdPassivePlazaDraws(true,true,true,true));
 assert(!holdPassivePlazaDraws(true,false,false,true));
 assert(!holdPassivePlazaDraws(false,true,false,true));
 assert(!holdPassivePlazaDraws(true,true,false,false));
 assert.deepEqual(clearRecoveredWorldWait(['联机','原建筑加载错误',originalWorldWaitNotice,'天气变化']),['联机','原建筑加载错误','天气变化']);
});

test('a restored railway ticket releases only after the authoritative seat and leased original art',()=>{
 const ticket={rideId:'12877707dd3c5afe458a4bddd8bd6227'};
 assert.equal(confirmedRailView('town',true,ticket,true,true),true);
 for(const args of [['mountain',true,ticket,true,true],['town',false,ticket,true,true],['town',true,undefined,true,true],['town',true,ticket,false,true],['town',true,ticket,true,false],['town',true,{rideId:'fake'},true,true]] as const)
  assert.equal(confirmedRailView(args[0],args[1],args[2],args[3],args[4]),false);
 assert.equal(mayRevealStartupFrame(true,false,true,true,false),true);
});
