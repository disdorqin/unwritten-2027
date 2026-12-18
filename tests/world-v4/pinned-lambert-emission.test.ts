import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {pinnedLambertEmission} from '../../src/client/engine/assets/pinned-lambert-emission';

type Raw=Parameters<typeof pinnedLambertEmission>[2];
function glb(path:string){
 const b=readFileSync('assets-source/world-v4/legacy/'+path);
 assert.equal(b.toString('ascii',0,4),'glTF');assert.equal(b.readUInt32LE(8),b.length);
 const doc=JSON.parse(b.subarray(20,20+b.readUInt32LE(12)).toString()) as {
  scene?:number;scenes:{nodes:number[]}[];nodes:{mesh?:number;name?:string;children?:number[]}[];
  meshes:{primitives:{material?:number}[]}[];materials:Raw[]};
 const uses=new Map<number,Set<string>>(), visited=new Set<number>();
 function walk(i:number){
  if(visited.has(i))return;visited.add(i);const n=doc.nodes[i]!;
  for(const p of n.mesh===undefined?[]:doc.meshes[n.mesh]!.primitives){
   if(p.material===undefined)continue;
   const names=uses.get(p.material)??new Set<string>();names.add(n.name??'');uses.set(p.material,names);
  }
  for(const child of n.children??[])walk(child);
 }
 for(const i of doc.scenes[doc.scene??0]!.nodes)walk(i);
 return {hash:createHash('sha256').update(b).digest('hex'),materials:doc.materials,uses};
}

test('only reviewed active wood and glasshouse Lambert slots recover the old emission scale',()=>{
 const tavern=glb('runtime/Scene_tavern-local.glb'),glass=glb('glb/town-walk-subtrees/glasshouse-226.glb');
 const selected=(a:typeof tavern)=>a.materials.flatMap((m,i)=>pinnedLambertEmission(a.hash,i,m)?[i]:[]);
 assert.deepEqual(selected(tavern),[9,10,15,33,40,41]);
 assert.deepEqual(selected(glass),[136]);
 for(const i of selected(tavern)){
  const rule=pinnedLambertEmission(tavern.hash,i,tavern.materials[i]!)!;
  assert.equal(rule.strength,.12);
  assert.deepEqual([...tavern.uses.get(i)!],[rule.sourceNode]);
 }
 assert(glass.uses.has(136));
 assert.equal(pinnedLambertEmission(glass.hash,136,glass.materials[136]!)?.strength,.35);
 assert.deepEqual([...tavern.uses.get(57)!],['可开启窗扇']);
 assert.equal(pinnedLambertEmission(tavern.hash,57,tavern.materials[57]!),undefined);
 assert.equal(pinnedLambertEmission(glass.hash,9,tavern.materials[9]!),undefined);
 assert.equal(pinnedLambertEmission(tavern.hash,11,tavern.materials[9]!),undefined);
 const reviewed=tavern.materials[9]!;
 assert.equal(pinnedLambertEmission(tavern.hash,9,{...reviewed,extensions:{KHR_materials_unlit:{}}}),undefined);
 assert.equal(pinnedLambertEmission(tavern.hash,9,{...reviewed,extensions:{KHR_materials_emissive_strength:{emissiveStrength:1.2}}}),undefined);
 assert.equal(pinnedLambertEmission(tavern.hash,9,{...reviewed,emissiveFactor:[1,1,1]}),undefined);
});
