import assert from 'node:assert/strict';
import test from 'node:test';
import {readDeepGameplay} from '../../src/client/engine/network/underground-deep-gameplay';
import {syncOriginalWarriorForgeArt} from '../../src/client/engine/world/original-warrior-forge-art';
test('original gauge hides absent or invalid heat and follows only received private heat',()=>{
 const domain='underground/warrior-city',forge={phase:'heating',core:'installed',revision:4,ownBatch:true,boosterOwned:false,acceptsHeatingStoke:true};
 const read=(heat:unknown)=>readDeepGameplay({domainId:domain,forge:{...forge,heat}},domain)?.forge?.heat;
 assert.equal(read({level:2,min:.3,max:.7}),undefined);
 const rows=new Map<string,any>(['gauge','cold','working','hot','indicator'].map(name=>['forge-heat-'+name,{enabled:true,position:[] as number[],scale:[] as number[],setLocalPosition(...v:number[]){this.position=v},setLocalScale(...v:number[]){this.scale=v}}]));
 const root={findByName:(n:string)=>rows.get(n)??null};
 assert.equal(syncOriginalWarriorForgeArt(root,undefined),false);
 assert.equal(rows.get('forge-heat-gauge').enabled,false);
 const heat=read({level:.5,min:.25,max:.75});assert(heat);
 assert.equal(syncOriginalWarriorForgeArt(root,heat),true);
 assert.deepEqual(rows.get('forge-heat-working').scale,[.76,.15,.015]);
 assert.deepEqual(rows.get('forge-heat-indicator').position,[0,0,.072]);
 assert.equal(syncOriginalWarriorForgeArt(root,undefined),false);
 assert.equal(rows.get('forge-heat-gauge').enabled,false);
});
