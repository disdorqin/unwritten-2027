import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createSkyDreamVisitPort} from '../../src/presence/sky-dream-visit-port';

test('resident visit geometry is unreachable outside the original global dream event',()=>{
 const owner={},foot={east:0,north:0,height:750,yaw:0};let open=false,probes=0;
 const visit=createSkyDreamVisitPort({active:()=>open,visit:(_id,_owner,p)=>{probes++;assert.equal(p,foot);return 2;}});
 assert.equal(visit('guest',owner,foot),0);assert.equal(probes,0,'closed story must not query/infer a visit');
 open=true;assert.equal(visit('guest',owner,foot),2);assert.equal(probes,1);
 open=false;assert.equal(visit('guest',owner,foot),0);assert.equal(probes,1,'closed event cannot award from stale geometry');
 const failed=createSkyDreamVisitPort({active:()=>{throw Error('authority unavailable');},visit:()=>{throw Error('must not run');}});
 assert.equal(failed('guest',owner,foot),0);
});
