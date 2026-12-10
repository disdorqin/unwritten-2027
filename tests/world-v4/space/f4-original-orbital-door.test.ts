import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMountedPresenceSky} from '../../../tools/voxel-tavern/town-blockout/mounted-presence-sky';
import {createGoalBMountedExpedition} from '../../../tools/voxel-tavern/town-blockout/goal-b-mounted-expedition';
import {originalOrbitalDoor} from '../../../src/client/engine/world/original-orbital-door';
test('ordinary S1 prompt and return coincide with both original mounted geometries; wrong side/unsupported never offers transfer',async()=>{
 const sky=createMountedPresenceSky(),hub=createGoalBMountedExpedition(()=>false);
 try{
  assert.ok(await hub.prepare('weiyang-hub'));const s=sky.orbitalApproach()!,h=hub.dockingApproach()!;
  const tol=(a:number,b:number)=>assert.ok(Math.abs(a-b)<1e-6);
  const support=(room:string,p:typeof s)=>room==='sky'?sky.atOrbitalApproach(p):hub.atDockingApproach(p);
  const enter=originalOrbitalDoor('sky',s,true,support)!,back=originalOrbitalDoor('weiyang-hub',h,true,support)!;
  assert.equal(enter.toDomain,'weiyang-hub');assert.equal(back.toDomain,'sky');
  for(const k of ['east','north','height'] as const){tol(enter.targetFoot[k]!,h[k]);tol(back.targetFoot[k]!,s[k]);}
  assert.equal(originalOrbitalDoor('sky',s,false,support),undefined);assert.equal(originalOrbitalDoor('sky',s,true,()=>false),undefined);
  assert.equal(originalOrbitalDoor('sky',{...s,height:s.height+.1},true,support),undefined);
  assert.equal(originalOrbitalDoor('weiyang-hub',{...h,north:h.north+4},true,support),undefined);
 }finally{sky.dispose();hub.dispose();}
});
