'use strict';
const assert=require('node:assert/strict');
const {test}=require('node:test');
const {installTownGPUUploadTrace,summarizeTownGPUUploadTrace,identifyTownGPUUploadOwners}=require('./town-gpu-upload-trace.cjs');
const ARRAY=34962,ELEMENT=34963,UNPACK=35052,TEX=3553,CUBE=34067,UNIT=33984;
function mock(limit){
 global.window={};
 class Mock{constructor(){this.canvas={matches:x=>x==='#scene canvas'};this.calls=[];}}
 for(const k of ['bindBuffer','deleteBuffer','bindVertexArray','deleteVertexArray','vertexAttribPointer','bufferData','bufferSubData',
   'activeTexture','bindTexture','deleteTexture','texStorage2D','texImage2D','texSubImage2D','compressedTexImage2D']){
   Mock.prototype[k]=function(...a){this.calls.push([k,a]);return 37;};
 }
 global.WebGL2RenderingContext=Mock;installTownGPUUploadTrace({limit});
 return {gl:new Mock(),Mock,trace:window.__townGPUUploadTrace};
}
test('allocation, typed slices, DataView, and caller receiver/return are distinct',()=>{
 const {gl,trace}=mock();const buf={};trace.mark('firstTurn');
 gl.bindBuffer(ARRAY,buf);assert.equal(gl.bufferData(ARRAY,2048,35044),37);
 const storage=new ArrayBuffer(64),a=new Uint16Array(storage,8,16);
 gl.bufferData(ARRAY,a,35048,2,3);
 const b=new DataView(storage,12,9);
 gl.bufferSubData(ARRAY,99,b,5,0);
 const [alloc,first,second]=trace.snapshot().rows;
 assert.equal(alloc.allocationBytes,2048);assert.equal(alloc.clientBytes,0);assert.equal(alloc.clientWriteNumber,null);
 assert.equal(first.phase,'firstTurn');assert.equal(first.requestNumber,2);assert.equal(first.clientWriteNumber,1);assert.equal(first.clientBytes,6);
 assert.equal(first.srcByteOffset,12);assert.equal(second.src,first.src);assert.equal(second.srcByteOffset,17);
 assert.equal(second.clientWriteNumber,2);assert.equal(second.clientBytes,4);assert.equal(second.dstByteOffset,99);
 assert.equal(gl.calls[2][1].length,5);
});
test('element buffer belongs to vao; array pointer follows ARRAY buffer; contexts remain separate',()=>{
 const {gl,Mock,trace}=mock();const a={},b={},ea={},eb={},vertex={};const src=new Uint16Array(3);
 gl.bindVertexArray(a);gl.bindBuffer(ELEMENT,ea);gl.bufferData(ELEMENT,src,35044);
 gl.bindVertexArray(b);gl.bindBuffer(ELEMENT,eb);gl.bufferData(ELEMENT,src,35044);
 gl.bindVertexArray(a);gl.bufferSubData(ELEMENT,0,src,1,0);
 gl.bindBuffer(ARRAY,vertex);gl.vertexAttribPointer(7,3,5126,false,0,0);
 const second=new Mock();second.bindVertexArray(a);second.bufferData(ELEMENT,src,35044);
 let rows=trace.snapshot().rows;const ops=rows.filter(r=>r.clientBytes!==undefined);
 assert.equal(ops[0].buffer,ops[2].buffer);assert.notEqual(ops[0].buffer,ops[1].buffer);assert.equal(ops[2].clientBytes,4);
 assert.equal(ops[0].vao,ops[2].vao);assert.equal(ops[3].buffer,0);assert.notEqual(ops[3].ctx,ops[2].ctx);
 assert.equal(rows.filter(r=>r.name==='bindVertexArray')[2].bindNumber,2);
 assert.notEqual(rows.find(x=>x.name==='vertexAttribPointer').buffer,ops[0].buffer);
});
test('texture states distinguish storage, DOM, pixel unpack and typed-view capacity',()=>{
 const {gl,trace}=mock();const normal={},cube={},pbo={};gl.activeTexture(UNIT+2);gl.bindTexture(TEX,normal);
 gl.texStorage2D(TEX,4,32856,32,16);
 gl.texImage2D(TEX,0,6408,6408,5121,{width:32,height:16});
 gl.texSubImage2D(TEX,0,0,0,8,8,6408,5121,new Uint8Array(300),44);
 gl.bindBuffer(UNPACK,pbo);gl.texSubImage2D(TEX,0,0,0,8,8,6408,5121,80);
 gl.bindTexture(CUBE,cube);gl.texImage2D(34070,0,6408,8,8,0,6408,5121,null);
 const rows=trace.snapshot().rows;
 assert.deepEqual(rows.map(x=>x.kind),['storage-only','dom-or-image','client-view','pixel-unpack-buffer','null-allocation']);
 assert.deepEqual(rows.slice(0,4).map(x=>x.texture),Array(4).fill(rows[0].texture));
 assert.equal(rows[0].unit,2);assert.equal(rows[0].width,32);assert.equal(rows[2].viewCapacity,256);
 assert.equal(rows[3].pboByteOffset,80);assert.notEqual(rows[4].texture,rows[0].texture);
});
test('caps and explicit missing signal',()=>{
 const {gl,trace}=mock(1);gl.bufferData(ARRAY,2,35044);gl.bufferData(ARRAY,3,35044);
 assert.equal(trace.snapshot().rows.length,1);assert.equal(trace.snapshot().dropped,1);
});

test('offline digest does not count allocation as client transfer and flags possible repeat',()=>{
 const {gl,trace}=mock();gl.bindBuffer(ARRAY,{});let a=new Uint32Array(4);
 gl.bufferData(ARRAY,32,35048);trace.mark('turn');gl.bufferSubData(ARRAY,0,a,0,2);gl.bufferSubData(ARRAY,0,a,0,2);
 const d=summarizeTownGPUUploadTrace(trace.snapshot());assert.equal(d.phases[0].allocBytes,32);assert.equal(d.phases[0].clientBytes,0);
 assert.equal(d.phases[1].firstClientWrites,1);assert.equal(d.phases[1].repeatedClientWrites,1);assert.equal(d.phases[1].sameSourceRangeRepeats,1);
 assert.equal(d.topBuffers[0].clientBytes,16);
});

test('retrospective aliases require source identity, containing span, and correct ARRAY vs EAB target',()=>{
 const {gl,trace}=mock();const b=new ArrayBuffer(96),index=new Uint16Array(b,8,12),vertex=new Uint16Array(b,6,16);
 gl.bindVertexArray({});gl.bindBuffer(ELEMENT,{});gl.bufferData(ELEMENT,index,35048,0,9);
 gl.bindBuffer(ARRAY,{});gl.bufferData(ARRAY,vertex,35044,2,4);
 gl.bufferData(ARRAY,new Uint16Array(3),35044);
 const root={id:10,type:'Group',name:'crater-mouth-works'},proxy={id:11,type:'Mesh',name:'p4-index-cell-proxy',parent:root,userData:{p4IndexPreparedCount:9}};
 const geo={id:4,index:{array:index,count:12},attributes:{position:{isInterleavedBufferAttribute:true,data:{array:vertex}}},drawRange:{start:0,count:0}};
 trace.registerDrawGeometry(geo,proxy);
 trace.registerDrawGeometry({...geo,id:9,index:{array:index,count:12}}, {...proxy,id:12});
 const o=identifyTownGPUUploadOwners(trace.snapshot());
 assert.equal(o.matches.length,2);assert.equal(o.unmapped.clientBytes,6);
 assert.equal(o.matches[0].confidence,'shared-source');
 assert.ok(o.matches[0].owners.every(r=>r.slot==='index'&&r.selectedIndices===9&&r.drawCount===0));
 assert.ok(o.matches[1].owners.every(r=>r.slot==='attribute:position'));
 assert.equal(o.matches[0].owners[0].owners[1],'crater-mouth-works');
});
test('tracks exact Three native textures after draw without populating missing renderer properties',()=>{
 const {gl,trace}=mock();const tex={id:81,isTexture:true},pending={isTexture:true,id:33},native={};let visits=0,receiver;
 const renderer={properties:{has:t=>t===tex,get:t=>{assert.equal(t,tex);visits++;return {__webglTexture:native};}},
   renderBufferDirect(...a){receiver=this;gl.bindTexture(TEX,native);gl.texImage2D(TEX,0,6408,6408,5121,{width:3,height:2});return a[0];}};
 assert.equal(trace.trackRenderer(renderer),true);assert.equal(trace.trackRenderer(renderer),false);
 assert.equal(renderer.renderBufferDirect(73,{}, {id:1}, {id:5,map:tex,normalMap:pending},{id:14,name:'surface'}),73);
 assert.equal(receiver,renderer);assert.equal(visits,1);
 const record=identifyTownGPUUploadOwners(trace.snapshot()).matches[0];
 assert.equal(record.confidence,'native-texture');assert.equal(record.owners[0].texture,81);assert.equal(record.owners[0].slot,'map');
});
