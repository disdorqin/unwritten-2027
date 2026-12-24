import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {d07ApproachPins,parseD07ApproachSupport,d07ApproachFloor,d07ApproachBodyBlocked} from '../../../src/shared/world-v4/space/d07-approach-support';
import {d07JointPins,parseD07JointBoxes,type D07Part,type D07Parts} from '../../../src/shared/world-v4/space/d07-joint-geometry';
const load=(p:{path:string;bytes:number;sha256:string})=>{const b=readFileSync(p.path);assert.equal(b.length,p.bytes);assert.equal(createHash('sha256').update(b).digest('hex'),p.sha256);return JSON.parse(b.toString());};
const source=parseD07ApproachSupport(load(d07ApproachPins.lower),load(d07ApproachPins.vestibule),load(d07ApproachPins.frames),load(d07ApproachPins.selection));
const parts=Object.fromEntries((Object.keys(d07JointPins) as D07Part[]).map(k=>{const p=d07JointPins[k];return [k,parseD07JointBoxes(load({path:p.sidecar,bytes:p.sidecarBytes,sha256:p.sidecarSha256}),k)];})) as D07Parts;
const body=(east:number,north:number,height=-6)=>({east,north,height,radius:.28,bodyHeight:1.8});
test('exact ring + joint triangle + authored approach floor form one capsule support union with no seam gap',()=>{
 let steps=0;for(let n=294;n<=319.6;n+=.05){const h=d07ApproachFloor(256,n,-6,.03,.28);assert(typeof h==='number','missing support at '+n);assert(Math.abs(h+6)<.016);assert(!d07ApproachBodyBlocked(source,parts,{left:20,right:20},body(256,n,h)),'center collision '+n);steps++;}
 assert(steps>=510);assert.equal(d07ApproachFloor(256,315,0,.1,.28),undefined);
 assert.equal(d07ApproachFloor(258,310,-6,.03,.28),null);assert.equal(d07ApproachFloor(256,319.95,-6,.03,.28),null);
 assert(d07ApproachBodyBlocked(source,parts,{left:0,right:0},body(256,296.42)),'closed D07 stops ordinary traversal');
 assert(d07ApproachBodyBlocked(source,parts,{left:20,right:20},body(257.97,305)),'preserve corridor wall instead of blanket floor rectangle');
});
test('candidate service cap selection is exact, not an open-all transformation',()=>{
 const lower=load(d07ApproachPins.lower),vest=load(d07ApproachPins.vestibule),frames=load(d07ApproachPins.frames),sel=load(d07ApproachPins.selection);
 assert.throws(()=>parseD07ApproachSupport(lower,vest,{service:{...frames.service,yawRadians:0}},sel));
 assert.throws(()=>parseD07ApproachSupport(lower,vest,frames,{...sel,mountAllowed:true}));
 assert.throws(()=>parseD07ApproachSupport({...lower,floorPolygonENH:[[0,-20,0],[20.2,-20,0],[20.2,20,0],[0,20,0]]},vest,frames,sel));
});