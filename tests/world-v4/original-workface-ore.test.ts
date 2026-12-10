import {test} from 'node:test';
import assert from 'node:assert/strict';
import {originalWaterlineSite,originalOreIntent,readOriginalOre,sameOriginalOreIntent} from '../../src/client/engine/world/original-workface-ore';

const layer='underground/mine',id='mine1/ore/workface-1';
const at={layer,east:-52.730252861971934,north:165.8426080527525,height:-89.95};
const stand={layer,east:-51.62451820231772,north:165.6096825047161,height:-91};
const origin={east:-51.61230278121799,north:165.9230786909736,height:-91};
const face=(p:typeof origin)=>({...origin,yaw:Math.atan2(p.east-origin.east,p.north-origin.north)});
const core=JSON.stringify([id,17]);
const target=(hits:0|1|2|3)=>({id,at,kind:'ore',surface:'rock',mineral:'ordinary-ore',strikes:3,hits,open:hits===3});
const coreAt={id:core,at:stand,mineral:'ordinary-ore',amount:1};
const wire=(hits:0|1|2|3)=>({held:'pickaxe',mining:{targets:[target(hits)],cores:hits===3?[coreAt]:[]}});

test('ordinary ore interaction requires exact authored state and visible matching stage',()=>{
 const stage=readOriginalOre(wire(2));
 assert.deepEqual(stage,{hits:2,pickaxe:true});
 const strike={action:'mining',operation:'strike',targetId:id} as const;
 assert.deepEqual(originalOreIntent(stage,face(at),i=>i===2),strike);
 assert(sameOriginalOreIntent(strike,stage));
 assert(!sameOriginalOreIntent({...strike,targetId:'other'},stage));
 assert.equal(originalOreIntent(stage,face(at),i=>i===1),undefined);
 assert.equal(originalOreIntent(stage,{...face(at),yaw:0},()=>true),undefined);
 assert.equal(originalOreIntent(stage,{...face(at),height:origin.height+10},()=>true),undefined);
 assert.equal(originalOreIntent(readOriginalOre({...wire(2),held:'hand'}),face(at),()=>true),undefined);
});
test('one visible correctly owned core may be offered only after three verified hits',()=>{
 const final=readOriginalOre(wire(3));
 const pickup={action:'mining',operation:'pickup',targetId:core} as const;
 assert.deepEqual(originalOreIntent(final,face(stand),i=>i===4),pickup);
 assert(sameOriginalOreIntent(pickup,final));
 assert.equal(originalOreIntent(final,face(stand),i=>i===3),undefined);
 assert.equal(readOriginalOre({held:'pickaxe',mining:{targets:[target(3),target(3)],cores:[coreAt]}}),undefined);
 for(const bad of [{...coreAt,id:JSON.stringify(['another',17])},{...coreAt,amount:2},{...coreAt,at:{...stand,layer:'town'}}]){
  const x=readOriginalOre({held:'pickaxe',mining:{targets:[target(3)],cores:[bad]}});
  assert.equal(x?.coreId,undefined);assert(!sameOriginalOreIntent(pickup,x));
 }
 assert.equal(readOriginalOre({held:'pickaxe',mining:{targets:[{...target(3),open:false}],cores:[coreAt]}}),undefined);
});

test('the separate exact waterline target grants only the original two stardust core credit',()=>{
 const site=originalWaterlineSite, target={id:site.id,at:{layer,...site.face},kind:'ore',surface:'rock',mineral:site.mineral,strikes:3,hits:3,open:true};
 const core={id:JSON.stringify([site.id,23]),at:{layer,...site.stand},mineral:site.mineral,amount:2};
 const wire={held:'pickaxe',mining:{targets:[target],cores:[core]}};
 assert.equal(readOriginalOre(wire),undefined);
 const view=readOriginalOre(wire,site);assert.equal(view?.coreId,core.id);
 const action=originalOreIntent(view,{...site.stand,yaw:0},i=>i===4,site);
 assert(action&&sameOriginalOreIntent(action,view,site));
 assert.equal(readOriginalOre({...wire,mining:{...wire.mining,cores:[{...core,amount:1}]}},site)?.coreId,undefined);
});
