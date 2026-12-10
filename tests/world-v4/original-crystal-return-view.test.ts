import assert from 'node:assert/strict';
import test from 'node:test';
import {readCrystalCrossing,readMineGate} from '../../src/shared/original-crystal-winch';

const frame={east:26.310951532507644,north:158.38991400343332,height:-90.936,yaw:4.504772120660682,domainId:'underground/crystal'};
test('signed crystal view follows the accepted side; snapshots from the previous side cannot offer a return',()=>{
 for(const [revision,stage] of ['closed','ajar','open'].entries()){
  const raw=(lightBudget:number)=>({crystal:{revision,stage,lightBudget,frame}});
  assert.equal(readMineGate(raw(0)),stage);
  assert.equal(readMineGate(raw(2),'underground/crystal'),stage);
  assert.equal(readMineGate(raw(0),'underground/crystal'),undefined);
  assert.equal(readMineGate(raw(2),'underground/mine'),undefined);
  assert.equal(readMineGate(raw(2),'town'),undefined);
  assert.equal(readMineGate({...raw(2),crystal:{...raw(2).crystal,revision:revision+1}},'underground/crystal'),undefined);
 }
});

test('offer names the opposite original domain only, never client-selected coordinates',()=>{
 const raw=(stage:string,revision:number,crossingTo:string)=>({crystal:{stage,revision,frame,lightBudget:2,crossingTo}});
 const read=(s:string,r:number,t:string)=>readCrystalCrossing(raw(s,r,t),'underground/crystal');
 assert.equal(read('open',2,'underground/mine'),'underground/mine');
 assert.equal(read('ajar',1,'underground/mine'),undefined);
 assert.equal(read('open',2,'underground/crystal'),undefined);
 assert.equal(read('open',2,'town'),undefined);
});
