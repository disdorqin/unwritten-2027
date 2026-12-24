import test from 'node:test';
import assert from 'node:assert/strict';
import {PointerLockWarpGuard} from '../../src/client/engine/player/pointer-lock-warp';
const anchor={clientX:450,clientY:452,screenX:550,screenY:552};
const move={...anchor,movementX:450,movementY:452};
const inverse={...anchor,movementX:-450,movementY:-452};
test('exact pre-lock inverse once, at all four coordinates, even after a slow lock transition',()=>{
 const guard=new PointerLockWarpGuard();
 guard.observeUnlocked(move);guard.cancel(true);guard.arm(anchor);
 assert(!guard.discardLocked({...anchor,movementX:0,movementY:0}));
 assert(guard.discardLocked(inverse));assert(!guard.discardLocked(inverse));
});
test('first real move, changed coordinates, regular inverse after consumption and cancellation all pass',()=>{
 for(const e of [{...inverse,screenX:551},{...inverse,clientY:453},{...inverse,movementY:-451}]){
  const guard=new PointerLockWarpGuard();guard.observeUnlocked(move);guard.arm(anchor);assert(!guard.discardLocked(e));assert(!guard.discardLocked(inverse));
 }
 const guard=new PointerLockWarpGuard();
 guard.observeUnlocked(move);guard.arm(anchor);guard.consumed();assert(!guard.discardLocked(inverse));
 guard.observeUnlocked(move);guard.arm(anchor);guard.cancel();assert(!guard.discardLocked(inverse));
 guard.observeUnlocked(move);guard.arm({...anchor,screenY:553});assert(!guard.discardLocked(inverse));
});
