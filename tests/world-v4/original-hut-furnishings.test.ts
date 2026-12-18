import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import test from 'node:test';
import pin from '../../src/shared/original-hut-furnishings-pin.json';
test('the reviewed hut asset preserves native furniture, textures and local lamp',()=>{
 const glb=readFileSync('public'+pin.uri);
 assert.equal(glb.length,pin.bytes);
 assert.equal(createHash('sha256').update(glb).digest('hex'),pin.sha256);
 const json=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)).toString());
 const nodes=new Map<string,{name:string;translation?:number[]}>(json.nodes.map((n:{name:string;translation?:number[]})=>[n.name,n] as const));
 assert.deepEqual(nodes.get('original-summit-hut-furnishings')?.translation,[-62.5,-800,1014]);
 for(const name of ['hut-bed-frame','stove-firebox','summit-logbook-pages','survey-station-m7-face','hut-interior-lamp'])assert(nodes.has(name));
 assert.equal(json.textures.length,2);
 assert(json.extensionsUsed.includes('KHR_lights_punctual'));
 assert(json.extensionsUsed.includes('KHR_materials_unlit'));
});
