import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {d07JointSpecPin,d07JointPins,d07JointPlacements,parseD07JointBoxes,d07JointBlocks,d07JointSweepClear,type D07Part,type D07Parts} from '../../../src/shared/world-v4/space/d07-joint-geometry';
const hash=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
const specRaw=readFileSync(d07JointSpecPin.path);
const spec=JSON.parse(specRaw.toString());
const parts=Object.fromEntries((Object.keys(d07JointPins) as D07Part[]).map(k=>{
 const p=d07JointPins[k],v=readFileSync('public'+p.uri),s=readFileSync(p.sidecar);
 assert.equal(v.length,p.bytes);assert.equal(hash(v),p.sha256);assert.equal(s.length,p.sidecarBytes);assert.equal(hash(s),p.sidecarSha256);
 return [k,parseD07JointBoxes(JSON.parse(s.toString()),k)];
})) as D07Parts;
const b=(east:number,north:number)=>({east,north,height:-6,radius:.28,bodyHeight:1.8});
test('D07 shared geometry pins and exact endpoints match reviewed candidate; original closed default is not overridden',()=>{
 assert.equal(specRaw.length,d07JointSpecPin.bytes);assert.equal(hash(specRaw),d07JointSpecPin.sha256);
 assert.equal(spec.candidateOnly,true);assert.equal(spec.mountAllowed,false);assert.equal(spec.portal.authority,null);
 const closed=d07JointPlacements({left:0,right:0}),open=d07JointPlacements({left:20,right:20});
 for(const x of spec.placements){const k=x.asset as D07Part;assert.deepEqual(closed[k].position,x.position);assert.equal(closed[k].yaw,x.closedYaw??x.yaw);assert.equal(open[k].yaw,x.openYaw??x.yaw);}
 assert.throws(()=>d07JointPlacements({left:21,right:0}));
 assert.throws(()=>parseD07JointBoxes(JSON.parse(readFileSync(d07JointPins.left.sidecar,'utf8')),'right'));
 assert(d07JointBlocks(parts,{left:0,right:0},b(256,296.42)),'closed leaves block real center foot');
 assert(!d07JointBlocks(parts,{left:20,right:20},b(256,296.42)),'fully open, unchanged frame and mount clear the same center foot');
});
test('D07 next sweep rejects occupied arc and multi-step/dual-leaf jumps; distant bodies remain independent',()=>{
 assert(d07JointSweepClear(parts,{left:9,right:0},{left:10,right:0},[b(256,294)]));
 assert(!d07JointSweepClear(parts,{left:9,right:0},{left:10,right:0},[b(255.6,296.9)]));
 assert(!d07JointSweepClear(parts,{left:9,right:0},{left:11,right:0},[]));
 assert(!d07JointSweepClear(parts,{left:9,right:0},{left:10,right:1},[]));
 assert(!d07JointSweepClear(parts,{left:9,right:0},{left:10,right:0},[{...b(256,294),radius:NaN}]));
});