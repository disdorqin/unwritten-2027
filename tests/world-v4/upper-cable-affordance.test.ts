import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {upperSite,upperRepairAnchors,repairStep} from '../../src/client/engine/world/upper-cable-affordance';
import {summitReleaseApproaches} from '../../src/shared/za22-summit-presence-domain';
test('upper release and four ordinary workshop affordances track original assets, room and actor',()=>{
 const yes=()=>true,no=()=>false;
 for(const a of summitReleaseApproaches){
  assert.equal(upperSite(a,'dormant',yes,no),'release');
  for(const p of [{...a,height:801},{...a,east:a.east+1.36}])assert.equal(upperSite(p,'dormant',yes,yes),undefined);
  assert.equal(upperSite(a,'dormant',no,yes),undefined);
 }
 const rows=JSON.parse(readFileSync('public/models/world-v4/legacy/original-upper-workshop-r1/receipt.json','utf8')).stands;
 for(const {key,e,n,h} of rows){
  assert.deepEqual(upperRepairAnchors[key as keyof typeof upperRepairAnchors],{east:e,north:n});
  const p={east:e,north:n,height:h};
  assert.equal(upperSite(p,'one-station',yes,yes),'repair');
  for(const [cert,owner] of [[no,yes],[yes,no]])assert.equal(upperSite(p,'one-station',cert!,owner!),undefined);
  assert.equal(upperSite(p,'full-line',yes,yes),undefined);
 }
 for(const [key,state,kind] of [
  ['brake',{},'strike-rust'],['brake',{impacts:9},'pull-brake'],['cableWheel',{brakePulled:true},'pry-cable'],
  ['cableWheel',{cableAligned:true},'tighten-cable'],['weightTower',{weightMounted:[false]},'take-weight'],['weightFrame',{carriedWeight:0,carriedBySelf:true},'hang-weight'],
  ['weightFrame',{carriedWeight:0,carriedBySelf:false},undefined]
 ] as const){
  assert.equal(repairStep(state,upperRepairAnchors,a=>a===upperRepairAnchors[key])?.event.kind,kind);
 }
});
