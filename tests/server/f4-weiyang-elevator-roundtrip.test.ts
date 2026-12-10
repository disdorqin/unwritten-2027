import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createWeiyangElevatorJournal} from '../../src/presence/weiyang-elevator-journal';
test('same Weiyang guest can board despite wire key order, leave on another deck, and ride back',()=>{
 const id='b'.repeat(32),foot={east:256,north:256,height:0,yaw:.1};
 let c={domain:'weiyang-hub',revision:7,foot},now=0;
 const car=createWeiyangElevatorJournal({store:{load:()=>undefined,save:()=>{}},now:()=>now,checkpoint:k=>k===id?c:undefined,
 commitGuest:(k,source,target)=>{if(k!==id||source!==c||!target.foot)return false;c={...c,foot:{...target.foot}};return true;}});
 for(const [to,height] of [['upper',6],['middle',0]] as const){
  const prior=car.read(),wireFoot={yaw:c.foot.yaw,height:c.foot.height,north:256,east:256};
  const trip={from:prior.deck,to,startedAt:now,rider:{id,domainRevision:c.revision,foot:wireFoot}};
  assert.equal(car.commit(prior,{...prior,revision:prior.revision+1,trip:{...trip,rider:{...trip.rider,foot:{...wireFoot,yaw:2}}}},undefined,()=>true),false,'different pose rejected');
  assert.ok(car.commit(prior,{...prior,revision:prior.revision+1,trip},undefined,()=>true),'equal checkpoint should board');
  now+=6000;const riding=car.read();
  assert.ok(car.commit(riding,{deck:to,revision:riding.revision+1},{id,domainRevision:7,foot:{...wireFoot,height}},()=>true));
  assert.equal(c.foot.height,height);assert.equal(car.read().deck,to);
 }
});
