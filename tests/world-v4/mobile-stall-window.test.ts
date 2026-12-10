import assert from 'node:assert/strict';
import test from 'node:test';
import {createMobileQuality} from '../../src/client/engine/rendering/mobile-quality';

test('periodic active stalls cannot starve quality feedback from sustained slow draws',()=>{
  const facts={webgpu:false,webgl2:true,softwareRenderer:true,coarsePointer:true,
    hardwareConcurrency:4,deviceMemoryGb:2,maxTextureSize:4096,screenWidth:390,screenHeight:844,devicePixelRatio:3} as const;
  const q=createMobileQuality(facts,{applyScale:()=>{}}).controller!;
  const initial=q.diagnostics().scale;
  let now=0;
  for(let i=0;i<900;i++){
    const dt=i%20===19?283.4:35;
    now+=dt;
    q.observe({phase:'active',rendered:true,t:now,frameMs:dt});
  }
  assert.ok(q.diagnostics().scale<initial);
  assert.equal(q.diagnostics().target,30);
  q.dispose();
});
