import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';
const root=new URL('../../../',import.meta.url);
const read=(path)=>readFileSync(new URL(path,root));
const doc=JSON.parse(read('assets-source/world-v4/legacy/q1/q1-forest-house-slope.json'));

test('forest house 70:229 stays slope-rejected on the current canonical grid',()=>{
 execFileSync(process.execPath,['--import','tsx','tools/asset-pipeline/export-legacy/q1/q1-forest-house-slope.mjs'],{cwd:new URL('../../../',import.meta.url)});
 assert.equal(doc.candidateOnly,true);assert.equal(doc.authority,'none');
 assert.equal(doc.subject.id,'old-town:70:229');
 assert.equal(doc.builderResult.built,false);
 assert.equal(doc.builderResult.rejection.reason,'slope');
 for(const orientation of doc.orientations)assert(orientation.range>doc.currentTerrain.gate.thresholdMetres,orientation.label);
 assert.equal(doc.orientations[0].heights.length,9);
 assert.equal(doc.forestZone.points.length,19);
 assert.equal(doc.forestZone.built+doc.forestZone.rejected,19);
 assert.equal(doc.forestZone.points.find(p=>p.id==='old-town:70:229').status,'rejected');
 assert.match(doc.conflict.resolution,/stays unchanged/);
});
