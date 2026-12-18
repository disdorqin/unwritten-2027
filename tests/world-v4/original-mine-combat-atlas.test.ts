import assert from 'node:assert/strict';
import {test} from 'node:test';
import {walkBetweenMineSites} from '../browser/helpers/original-mine-combat-atlas';
const p=(east:number,north:number)=>({east,north,height:-91});
test('encounter route uses the shared fork and preserves true corners',()=>{
 const atlas={west:[p(0,0),p(0,1),p(0,2),p(-1,2),p(-2,2)],north:[p(0,0),p(0,1),p(0,2),p(0,3),p(0,4)]};
 const route=walkBetweenMineSites(atlas,p(-1.8,2.1),'north');
 assert.ok(route);assert.deepEqual(route.join,p(-2,2));assert.deepEqual(route.path,[p(-2,2),p(0,2),p(0,4)]);
 assert.equal(walkBetweenMineSites(atlas,p(-6,9),'north'),undefined);
 assert.equal(walkBetweenMineSites(atlas,p(0,0),'unknown'),undefined);
 assert.equal(walkBetweenMineSites({west:atlas.west,elsewhere:[p(2,0),p(4,0)]},p(-2,2),'elsewhere'),undefined);
});
