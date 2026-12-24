import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createOriginalGuardianHud,projectOriginalGuardianHud} from '../../src/client/engine/player/original-guardian-hud';
import type {DeepGameplayView} from '../../src/client/engine/network/underground-deep-gameplay';
import {r30DeepFrames,r30LayerWorld} from '../../tools/voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
const local=(e:number,n:number,h=-2.4)=>r30LayerWorld(r30DeepFrames.minus190,{east:e,north:n,height:h});
const domain='underground/palace',near=local(0,119.7);
const fighting={pose:'fighting',stage:3,stageRemaining:17.5,stageHealth:30,handCue:false,coreWindow:'ice',vaultDoorOpen:false,coreChamberDoorOpen:false} as const;
const view:DeepGameplayView={guardian:fighting,heldPickaxe:true,ammo:26,vault:{open:false,navigationClaimed:false}};
test('guardian HUD is a read-only exact palace snapshot projection',()=>{
 const p=projectOriginalGuardianHud(domain,near,view);assert(p);
 assert.equal(p.title,'守库者 · 第 3/3 阶段');assert.equal(p.hp,'17.5 / 30');assert.equal(p.percent,100*17.5/30);
 assert.equal(p.hint,'冰核窗口 · 投掷雪球');assert.equal(p.ammo,'雪球 26');
 assert.equal(projectOriginalGuardianHud('sky',near,view),undefined);
 assert.equal(projectOriginalGuardianHud(domain,local(0,50),view),undefined);
 assert.equal(projectOriginalGuardianHud(domain,near,undefined),undefined);
 assert.equal(projectOriginalGuardianHud(domain,near,{...view,guardian:{...fighting,stageRemaining:-1}}),undefined);
 assert.equal(projectOriginalGuardianHud(domain,near,{...view,guardian:{...fighting,warning:{kind:'sweep',id:'s1',readyAt:1000}}})?.warning,'横扫预警 · 离开攻击范围');
 assert.equal(projectOriginalGuardianHud(domain,near,{...view,guardian:{...fighting,pose:'yielding',stageRemaining:0}})?.hint,'守卫正在退让');
 const yielded={...fighting,pose:'yielded',stageRemaining:0,coreWindow:'neither',vaultDoorOpen:true} as const;
 assert.equal(projectOriginalGuardianHud(domain,near,{...view,guardian:yielded})?.hint,'等待库门回执');
 assert.equal(projectOriginalGuardianHud(domain,near,{...view,guardian:yielded,vault:{open:true,navigationClaimed:false}})?.hint,'库门开启 · 寻找导航核心');
 assert.equal(projectOriginalGuardianHud(domain,near,{...view,guardian:yielded,vault:{open:true,navigationClaimed:true}})?.hint,'导航核心已领取');
});
class FakeElement {
 children:FakeElement[]=[];style:{cssText?:string;width?:string;color?:string;fontVariantNumeric?:string}={};hidden=false;id='';textContent='';attrs=new Map<string,string>();removed=false;
 ownerDocument={createElement:(_tag:string)=>new FakeElement()};
 append(...xs:FakeElement[]){this.children.push(...xs);}setAttribute(k:string,v:string){this.attrs.set(k,v);}
 removeAttribute(k:string){this.attrs.delete(k);}remove(){this.removed=true;}
}
test('native HUD erases expired/unauthenticated content, without creating controls',()=>{
 const parent=new FakeElement(),hud=createOriginalGuardianHud(parent as unknown as HTMLElement),root=parent.children[0]!;
 assert(root.hidden);
 const model=projectOriginalGuardianHud(domain,near,view)!;hud.sync(model);
 assert(!root.hidden);assert.equal(root.children[0]!.children[1]!.textContent,'HP 17.5 / 30');assert.equal(root.children[1]!.attrs.get('aria-valuenow'),'17.5');
 assert.equal(root.children[2]!.children[1]!.textContent,'雪球 26');
 hud.sync(undefined);assert(root.hidden);assert.equal(root.children[0]!.children[1]!.textContent,'');assert.equal(root.children[2]!.children[1]!.textContent,'');
 assert(!root.children[1]!.attrs.has('aria-valuenow'));
 hud.dispose();assert(root.removed);hud.sync(model);assert(root.hidden);
});
