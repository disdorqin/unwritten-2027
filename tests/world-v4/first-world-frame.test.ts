import test from 'node:test';
import assert from 'node:assert/strict';
import {Entity} from 'playcanvas';
import {activeGameplayLink,confirmedCabinView,firstWorldFrame,mayRevealStartupFrame} from '../../src/client/engine/rendering/first-world-frame';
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
