import test from 'node:test';import assert from 'node:assert/strict';import {readFileSync} from 'node:fs';
import {originalReturnPassengerCameraFoot as foot} from '../../src/client/engine/world/original-return-shaft';
import {EYE_HEIGHT} from '../../src/client/engine/player/walk-sim';
const g=JSON.parse(readFileSync('public/models/world-v4/legacy/original-return-r1/manifest.json','utf8')).geometry;
test('only the accepted matching rider sees original cage travel and action-duration landing in either direction',()=>{
 for(const up of [true,false]){const a=up?g.lower:g.upper,b=up?g.upper:g.lower,from=up?'underground/mine':'west',to=up?'west':'underground/mine',t={kind:'return-shaft',sourceDomain:from,targetDomain:to,sourceRevision:2,tripId:4,elapsedMs:0,travelMs:25000} as const;
 const s={dock:from,domainId:from,domainRevision:2,revision:9,elapsedMs:0,ride:{id:4,fromDomain:from,toDomain:to,departedAt:50,travelMs:25000}} as const;
 assert.equal(foot(g,undefined,s),undefined);assert.equal(foot(g,t,undefined),undefined);assert.equal(foot(g,{...t,tripId:5},s),undefined);assert.equal(foot(g,t,{...s,domainRevision:3}),undefined);assert.equal(foot(g,t,{...s,ride:undefined}),undefined);
 for(const [elapsed,p] of [[0,a],[12500,{east:g.axis.east,north:g.axis.north,height:g.bottom.height+g.span/2}],[25000,b]] as const){const eye=foot(g,{...t,elapsedMs:elapsed},{...s,elapsedMs:elapsed})!;
 assert(Math.hypot(eye.east-p.east,eye.north-p.north,eye.height+EYE_HEIGHT-(p.height+1.65))<1e-8);}}
});
