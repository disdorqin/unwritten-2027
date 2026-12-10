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
