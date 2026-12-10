import assert from 'node:assert/strict';
import test from 'node:test';
import {readMineGate} from '../../src/shared/original-crystal-winch';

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
