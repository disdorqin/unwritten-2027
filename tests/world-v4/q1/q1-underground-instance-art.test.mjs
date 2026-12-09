import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Color, Group, Matrix4, Quaternion, Vector3 } from 'three';
import { tsImport } from 'tsx/esm/api';
import { glbDocument } from '../../../tools/asset-pipeline/export-legacy/q1/q1-resource-closure.mjs';

const source='../../../tools/voxel-tavern/town-blockout/';
const native=path=>tsImport(source+path,import.meta.url);
const {projectOreBin,projectDefeatFragments,projectCartWheels}=await tsImport('../../../src/client/world-v4/legacy/q1/underground-instance-art.ts',import.meta.url);
const {mountR30MainlineCargoArt}=await native('town-c-r30-mainline-cargo-art.ts');
const {mountR30CreatureFragments}=await native('town-c-r30-creature-fragments.ts');
const {createUndergroundMineCartModel}=await native('underground-mine-cart-model.ts');
const root=new URL('../../../',import.meta.url);
const read=path=>readFileSync(new URL(path,root));
const record=JSON.parse(read('assets-source/world-v4/legacy/q1/q1-underground-geometry.json'));
const sha=b=>createHash('sha256').update(b).digest('hex');

function close(a,b) {
  assert.equal(a.length,b.length);
  a.forEach((item,i)=>assert(Math.abs(item-b[i])<.00001,'value '+i+': '+item+' != '+b[i]));
}
function compare(mesh,instances) {
  assert.equal(mesh.count,instances.length);
  for(const [i,item] of instances.entries()) {
    const p=item.position,s=item.scale;
    const matrix=new Matrix4().compose(new Vector3(p.x,p.y,p.z),new Quaternion().setFromAxisAngle(new Vector3(0,1,0),item.yaw),new Vector3(s.x,s.y,s.z));
    const actual=new Matrix4(); mesh.getMatrixAt(i,actual);
    close(matrix.elements,actual.elements);
    const rgb=new Color();mesh.getColorAt(i,rgb);
    close(new Color(item.colorSRGB).toArray(),rgb.toArray());
  }
}

test('underground candidate points to native meshes with intact original texture content and source revisions',()=>{
  assert.equal(record.mountAllowed,false);
  assert.equal(record.adapter.sha256LF,sha(read(record.adapter.path).toString('utf8').replaceAll('\r\n','\n')));
  for(const [name,r] of Object.entries(record.assets)) {
    const bytes=read(r.file);
    assert.equal(r.bytes,bytes.length);assert.equal(r.sha256,sha(bytes));
    assert.equal(r.sourceSha256LF,sha(read(r.source).toString('utf8').replaceAll('\r\n','\n')));
    const doc=glbDocument(bytes);
    assert.equal(doc.meshes.length,r.meshCount);
    assert.equal(doc.images?.length??0,r.images);
    assert.equal(r.mountedSource[0],'underground-domain-host');
    if(name==='cart') {
      assert.equal(r.initialVisible,false);
      assert(doc.nodes.some(n=>n.name==='mine-cart-four-rail-wheels'));
      assert(!doc.nodes.some(n=>n.name==='r30-ore-bin-visual'));
    }else assert.equal(r.initialCount,0);
  }
  assert.equal(record.assets.ore.capacity,36);assert.equal(record.assets.fragments.capacity,224);
});

test('ore transforms match every original instance and color for different ores and capacity boundaries',()=>{
  const cargo=mountR30MainlineCargoArt(new Group());
  try {
    for(const state of [undefined,{oreId:'',pieces:1},{oreId:'coal',pieces:0},{oreId:'iron',pieces:1},{oreId:'雪铁',pieces:9},{oreId:'iron',pieces:99}]) {
      cargo.sync(state);compare(cargo.mesh,projectOreBin(state));
    }
  }finally{cargo.dispose();}
});

test('fragment stream matches native burst groups, colors, movement, expiry and simultaneous limit',()=>{
  let now=0;
  const pose={x:1,y:2,z:-3},fx=mountR30CreatureFragments(new Group(),()=>now);
  const species=['snow-clump','skeleton-miner','zombie-miner','rock-snake','crystal-bat'];
  const bursts=Array.from({length:30},(_,i)=>({actorId:'a'+i,species:species[i%5],position:pose,startedMs:0}));
  try {
    for(const b of bursts)fx.burst(b.actorId,b.species,new Vector3(pose.x,pose.y,pose.z));
    for(now of [0,137,849,850,1600]) {fx.sync();compare(fx.mesh,projectDefeatFragments(bursts,now));}
    assert.deepEqual(projectDefeatFragments([],100),[]);
  }finally{fx.dispose();}
});

test('cart wheel pivots and axle markers follow the original rail-distance animation',()=>{
  const cart=createUndergroundMineCartModel();
  try{
    for(const chainage of [0,.25,6.75,120]) {
      cart.setWheelTravel(chainage);
      const a=cart.group.getObjectByName('mine-cart-four-rail-wheels');
      const b=cart.group.getObjectByName('mine-cart-wheel-face-fasteners');
      for(const [i,p] of projectCartWheels(chainage).entries()){
        const m=new Matrix4();
        a.getMatrixAt(i,m);close(m.elements,new Matrix4().makeRotationX(p.roller.rotationX).setPosition(p.roller.x,p.roller.y,p.roller.z).elements);
        b.getMatrixAt(i,m);close(m.elements.slice(12,15),[p.fastener.x,p.fastener.y,p.fastener.z]);
      }
    }
  }finally{cart.dispose();}
});

test('D2 field mounts wind ground but no target when neutral flight never finds a supported landing',()=>{
  const r=record.registration;
  assert.equal(r.windGround.status,'grounded');
  assert.equal(r.neutralTrace.launched,true);
  assert.equal(r.neutralTrace.steps,36000);
  assert(r.neutralTrace.firstOutside && r.neutralTrace.firstOutside.step>0);
  assert.equal(r.neutralTrace.touchdown,null);
  assert.equal(r.mounted,false);assert.equal(r.target,null);assert.equal(record.assets.glide,undefined);
});
