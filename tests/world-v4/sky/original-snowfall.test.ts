import assert from 'node:assert/strict';
import {test} from 'node:test';
import {originalSnowBase,originalSnowBuffers,originalSnowCapacity,originalSnowDrawCount,originalSnowShader} from '../../../src/client/engine/world/original-town-falling-snow';

test('original snowfall has deterministic seeds, a single bounded draw range and both native shaders',()=>{
 const {seeds,shape,offsets,indices}=originalSnowBuffers();
 assert.equal(indices.length,originalSnowCapacity*6);
 assert.equal(indices.at(-1),originalSnowCapacity*4-1);
 assert.equal(offsets.length,originalSnowCapacity*8);
 let a=352811;a=(Math.imul(a,1664525)+1013904223)>>>0;
 assert.equal(seeds[0],Math.fround(a/4294967296));
 assert.deepEqual(seeds.slice(0,3),seeds.slice(9,12));
 assert.equal(shape[0],0);assert.equal(shape[530*16],1);
 assert.equal(shape[originalSnowBase*16+3],0);
 assert.equal(originalSnowDrawCount(1,1),originalSnowBase);
 assert.equal(originalSnowDrawCount(4,1),originalSnowCapacity);
 assert.equal(originalSnowDrawCount(4,800/originalSnowCapacity),800);
 const shader=originalSnowShader();
 assert(shader.vertexGLSL.includes('gl_Position'));
 assert(shader.vertexWGSL.includes('uniform.matrix_view*vec4f'));
 assert(shader.fragmentWGSL.includes('smoothstep(.24,.78,radius)'));
});
