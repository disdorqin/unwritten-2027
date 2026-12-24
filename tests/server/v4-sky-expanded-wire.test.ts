import assert from 'node:assert/strict';
import {test} from 'node:test';
import {defaultPresenceWorldDomains, worldFootToPresenceLocal, presenceLocalFootToWorld,validatePresenceWorldDomains} from '../../src/presence/world-domain-registry';
import {toSkyCityPresencePose,fromSkyCityPresencePose} from '../../src/shared/sky-city-presence-domain';
test('unified 4.0 sky wire includes legacy core and full new craft/ecology islands',()=>{
 const sky=validatePresenceWorldDomains(defaultPresenceWorldDomains).get('sky')!;
 for(const [east,north,height] of [[-320,-270,750],[0,0,750],[-14,-250,796],[211.92,96.39,750],[319.82,63.99,750],[349.4455,63.9866,750],[448.27,128.27,750],[256.27,320.27,750]]){
  const p={east,north,height};const wire=worldFootToPresenceLocal(sky,p)!;assert.ok(wire,JSON.stringify(p));
  const values=Object.values(wire).map(v=>Math.round(v*100));assert(values.every(v=>v>=0&&v<=65535));
  const decoded=presenceLocalFootToWorld(sky,{east:values[0]!/100,north:values[1]!/100,height:values[2]!/100})!;
  assert(Math.abs(decoded.east-east)<=.006251&&Math.abs(decoded.north-north)<=.005001&&Math.abs(decoded.height-height)<=.005001);
 }
 for(const p of [{east:451,north:64,height:750},{east:128,north:323,height:750},{east:-321,north:0,height:750}])assert.equal(worldFootToPresenceLocal(sky,p),undefined);
 const p={east:-14,north:-250,height:796};
 assert.deepEqual(toSkyCityPresencePose(p),{east:306,north:20,height:46});
 assert.deepEqual(fromSkyCityPresencePose({east:306,north:20,height:46}),p);
});
