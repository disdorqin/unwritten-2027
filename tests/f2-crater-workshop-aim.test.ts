import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createWorkshopAim, type WorkshopStation} from '../src/shared/crater-workshop-aim';
test('original console ray requires the occupied side, original floor and individual dial',()=>{
 const p=(east:number,north:number,height:number)=>({east,north,height});
 const foot=p(0,1.55,10), site={id:'calibration' as WorkshopStation,center:p(0,0,10),target:p(0,0,11),foot,yaw:Math.PI};
 const {targets,aimControl}=createWorkshopAim([site]); assert.equal(targets.length,3);
 for(const t of targets){const e=t.point.east-foot.east,n=t.point.north-foot.north,heading=Math.atan2(e,n),pitch=Math.atan2(t.point.height-foot.height-1.6,Math.hypot(e,n));
 assert.equal(aimControl(foot,heading,pitch,1.6)?.index,t.index);
 assert.equal(aimControl(foot,heading+Math.PI,pitch,1.6),null);
 assert.equal(aimControl({...foot,height:11},heading,pitch,1.6),null);
 assert.equal(aimControl({...foot,north:-.1},heading,pitch,1.6),null);
 assert.equal(aimControl({...foot,north:6},heading,pitch,1.6),null);}
 assert.equal(aimControl(foot,NaN,0,1.6),null);
});
import {createCraterWorkshopRequest} from '../src/presence/crater-workshop-request';
test('intent derives only from original server viewpoint; stale, wrong-domain and replay reject',()=>{
 const foot={east:0,north:1.55,height:10},target={east:0,north:0,height:11};
 const aim=createWorkshopAim([{id:'weighing',foot,center:{...target,height:10},target,yaw:Math.PI}]);
 const frame={at:1000,revision:'r1',domain:'west',grounded:true,pose:{...foot,heading:Math.PI,pitch:Math.atan2(-.6,1.55),eyeHeight:1.6}};
 let now=2001,calls=0;
 const run=createCraterWorkshopRequest<string>(aim,{now:()=>now,accepted:peer=>peer==='A'?frame:undefined,applyIfCurrent:(_,r,i)=>{assert.equal(i.kind,'weigh-carried-lump');if(r!=='r1'||calls)return false;calls++;return true;}});
 assert.equal(run('A',{revision:'r1'}),false);now=1500;
 frame.domain='town';assert.equal(run('A',{revision:'r1'}),false);frame.domain='west';
 assert.equal(run('B',{revision:'r1'}),false);assert.equal(run('A',{revision:'r0'}),false);
 assert.equal(run('A',{revision:'r1',reverse:true}),false);
 assert.equal(run('A',{revision:'r1'}),true);assert.equal(run('A',{revision:'r1'}),false);assert.equal(calls,1);
});
