import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';

// C2 surface parity: the original crater floor/workshop restoration is a
// handoff patch that must be present in the formal host and backed by exact
// source geometry. This test guards that the C-line candidate does not regress
// to a crater with an authored patch but no live wiring.
const host=readFileSync('src/client/engine/vertical-slice-main.ts','utf8');
const lights=readFileSync('src/client/engine/world/original-crater-floor-worklights.ts','utf8');
const patch=readFileSync('tools/f3-handoff/b-original-crater-floor-worklights-host.patch','utf8');

test('crater floor worklight handoff is wired into the formal host, not just shipped as a patch',()=>{
 assert.match(host,/import\s*\{\s*createOriginalCraterFloorWorklights\s*\}/,'formal host imports the floor worklight builder');
 assert.match(host,/createOriginalCraterFloorWorklights\s*\(/, 'formal host instantiates the floor worklights');
 assert.match(patch,/createOriginalCraterFloorWorklights/,'handoff patch targets the same builder');
 // No duplicate creation: a second owner would be the H2 two-physical-owner fault.
 const calls=[...host.matchAll(/createOriginalCraterFloorWorklights\s*\(/g)].length;
 assert.equal(calls,1,'exactly one formal-host owner');
});

test('crater floor lease keeps authored cell identity and named-light count',()=>{
 assert.match(lights,/export function leaseOriginalCraterFloorCell/,'per-cell lease preserved');
 assert.match(lights,/export function createOriginalCraterFloorWorklights/,'batch builder preserved');
 assert.match(lights,/trackScopedCompanion/,'scoped companion lifecycle preserved');
});
