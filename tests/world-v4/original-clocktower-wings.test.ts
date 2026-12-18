import test from 'node:test';
import assert from 'node:assert/strict';
import type {Entity} from 'playcanvas';
import {createOriginalClocktowerWings} from '../../src/client/engine/world/original-clocktower-wings';
import {clocktowerWingVisibility} from '../../src/shared/clocktower-wing-visibility';
test('original thresholds preserve the exact candidate side-camera and interior behavior',()=>{
 assert.deepEqual(clocktowerWingVisibility(-28,-7,2.5),{west:false,east:false});
 assert.deepEqual(clocktowerWingVisibility(28,-7,2.5),{west:false,east:false});
 assert.deepEqual(clocktowerWingVisibility(-22,-7,2.5),{west:true,east:false});
 assert.deepEqual(clocktowerWingVisibility(22,-7,2.5),{west:false,east:true});
 assert.deepEqual(clocktowerWingVisibility(4,0,22.9),{west:true,east:true});
 for(const [n,h] of [[19,0],[-19,0],[0,23]])assert.deepEqual(clocktowerWingVisibility(0,n,h),{west:false,east:false});
});
test('PlayCanvas toggles only the authored interiors and restores on release',()=>{
 const west={enabled:true},east={enabled:false},shell={enabled:true};
 const byName=new Map([['Clocktower · west exhibition',west],['Clocktower · east stair and overlook',east],['shell',shell]]);
 const tower={findByName:(name:string)=>byName.get(name),getPosition:()=>({x:226,y:12,z:-223})} as unknown as Entity;
 const view=createOriginalClocktowerWings();view.attach(tower);view.update({x:254,y:14.5,z:-216});
 assert.deepEqual([shell.enabled,west.enabled,east.enabled],[true,false,false]);
 view.update({x:243,y:14,z:-223});assert.deepEqual([shell.enabled,west.enabled,east.enabled],[true,false,true]);
 view.dispose();assert.deepEqual([shell.enabled,west.enabled,east.enabled],[true,true,false]);
});
