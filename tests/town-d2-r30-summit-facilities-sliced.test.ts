import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {test} from 'node:test';
import type {BufferGeometry, Group, Mesh} from 'three';
import {createTownD2R30Assembly} from '../tools/voxel-tavern/town-blockout/town-d2-r30-assembly';
import {
  createTownD2R30SummitFacilities,createTownD2R30SummitFacilitiesAsync,
} from '../tools/voxel-tavern/town-blockout/town-d2-r30-summit-facilities';

function fingerprint(root:Group) {
  const h=createHash('sha256');
  root.traverse(object=>{
    const mesh=object as Mesh&{count?:number;instanceMatrix?:{array:ArrayBufferView}};
    h.update(JSON.stringify([object.name,object.type,object.position.toArray(),object.quaternion.toArray(),object.scale.toArray(),mesh.count]));
    if(!mesh.isMesh)return;
    const g=mesh.geometry as BufferGeometry;
    const hashArray=(a:ArrayBufferView)=>h.update(Buffer.from(a.buffer,a.byteOffset,a.byteLength));
    const index=g.getIndex();
    if(index)hashArray(index.array);
    for(const k of Object.keys(g.attributes).sort()){h.update(k);hashArray(g.getAttribute(k).array);}
    if(mesh.instanceMatrix)hashArray(mesh.instanceMatrix.array);
    if(object.userData.colliders)h.update(JSON.stringify(object.userData.colliders));
  });
  return h.digest('hex');
}

test('sliced summit facilities preserve exact ordered geometry, collision data and authority reports',async()=>{
  const options={includeLegacyMachineRoom:false};
  const sync=createTownD2R30SummitFacilities(options);
  let yields=0;
  const sliced=await createTownD2R30SummitFacilitiesAsync(options,async()=>{yields++;},()=>false);
  try{
    assert.ok(yields>=8);
    assert.deepEqual(sliced.reports(),sync.reports());
    assert.deepEqual(sliced.stats(),sync.stats());
    assert.equal(fingerprint(sliced.group),fingerprint(sync.group));
    sliced.setNight(true);sync.setNight(true);
    assert.equal(sliced.group.userData.night,sync.group.userData.night);
    assert.equal(fingerprint(sliced.group),fingerprint(sync.group));
  }finally{sync.dispose();sliced.dispose();}
});

test('an aborted detached facilities stage never publishes; retry commits once',async()=>{
  const assembly=createTownD2R30Assembly({
    deferDetails:true,includeStrata:false,includeSnowRock:false,includeCloudTerrace:false,includeSummitFacilities:true,
  });
  const name='town-d2-r30-summit-facilities';let cancelled=false;
  try{
    await assert.rejects(assembly.mountSummitFacilitiesAsync(async()=>{
      assert.equal(assembly.group.getObjectByName(name),undefined);
      cancelled=true;
    },()=>cancelled),/cancelled/);
    assert.deepEqual(assembly.pendingDetails(),['summit-facilities']);
    assert.equal(assembly.group.getObjectByName(name),undefined);
    assembly.setNight(true);
    await assembly.mountSummitFacilitiesAsync(async()=>{
      assert.equal(assembly.group.getObjectByName(name),undefined);
    },()=>false);
    const mounted=assembly.group.getObjectByName(name);
    assert.ok(mounted);
    assert.equal(mounted.userData.night,true);
    await assembly.mountSummitFacilitiesAsync(async()=>{assert.fail('completed stage yielded')},()=>false);
    assert.equal(assembly.group.getObjectByName(name),mounted);
    assert.equal(assembly.group.children.filter(x=>x.name===name).length,1);
    assert.deepEqual(assembly.pendingDetails(),[]);
  }finally{assembly.dispose();}
});
