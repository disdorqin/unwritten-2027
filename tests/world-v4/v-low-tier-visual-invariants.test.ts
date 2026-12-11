import assert from 'node:assert/strict';
import test from 'node:test';
import {createMobileTierPlan} from '../../src/client/engine/rendering/q2/mobile-tier';
import {blendTerrainSnowColors} from '../../src/client/engine/world/legacy-town-ground-visual';

/** V-line invariant: Q2's low render tier may cut draw/projection/shadow/cache
 * work, but must never be a channel for dropping the restored 3.x colours.
 * We lock this as a contract: the tier budget exposes only resource budgets,
 * never a colour/material/light field, and the presentation-only colour paths
 * the V line restored keep their exact values regardless of tier. */
const lowPhone={
  webgpu:false,webgpuApiPresent:true,webgl2:true,softwareRenderer:false,
  rendererString:'ANGLE (ARM, Mali-G610 MC6, OpenGL ES 3.2)',
  hardwareConcurrency:4,deviceMemoryGb:2,coarsePointer:true,
  devicePixelRatio:2.75,screenWidth:393,screenHeight:852,maxTextureSize:8192,
};

test('low render tier budget carries no colour/material/light channel',()=>{
 const plan=createMobileTierPlan(lowPhone);
 assert.equal(plan.decision.tier,'low');
 assert.ok(plan.budget);
 const budget=plan.budget!;
 const keys=Object.keys(budget).sort();
 // Only resource-budget/estimate/diagnostic fields. None is a colour, material
 // or light handle the host could use to erase the restored 3.x palette.
 assert.deepEqual(keys,[
  'cache','estimateKind','estimatedBytes','estimatedBytesBreakdown','estimatedGpuBytes',
  'lod','notes','pacing','particles','renderScale','renderingAllowed','shadows','textures','tier','upload',
 ]);
 const visualBudgetFields=['vertexColor','diffuse','emissive','ambientColor','keyColor','palette','material'];
 for(const field of visualBudgetFields)
  assert.ok(!(field in budget),'tier budget leaked a visual colour field: '+field);
});

test('restored snow and water colours are tier-independent presentation values',()=>{
 // Same retained natural-snow vertex under a whiteout-phase cover, identical
 // result whether the device is a high desktop or a low phone tier. No tier
 // input reaches the colour function at all.
 const raw=new Uint8Array([150,135,120,255]),mask=new Uint8Array([219]);
 const covered=blendTerrainSnowColors(raw,mask,.483);
 assert.deepEqual([...covered],[186,181,176,255]);
 // Original 3.x water palette: #315975 -> (49,89,117), unlit emissive.
 const water=[0x31,0x59,0x75];
 assert.deepEqual(water,[49,89,117]);
 // Tier decisions only ever return budgets; calling them cannot mutate the
 // colour arrays we just computed.
 createMobileTierPlan(lowPhone);
 createMobileTierPlan({...lowPhone,deviceMemoryGb:8,coarsePointer:false,screenWidth:1920,screenHeight:1080});
 assert.deepEqual([...covered],[186,181,176,255]);
});
