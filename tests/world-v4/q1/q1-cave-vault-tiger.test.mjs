import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { Euler,Matrix4,Quaternion,Vector3 } from 'three';
import { tsImport } from 'tsx/esm/api';
import { glbDocument } from '../../../tools/asset-pipeline/export-legacy/q1/q1-resource-closure.mjs';

const read=path=>readFileSync(new URL('../../../'+path,import.meta.url));
const report=JSON.parse(read('assets-source/world-v4/legacy/q1/q1-cave-vault-tiger.json'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const native=file=>tsImport('../../../tools/voxel-tavern/town-blockout/'+file,import.meta.url);
const {projectMirrorTigerCue}=await tsImport('../../../src/client/world-v4/legacy/q1/mirror-tiger-cue.ts',import.meta.url);
const {resolveMirrorTigerCue}=await native('mirror-lake-tiger-cue.ts');
const {createMirrorLakeSculptureIsland}=await native('mirror-lake-sculpture-island.ts');
const {createTerrainGrid}=await native('terrain.ts');
const {isMirrorLakeIce}=await tsImport('../../../src/shared/mirror-lake.ts',import.meta.url);

test('four registered cave domains reuse one byte-identical CC0-derived prototype and retain their measured placement matrices',()=>{
  assert.equal(report.mountAllowed,false);
  assert.equal(report.licenses.cave.id,'CC0-1.0');
  assert.match(read(report.licenses.cave.path).toString(),/Creative Commons Zero/);
  for(const ref of report.inputs)assert.equal(hash(read(ref.path)),ref.sha256);
  for(const ref of [...report.sources,...Object.values(report.licenses)])assert.equal(hash(read(ref.path).toString('utf8').replaceAll('\r\n','\n')),ref.sha256LF);
  const {placements,status}=report.cave;
  assert.equal(status.mountedLayers.length,4);
  assert.equal(status.visualMeshCount,96);
  assert.equal(placements.length,24);
  assert.equal(new Set(placements.map(p=>p.domainId)).size,4);
  assert.equal(new Set(placements.map(p=>p.spaceId)).size,24);
  assert.equal(new Set(placements.map(p=>p.prototype)).size,1);
  assert(placements.every(p=>report.assets[p.prototype].licenses.includes('cave') && p.localMatrix.length===16 &&
    p.worldMatrix.length===16 && [...p.worldMatrix,...p.localMatrix].every(Number.isFinite)));
  for(const asset of Object.values(report.assets)){
    const bytes=read(asset.file), doc=glbDocument(bytes);
    assert.equal(hash(bytes),asset.sha256);
    assert.equal(bytes.length,asset.bytes);
    assert.equal(doc.images?.length??0,asset.embeddedImages);
  }
});

test('vault blind and chamber form a reversible original state pair; navigation core is available only while open',()=>{
  const {closed,opened,reclosed}=report.vault;
  assert.deepEqual(closed,{blindVisible:true,interiorVisible:false,socket:null});assert.deepEqual(reclosed,closed);
  assert.equal(opened.blindVisible,false);assert.equal(opened.interiorVisible,true);
  assert.equal(opened.socket.id,'vault/navigation-core');
  assert(opened.socket.foot.height< -180 && opened.socket.aim.height>opened.socket.foot.height);
  const blind=glbDocument(read(report.assets['vault-blind-closed'].file));
  const interior=glbDocument(read(report.assets['vault-interior-open'].file));
  assert(blind.nodes.some(n=>n.name==='palace-vault-blind-backing'));
  assert(interior.nodes.some(n=>n.name==='vault/navigation-core'));
  assert(interior.nodes.some(n=>n.name==='vault-core-chamber-sealed-back'));
  assert.deepEqual(report.assets['vault-blind-closed'].parentMatrix,report.assets['vault-interior-open'].parentMatrix);
});

test('native tiger accepted states and time-based transforms match the island, with physical geometry unaffected',()=>{
  const grid=createTerrainGrid();
  const island=createMirrorLakeSculptureIsland((e,n)=>isMirrorLakeIce(e,n)?grid.heightAt(e,n):undefined);
  assert(island);
  const site={id:'tiger',available:true,preparationKind:'orbit',prepared:3,steps:3};
  const snapshot=(phase,patch={})=>({domainId:'town',stones:[{id:'tiger',phase}],sites:[{...site,...patch}]});
  const {circle,stand}=report.tiger;
  assert(island.onWalkingSurface(stand.east,stand.north,stand.height));
  const floors=JSON.stringify(island.group.userData.floors),colliders=JSON.stringify(island.group.userData.colliders);
  try {
    for(const [state,night,now] of [[undefined,false,0],[snapshot('origin',{prepared:2}),true,1],[snapshot('origin'),false,0],
      [snapshot('origin'),true,306],[snapshot('ring'),true,400],[snapshot('ring'),false,500]]) {
      const cue=resolveMirrorTigerCue(state,night), projection=projectMirrorTigerCue(state,night,stand,circle,now);
      island.updateTigerCue(cue,now);
      const instanced=island.group.getObjectByName('mirror-tiger-visual-cue');
      assert.equal(projection.length,instanced?.visible?instanced.count:0);
      projection.forEach((record,i)=>{
        const m=new Matrix4();instanced.getMatrixAt(i,m);
        const expected=new Matrix4().compose(new Vector3(...record.position),new Quaternion().setFromEuler(new Euler(0,0,record.rotationZ)),new Vector3(...record.scale));
        expected.elements.forEach((v,k)=>assert(Math.abs(v-m.elements[k])<1e-6));
      });
    }
    for(const foot of [{east:circle.east+35,north:circle.north},{east:NaN,north:circle.north}])
      assert.deepEqual(projectMirrorTigerCue(snapshot('ring'),true,foot,circle,10),[]);
    assert.equal(JSON.stringify(island.group.userData.floors),floors);
    assert.equal(JSON.stringify(island.group.userData.colliders),colliders);
  } finally{island.dispose();}
});
