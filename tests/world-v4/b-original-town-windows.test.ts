import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {Group,Matrix4,InstancedMesh} from 'three';
import {Application,Entity,NullGraphicsDevice,Mat4,Vec3,Quat,VertexBuffer,VertexFormat,MeshInstance,StandardMaterial,createBox,SEMANTIC_ATTR11,SEMANTIC_ATTR12,SEMANTIC_ATTR14,SEMANTIC_ATTR15,SEMANTIC_COLOR,TYPE_FLOAT32} from 'playcanvas';
import {addTownWindow,createWindowActivity,type TownWindow} from '../../tools/voxel-tavern/town-blockout/town-window';
import {createOriginalTownWindows,createOriginalWindowGeometry,originalWindowSites} from '../../src/client/engine/world/original-town-windows';
import {interleaveInstanceRgb} from '../../src/client/engine/assets/legacy-instance-color';

test('all 116 windows: original closed and moving sash matrices and colors',()=>{
 let windows=0,comparisons=0;
 for(const row of originalWindowSites){
  const root=new Group(),scene=new Group();scene.add(root);
  for(const d of row.definitions)addTownWindow(root,d as TownWindow);
  const legacy=createWindowActivity({scene,announce(){},face(){}} as never,new Map([[row.id,root]]) as never,()=>false);
  const next=createOriginalWindowGeometry(row.definitions),frame=root.getObjectByName('可开启窗框') as InstancedMesh,glass=root.getObjectByName('可开启窗扇') as InstancedMesh,m=new Matrix4();
  function compare(){
   for(const [old,mat,rgb] of [[frame,next.frameMatrices,next.frameRgb],[glass,next.glassMatrices,next.glassRgb]] as const){
    assert.equal(old.count*16,mat.length);
    for(let k=0;k<mat.length;k++)assert(Math.abs(mat[k]!-old.instanceMatrix.array[k]!)<1e-5,row.id+' matrix '+k);
    for(let k=0;k<rgb.length;k++)assert(Math.abs(rgb[k]!-old.instanceColor!.array[k]!)<1e-6);
    comparisons+=old.count;
   }
  }
  compare();assert.equal(legacy.spots.length,row.definitions.length);
  for(let i=0;i<row.definitions.length;i++){legacy.spots[i]!.run();next.toggle(i);}
  for(const dt of [.016,.033,.075,.125]){legacy.update(dt);next.update(dt);compare();}
  assert.equal(next.update(.125).length,0);
  windows+=row.definitions.length;
 }
 assert.equal(windows,116);console.log('B_ORIGINAL_WINDOWS '+JSON.stringify({windows,comparisons}));
});
test('captured tavern GLB sash matrices exactly match original source, not a duplicate window',()=>{
 const b=readFileSync('assets-source/world-v4/legacy/runtime/Scene_tavern-local.glb'),len=b.readUInt32LE(12),j=JSON.parse(b.subarray(20,20+len).toString()),bin=b.subarray(28+len);
 const geo=createOriginalWindowGeometry(originalWindowSites.find(x=>x.id==='tavern')!.definitions);
 for(const [name,mat] of [['可开启窗框',geo.frameMatrices],['可开启窗扇',geo.glassMatrices]] as const){
  const node=j.nodes.find((n:any)=>n.name===name),attrs=node.extensions.EXT_mesh_gpu_instancing.attributes,count=j.accessors[attrs.TRANSLATION].count;
  assert.equal(count*16,mat.length);
  const read=(id:number,k:number,n:number)=>{const a=j.accessors[id],v=j.bufferViews[a.bufferView],p=(v.byteOffset??0)+(a.byteOffset??0)+k*(v.byteStride??n*4);return Array.from({length:n},(_,i)=>bin.readFloatLE(p+i*4));};
  for(let i=0;i<count;i++){
   const p=read(attrs.TRANSLATION,i,3),q=read(attrs.ROTATION,i,4),s=read(attrs.SCALE,i,3);
   const m=new Mat4().setTRS(new Vec3(...p as [number,number,number]),new Quat(...q as [number,number,number,number]),new Vec3(...s as [number,number,number]));
   for(let k=0;k<16;k++)assert(Math.abs(m.data[k]!-mat[i*16+k]!)<1e-4,name+' '+i+' '+k);
  }
 }
});
test('native PlayCanvas leases: source hierarchy, range/height gating, partial uploads, unload/revisit and captured replacement',()=>{
 const canvas={id:'windows-test',width:64,height:64,style:{},addEventListener(){},removeEventListener(){},getBoundingClientRect(){return {width:64,height:64,left:0,top:0}}} as unknown as HTMLCanvasElement;
 const device=new NullGraphicsDevice(canvas),app=new Application(canvas,{graphicsDevice:device}),initial=new Set(device.buffers);
 const windows=createOriginalTownWindows(app);
 const row=originalWindowSites[0]!,source=new Entity(row.id);app.root.addChild(source);
 const d=row.definitions[0]!,foot={east:d.stand![0]!,north:d.stand![1]!,height:d.stand![2]!,grounded:true};
 try{
  windows.attach(row.id,source);assert.equal(windows.stats().windows,row.definitions.length);
  assert.equal(windows.offer(foot,()=>false),undefined);assert.equal(windows.offer({...foot,height:foot.height+3},()=>true),undefined);assert.equal(windows.offer({...foot,grounded:false},()=>true),undefined);
  const frame=(source.findByName('可开启窗框') as Entity).render!.meshInstances[0]!,vb=frame.instancingData!.vertexBuffer;assert(vb);
  const raw=vb.lock(),data=raw instanceof ArrayBuffer?new Float32Array(raw):new Float32Array(raw.buffer,raw.byteOffset,raw.byteLength/4),before=data.slice();const upload:number[][]=[],unlock=vb.unlock.bind(vb);
  vb.unlock=(offset?:number,length?:number)=>{upload.push([offset??0,length??vb.numBytes]);unlock(offset,length);};
  assert.equal(windows.interact(foot,()=>true)?.open,true);windows.update(1,true);
  assert.equal(windows.stats().uploads,2);assert(upload[0]![1]!<vb.numBytes);assert.notDeepEqual(data,before);
  for(let i=0;i<data.length/20;i++)assert.deepEqual(data.slice(i*20+16,i*20+20),before.slice(i*20+16,i*20+20));
  windows.update(1);assert.equal(windows.stats().uploads,2);
  windows.attach(row.id,undefined);assert.equal(source.children.length,0);
  windows.attach(row.id,source);windows.update(1,true);assert.equal(windows.isOpen(row.id,0),true);assert.equal(windows.offer(foot,()=>true)?.label,'关闭窗户');
  windows.attach(row.id,undefined);
  const tavern=new Entity('tavern');app.root.addChild(tavern);
  const t=originalWindowSites.find(x=>x.id==='tavern')!,g=createOriginalWindowGeometry(t.definitions),oldBuffers:VertexBuffer[]=[];
  const fmt=new VertexFormat(device,[SEMANTIC_ATTR11,SEMANTIC_ATTR12,SEMANTIC_ATTR14,SEMANTIC_ATTR15,SEMANTIC_COLOR].map(semantic=>({semantic,components:4,type:TYPE_FLOAT32})));
  const materials:StandardMaterial[]=[];
  for(const [name,mats,rgb] of [['可开启窗框',g.frameMatrices,g.frameRgb],['可开启窗扇',g.glassMatrices,g.glassRgb]] as const){
   const n=new Entity(name),mat=new StandardMaterial(),m=new MeshInstance(createBox(device,{}),mat,n);materials.push(mat);
   if(name==='可开启窗扇'){mat.useLighting=false;mat.emissive.set(1,1,1);mat.emissiveVertexColor=true;}
   const b=new VertexBuffer(device,fmt,mats.length/16,{data:interleaveInstanceRgb(mats,rgb)});oldBuffers.push(b);m.setInstancing(b,true);m.instancingData!._destroyVertexBuffer=true;n.addComponent('render',{meshInstances:[m]});tavern.addChild(n);
  }
  const paneMesh=(tavern.children[1] as Entity).render!.meshInstances[0]!;
  windows.attach('tavern',tavern);assert(paneMesh.material===materials[1]);
  windows.attach('tavern',undefined);
  windows.attach('tavern',tavern,true);assert.equal(tavern.children.length,2);
  assert.equal((tavern.children[0] as Entity).render!.meshInstances[0]!.material,materials[0]);
  const pane=(tavern.children[1] as Entity).render!.meshInstances[0]!.material as StandardMaterial;
  assert.notEqual(pane,materials[1]);
  assert.deepEqual([pane.emissive.r,pane.emissive.g,pane.emissive.b],[213/255,145/255,84/255]);
  assert.deepEqual([pane.diffuse.r,pane.diffuse.g,pane.diffuse.b,pane.ambient.r,pane.ambient.g,pane.ambient.b],[0,0,0,0,0,0]);
  assert.equal(pane.emissiveIntensity,1);
  assert.equal(pane.emissiveVertexColor,false);
  windows.attach('tavern',undefined);assert.equal(tavern.children.length,2);
  assert.equal((tavern.children[1] as Entity).render!.meshInstances[0]!.material,materials[1]);
  for(const [i,n] of tavern.children.entries())assert.equal((n as Entity).render!.meshInstances[0]!.instancingData!.vertexBuffer,oldBuffers[i]);
  tavern.destroy();for(const m of materials)m.destroy();
  windows.destroy();assert.deepEqual(new Set(device.buffers),initial);
 }finally{windows.destroy();app.destroy();}
});
