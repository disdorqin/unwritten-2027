import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createCraterWorkshopView} from '../src/presence/crater-workshop-view.js';
test('server foot and accepted sequence own the view; stale, relog and motion invalidate it',()=>{
 let now=800;const a={at:800,domain:'west',sequence:65535,yaw:2,grounded:true,eyeHeight:1.56,foot:{east:-60,north:152,height:10.7}};
 const v=createCraterWorkshopView(()=>now,()=>a);assert.equal(v.record(10,0,0),false);assert.equal(v.record(65535,0,Infinity),false);
 assert.equal(v.record(65535,-2,.3),false);assert.equal(v.record(65535,2,.3),true);assert.equal(v.read()?.pose.height,10.7);a.foot.height+=.1;assert.equal(v.read(),undefined);a.sequence=0;
 assert.equal(v.record(0,2,.3),true);now=1801;assert.equal(v.read(),undefined);now=850;a.domain='town';assert.equal(v.read(),undefined);
 a.domain='west';a.grounded=false;assert.equal(v.record(0,0,0),false);a.grounded=true;v.clear();assert.equal(v.read(),undefined);
});
