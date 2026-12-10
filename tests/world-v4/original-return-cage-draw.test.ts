import test from 'node:test';import assert from 'node:assert/strict';import {Entity} from 'playcanvas';
import {createReturnCageDraw} from '../../src/client/engine/world/original-upper-tile';
test('a missing or throwing cage stays disabled, reports once per mounted root and never authorizes; a fresh valid rig recovers',()=>{
 const geom={span:65,bottom:{height:-89}},errors:unknown[]=[],draw=createReturnCageDraw(geom as never,e=>errors.push(e));
 const state={dock:'underground/mine',now:0} as const,bad=new Entity('missing');
 for(let i=0;i<5;i++)assert.equal(draw(bad,state as never),false);assert.equal(errors.length,1);assert(!bad.enabled);
 const scene=new Entity('scene');(scene as unknown as {_enabledInHierarchy:boolean})._enabledInHierarchy=true;scene.addChild(bad);function cage(){const r=new Entity();scene.addChild(r);for(const n of ['return-rigid-cage','return-surface-safety-cover','return-surface-boarding-guard','return-moving-gate-0','return-moving-gate-1'])r.addChild(new Entity(n));return r;}
 const rig=cage();assert(draw(rig,state as never));assert(rig.enabled);assert(!draw(rig,undefined));assert(!rig.enabled);
 assert(!draw(rig,{...state,now:NaN} as never));assert.equal(errors.length,2);assert(!draw(rig,state as never));assert(!rig.enabled);assert.equal(errors.length,2);
 assert(draw(cage(),state as never));assert(!rig.enabled);});
