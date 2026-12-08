import assert from 'node:assert/strict';
import test from 'node:test';
import {parseCollisionSidecar,toSupportColliders} from '../../src/client/engine/physics/collision-sidecar';
test('THREE flat treads validate in Y-up and never accept vertical walls as walkable S',()=>{
 const raw={schemaVersion:2,assetId:'tread',source:'test',frame:{space:'instance-local',axes:'THREE'},floors:[],colliders:[],surfaces:[{id:'flat',vertices:[[0,3,0],[1,3,0],[0,3,-1]],triangles:[[0,1,2]]}]};
 const result=toSupportColliders(parseCollisionSidecar(raw,'tread'),'i',{position:[300,676,0],rotation:[0,0,0,1],scale:[1,1,1]},{domainId:'summit'});
 assert.equal(result.walkableSurfaceCount,1);
 assert.equal(result.surfaces[0].sample(300.25,676.25)?.heightH,3);
 const wall=structuredClone(raw);wall.surfaces[0].vertices=[[0,0,0],[1,0,0],[0,1,0]];
 assert.throws(()=>parseCollisionSidecar(wall,'tread'),/no non-degenerate/);
 assert.throws(()=>parseCollisionSidecar({...raw,frame:{space:'instance-local',axes:'ENH'}},'tread'),/no non-degenerate/);
});
