import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {readVerifiedD09Candidate,d09Ships,d09HatchPose,d09HatchBlocks,d09HatchSweepClear} from '../../../src/shared/world-v4/space/d09-hatch-geometry';
const read=async(p:string)=>Uint8Array.from(await readFile(p.startsWith('/models/')?'public'+p:p)).buffer;
const b=(east:number,north:number)=>({east,north,height:-6,radius:.28,bodyHeight:1.8});
test('exact reviewed four D09 revised hatch V/S bindings preserve closed default and independent open reach',async()=>{
 const v=await readVerifiedD09Candidate(read);let clear=0;
 for(const id of d09Ships){
  const [e,n]=d09HatchPose(id,0).leaf.position;
  for(const de of [.57,.85,1.13]){assert(d09HatchBlocks(v,id,0,b(e+de,n)));for(let dn=-1.5;dn<=1.5;dn+=.05){
   assert(!d09HatchBlocks(v,id,20,b(e+de,n+dn)),id+' open hatch);');clear++;
  }}
  assert(d09HatchBlocks(v,id,20,b(e,n-.8)),'keep actual hinge side geometry');
  for(const other of d09Ships.filter(x=>x!==id)){const [a,c]=d09HatchPose(other,0).leaf.position;assert(d09HatchBlocks(v,other,0,b(a+.85,c)));}
  assert(!d09HatchSweepClear(v,id,0,2,[]),'no jump past an occupied arc');
  assert(!d09HatchSweepClear(v,id,0,1,[b(e+.85,n)]),'actual body at closed leaf');
  assert(d09HatchSweepClear(v,id,0,1,[b(e+10,n)]),'distant body does not block');
 }
 assert(clear>=720);
});