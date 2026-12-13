import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {Application,NullGraphicsDevice,Entity,Mesh,MeshInstance,StandardMaterial,Mat4,Vec3,Quat} from 'playcanvas';
import {originalCrystalMouthIndices,leaseOriginalCrystalMouth,originalCrystalMouthMineSHA,syncOriginalMineGateArt} from '../../src/client/engine/world/original-crystal-mine-mouth';
import {originalCrystalMineFoot,originalCrystalCavernFoot,originalCrystalDoor} from '../../src/client/engine/world/original-crystal-portal';
import {originalCrystalMineGatePin} from '../../src/shared/original-crystal-pins';
import {originalMineCutMatrix} from '../../src/client/engine/world/original-first-mine-deep-works-art';
import {createOriginalMineReturnLink,spec} from '../../src/client/engine/physics/original-mine-return-link';
import {verifyOriginalReturnRoom,createOriginalReturnRoom} from '../../src/client/engine/physics/original-return-room';
import {createUndergroundMineLayout} from '../../src/shared/underground-mine-layout';
import {cutR30CrystalEndWall} from '../../tools/voxel-tavern/town-blockout/town-c-r30-crystal-support';
import type {MineGateStage} from '../../src/shared/original-crystal-winch';
const hash=(b:Uint8Array)=>createHash('sha256').update(b).digest('hex');
test('exact reviewed mine cut removes only 14 square metres of original end wall with one shared vertex buffer',()=>{
 const b=readFileSync('public/models/world-v4/legacy/original-return-r1/mine-cut.glb');assert.equal(hash(b),originalCrystalMouthMineSHA);
 const len=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+len).toString()),a=j.accessors[0],v=j.bufferViews[a.bufferView],base=28+len+(v.byteOffset??0)+(a.byteOffset??0),pos=new Float32Array(a.count*3);
 for(let i=0;i<pos.length;i++)pos[i]=b.readFloatLE(base+i*4);
 const cut=originalCrystalMouthIndices(pos),old=cutR30CrystalEndWall(pos);assert.equal(old.kind,'ready');if(old.kind!=='ready')return;
 assert.equal(cut.removed.length,20);assert.equal(cut.area,14);assert.equal(cut.indices.byteLength,101172);
 const selected=new Float32Array(cut.indices.length*3);for(let i=0;i<cut.indices.length;i++)selected.set(pos.subarray(cut.indices[i]!*3,cut.indices[i]!*3+3),i*3);
 assert.deepEqual(selected,old.vertices);
 const canvas={id:'mouth-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device});
 const root=new Entity('original-lower-return-mine-cut.scene'),child=new Entity('original rock'),mesh=new Mesh(device),mat=new StandardMaterial();
 mesh.setPositions(pos);mesh.update();mesh.incRefCount();const mi=new MeshInstance(mesh,mat,child);child.addComponent('render',{meshInstances:[mi]});
 root.addChild(child);app.root.addChild(root);const matrix=new Mat4().set(originalMineCutMatrix as unknown as number[]);
 child.setPosition(matrix.getTranslation());child.setRotation(new Quat().setFromMat4(matrix));
 const before=new Set(device.buffers);
 try{const lease=leaseOriginalCrystalMouth(root,originalCrystalMouthMineSHA);assert.equal(lease.area,14);assert.ok(mi.mesh);assert.equal(mi.mesh.vertexBuffer,mesh.vertexBuffer);assert.equal(mi.mesh.primitive[0]!.count,50586);assert.equal([...device.buffers].filter(b=>!before.has(b)).length,1);lease.release();assert.equal(mi.mesh,mesh);assert.deepEqual(new Set(device.buffers),before);assert.throws(()=>leaseOriginalCrystalMouth(root,'bad'));}finally{root.destroy();mesh.decRefCount();if(mesh.refCount<1)mesh.destroy();mat.destroy();app.destroy();}
});
test('original two gate stages never confer crossing without exact private offer and physical readiness',async()=>{
 const policy=await verifyOriginalReturnRoom(new Uint8Array(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json')).buffer),room=createOriginalReturnRoom(policy),layout=createUndergroundMineLayout(spec);
 let stage:MineGateStage|undefined;const link=createOriginalMineReturnLink(policy,'original-lower-return-mine-cut',undefined,undefined,undefined,()=>stage);
 const foot=room.toWorld(0,139.5,-91);assert(Math.hypot(foot.east-originalCrystalMineFoot.east,foot.north-originalCrystalMineFoot.north,foot.height-originalCrystalMineFoot.height)<1e-7);
 for(const s of [undefined,'closed','ajar','open'] as const){stage=s;const passage=link.samplePassage(0,139.5,.27,1.8);assert.equal(!!passage,s==='open');if(passage)assert.deepEqual(passage,layout.queryPassage(0,139.5,.27,1.8,'open',new Set(),true));}
 const o={domain:'underground/mine',stage:'open' as const,crossing:'underground/crystal',indexed:true,mineMouthReady:true,grounded:true,locked:false,foot:originalCrystalMineFoot,sourceReady:()=>true};
 assert(originalCrystalDoor(o));assert(!originalCrystalDoor({...o,stage:undefined}));assert(!originalCrystalDoor({...o,crossing:undefined}));assert(!originalCrystalDoor({...o,mineMouthReady:false}));assert(!originalCrystalDoor({...o,sourceReady:()=>false}));assert(originalCrystalDoor({...o,domain:'underground/crystal',crossing:'underground/mine',foot:originalCrystalCavernFoot,mineMouthReady:false}));
 const bytes=readFileSync('public'+originalCrystalMineGatePin.uri);assert.equal(bytes.length,originalCrystalMineGatePin.bytes);assert.equal(hash(bytes),originalCrystalMineGatePin.sha256);
 const nodes=new Map<string,any>(JSON.parse(bytes.toString()).nodes.map((x:any)=>[x.name,{enabled:true,pos:[] as number[],scale:[] as number[],angles:[] as number[],setLocalPosition(...v:number[]){this.pos=v},setLocalScale(...v:number[]){this.scale=v},setLocalEulerAngles(...v:number[]){this.angles=v}}]));
 const root={findByName:(n:string)=>nodes.get(n) as any??null};assert(syncOriginalMineGateArt(root));assert((nodes.get('mine-crystal-gate-leaf') as any).enabled);assert(syncOriginalMineGateArt(root,'open'));assert(!(nodes.get('mine-crystal-gate-leaf') as any).enabled);
});
