import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {readScopedApertureSource} from '../../src/server/c-scoped-aperture-readiness.ts';
import {prepareScopedNativeApertureSupport} from '../../src/server/c-scoped-native-aperture-support.mjs';
const root=resolve('public/models');
test('real river source S is blocked closed and physically walkable only in isolated selected open owner',()=>{
 const source=readScopedApertureSource(root,'river'),a=source.oldSafeFoot,b=source.boundary;
 const length=Math.hypot(b.east-a.east,b.north-a.north,b.height-a.height);
 const at=d=>({east:a.east+(b.east-a.east)*d/length,north:a.north+(b.north-a.north)*d/length,height:a.height+(b.height-a.height)*d/length});
 const closed=prepareScopedNativeApertureSupport(root,source,'closed'),open=prepareScopedNativeApertureSupport(root,source);
 try{
  assert.deepEqual(open.counts,{sidecars:22,instances:71,floors:2,blockers:130,surfaces:0});
  assert.equal(closed.nativeVisual.sha256,source.nativeOwnerPins.original.sha256);
  assert.equal(open.nativeVisual.sha256,source.nativeOwnerPins.open.sha256);
  assert.equal(closed.sample(a),true);assert.equal(closed.supportsStep(at(.2),at(.4)),false);
  for(let i=0;i<24;i++)assert.equal(open.supportsStep(at(i/10),at((i+1)/10)),true);
  assert.equal(open.supportsStep(at(0),at(1)),false);
 }finally{closed.dispose();open.dispose();}
 assert.equal(open.sample(a),false);
 assert.throws(()=>prepareScopedNativeApertureSupport(root,source,'enabled'));
 assert.throws(()=>prepareScopedNativeApertureSupport(root,readScopedApertureSource(root,'mine')));
});
