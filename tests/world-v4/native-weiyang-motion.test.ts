import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createNativeWeiyangMotionEnvelope,shouldPrepareNativeD09} from '../../src/client/engine/network/native-weiyang-motion';
const foot=(north:number,east=256)=>({east,north,height:-6});
test('narrow Weiyang input never leaves .55 m of actual ACK after a long frame/backpressure',()=>{
 const p=createNativeWeiyangMotionEnvelope();
 p.reset('weiyang-hub',7,foot(376.79));
 const a=p.clip('weiyang-hub',7,foot(376.79),foot(408.64))!;
 assert(Math.abs(a.north-377.34)<1e-8);
 const b=p.clip('weiyang-hub',7,foot(a.north),foot(408.64))!;
 assert(Math.abs(b.north-a.north)<1e-8);
 // Acknowledged real wire foot, not latest displayed local pose.
 assert(p.accept('weiyang-hub',7,101,foot(377.34)));
 assert(!p.accept('weiyang-hub',7,100,foot(408.64)));
 assert(!p.accept('weiyang-hub',8,102,foot(408.64)));
 const c=p.clip('weiyang-hub',7,foot(377.34),foot(408.64))!;
 assert(Math.abs(c.north-377.89)<1e-8);
 assert.equal(p.clip('weiyang-hub',7,foot(377.34),foot(377.6)),undefined);
 // Fresh target generation must be seeded by actual server restore/landing.
 p.reset('weiyang-hub',8);
 assert.deepEqual(p.clip('weiyang-hub',8,foot(422),foot(423)),{east:256,north:422});
 p.reset('weiyang-hub',8,foot(422));
 assert.equal(p.clip('weiyang-hub',8,foot(422),foot(422.5)),undefined);
});
test('D09 heavy resource loading waits for sealed outer port; cold restore still stages',()=>{
 assert(!shouldPrepareNativeD09(foot(380),true,'sealed'));
 assert(!shouldPrepareNativeD09(foot(408.64),true,'sealed'));
 assert(!shouldPrepareNativeD09(foot(422),true,'open'));
 assert(!shouldPrepareNativeD09(foot(422),true,'closing'));
 assert(!shouldPrepareNativeD09(foot(422),true,undefined));
 assert(shouldPrepareNativeD09(foot(422),true,'sealed'));
 assert(shouldPrepareNativeD09(foot(432,274),false,undefined));
 assert(!shouldPrepareNativeD09(foot(420),false,undefined));
});
