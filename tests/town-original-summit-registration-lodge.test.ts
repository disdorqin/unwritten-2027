
import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createMainSummitRegistrationLandmarks} from '../tools/voxel-tavern/town-blockout/main-summit-registration';
import {originalSummitRegistration,originalSummitRegistrationBlocks} from '../src/shared/original-summit-registration-pin';

test('the summit lodge preserves original pieces, door opening and exact mounted bodies',()=>{
 const source=createMainSummitRegistrationLandmarks().summit,actual=originalSummitRegistration;
 assert.equal(source.parts.length,58);assert.equal(actual.parts,source.parts.length);
 assert.deepEqual(actual.boxes,source.colliders.map(({min,max})=>[min[0]+300,min[1],min[2]-676,max[0]+300,max[1],max[2]-676]));
 const b=readFileSync('public'+actual.uri),j=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12))) as {meshes:Array<{primitives:Array<{indices:number}>}>;accessors:Array<{count:number}>};
 assert.equal(b.length,actual.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),actual.sha256);
 const tri=j.meshes.reduce((n,m)=>n+m.primitives.reduce((k,p)=>k+j.accessors[p.indices]!.count/3,0),0);
 assert.equal(tri,58*12);
 for(const p of source.routes.fromCable){
  assert.equal(originalSummitRegistrationBlocks(p.east+300,p.north+676,p.height,.27,1.8),false);
 }
 assert.equal(originalSummitRegistrationBlocks(356,1693,800,.27,1.8),true);
});
