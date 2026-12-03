'use strict';
// Playwright: await page.addInitScript(require('./town-gpu-upload-trace.cjs').installTownGPUUploadTrace).
// Separate opt-in diagnostics; render cost is unchanged when not installed.
function installTownGPUUploadTrace({limit=24000}={}){
  if(window.__townGPUUploadTrace)return;
  const proto=WebGL2RenderingContext.prototype;
  const objects=new WeakMap(),ctxs=new WeakMap(),sourceIds=new WeakMap();
  const rows=[];let objectSeq=0,ctxSeq=0,srcSeq=0,phase='unmarked',dropped=0;
  const ARRAY=34962,ELEMENT=34963,PIXEL_UNPACK=35052,TEXTURE0=33984,CUBE=34067;
  function getId(o){if(!o||(typeof o!=='object'&&typeof o!=='function'))return 0;
    let id=objects.get(o);if(!id){id=++objectSeq;objects.set(o,id);}return id;}
  function sourceId(o){let id=sourceIds.get(o);if(!id){id=++srcSeq;sourceIds.set(o,id);}return id;}
  function context(gl){
    let s=ctxs.get(gl);if(s)return s;
    s={id:++ctxSeq,vao:0,arrays:new Map(),elements:new Map(),bufCount:new Map(),clientCount:new Map(),vaoCount:new Map(),texCount:new Map(),texBindings:new Map(),activeUnit:TEXTURE0};
    ctxs.set(gl,s);return s;
  }
  function report(gl,s,event){
    if(rows.length>=limit){dropped++;return;}
    rows.push({ctx:s.id,town:gl.canvas?.matches?.('#scene canvas')??false,phase,...event});
  }
  function wrap(name,visit,logCpu=false){
    const native=proto[name];if(typeof native!=='function')return;
    Object.defineProperty(proto,name,{configurable:true,writable:true,value:function(...a){
      const start=logCpu?performance.now():0;
      // Keep the native receiver, arg count, native return, and exceptions.
      const result=Reflect.apply(native,this,a);
      const end=logCpu?performance.now():0;
      try{visit(this,context(this),a,result,start,end);}catch{/* diagnostics must never affect site semantics */}
      return result;
    }});
  }
  function increment(map,key){
    if(!key)return null;
    const next=(map.get(key)??0)+1;map.set(key,next);return next;
  }
  function available(view){
    if(ArrayBuffer.isView(view))return {backing:view.buffer,base:view.byteOffset,size:view.byteLength,element:view.BYTES_PER_ELEMENT??1};
    if(view instanceof ArrayBuffer||(typeof SharedArrayBuffer!=='undefined'&&view instanceof SharedArrayBuffer)){
      return {backing:view,base:0,size:view.byteLength,element:1};
    }
    return null;
  }
  function bufferSlice(view, offset=0, length=0){
    const data=available(view);
    if(!data||!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(length)||length<0)return null;
    const remaining=data.size/data.element-offset;
    if(remaining<0||length>remaining)return null;
    return {src:sourceId(data.backing),srcByteOffset:data.base+offset*data.element,bytes:(length||remaining)*data.element};
  }
  wrap('bindBuffer',(_gl,s,a)=>{const target=a[0],buffer=getId(a[1]);
    if(target===ELEMENT)s.elements.set(s.vao,buffer);else s.arrays.set(target,buffer);
  });
  wrap('deleteBuffer',(_gl,s,a)=>{const id=getId(a[0]);if(!id)return;
    for(const m of [s.arrays,s.elements])for(const [k,v] of m)if(v===id)m.delete(k);
  });
  wrap('bindVertexArray',(gl,s,a,_ret,t,end)=>{
    const next=getId(a[0]),from=s.vao;s.vao=next;
    report(gl,s,{name:'bindVertexArray',t,end,vao:next,from,bindNumber:increment(s.vaoCount,next),unchanged:next===from});
  },true);
  wrap('deleteVertexArray',(_gl,s,a)=>{const id=getId(a[0]);if(id){s.elements.delete(id);if(s.vao===id)s.vao=0;}});
  for(const name of ['vertexAttribPointer','vertexAttribIPointer','vertexAttribDivisor'])wrap(name,(gl,s,a,_r,t,end)=>{
    report(gl,s,{name,t,end,vao:s.vao,index:a[0],buffer:s.arrays.get(ARRAY)??0});
  },true);
  for(const name of ['bufferData','bufferSubData'])wrap(name,(gl,s,a,_r,t,end)=>{
    const target=a[0],buffer=(target===ELEMENT?s.elements.get(s.vao):s.arrays.get(target))??0;
    const data=name==='bufferData'?a[1]:a[2];
    const alloc=name==='bufferData'&&a.length===3&&typeof data==='number'&&Number.isSafeInteger(data)&&data>=0;
    const range=alloc?null:bufferSlice(data,a[3],a[4]);
    report(gl,s,{name,t,end,target,buffer,vao:target===ELEMENT?s.vao:undefined,
      requestNumber:increment(s.bufCount,buffer),clientWriteNumber:range?increment(s.clientCount,buffer):null,kind:alloc?'allocation-only':range?'client-data':data===null?'null':'unknown',
      allocationBytes:alloc?data:0,clientBytes:range?.bytes??0,src:range?.src??0,srcByteOffset:range?.srcByteOffset??null,
      dstByteOffset:name==='bufferSubData'?a[1]:0,usage:name==='bufferData'?a[2]:undefined});
  },true);
  wrap('activeTexture',(_gl,s,a)=>{s.activeUnit=a[0];});
  const texKey=(s,target)=>s.activeUnit+':'+(target>=34069&&target<=34074?CUBE:target);
  wrap('bindTexture',(_gl,s,a)=>{s.texBindings.set(texKey(s,a[0]),getId(a[1]));});
  wrap('deleteTexture',(_gl,s,a)=>{const id=getId(a[0]);if(!id)return;for(const [k,v] of s.texBindings)if(v===id)s.texBindings.delete(k);});
  const texArgs={texImage2D:[8,6],texSubImage2D:[8,7],texImage3D:[9,0],texSubImage3D:[10,0],
    compressedTexImage2D:[6,0],compressedTexSubImage2D:[7,0],compressedTexImage3D:[7,0],compressedTexSubImage3D:[9,0]};
  for(const name of ['texStorage2D','texStorage3D',...Object.keys(texArgs)])wrap(name,(gl,s,a,_r,t,end)=>{
    const texture=s.texBindings.get(texKey(s,a[0]))??0;
    const storage=name.startsWith('texStorage'),compressed=name.startsWith('compressed');
    const [standard,domLength]=texArgs[name]??[0,0];
    const i=domLength&&a.length===domLength?domLength-1:standard;
    const data=storage?null:a[i];
    const pbo=s.arrays.get(PIXEL_UNPACK)??0;
    const byteOffset=compressed?a[i+1]??0:(a[i+1]??0)*(data?.BYTES_PER_ELEMENT??1);
    const view=available(data);
    const dataKind=storage?'storage-only':view?'client-view':typeof data==='number'&&pbo?'pixel-unpack-buffer':
      data===null?'null-allocation':data&&typeof data==='object'?'dom-or-image':'unknown';
    // Standard unpack needs row alignment, skip and format/type; this is
    // SOURCE CAPACITY only, deliberately NOT texture transfer bytes.
    const viewCapacity=view&&Number.isSafeInteger(byteOffset)&&byteOffset>=0?Math.max(0,view.size-byteOffset):null;
    report(gl,s,{name,t,end,unit:s.activeUnit-TEXTURE0,target:a[0],texture,requestNumber:increment(s.texCount,texture),
      kind:dataKind,level:storage?null:a[1],viewCapacity,
      ...(view?{src:sourceId(view.backing),srcByteOffset:view.base+byteOffset}:{}),
      ...(pbo?{pbo,pboByteOffset:typeof data==='number'?(compressed?a[i+1]:data):null}:{}),
      ...(storage?{levels:a[1],width:a[3],height:a[4],depth:name==='texStorage3D'?a[5]:1}:{})});
  },true);
  // Retrospective labeling: Three uploads vertex attributes while projecting
  // objects (before renderBufferDirect), so use the same backing-object ID plus
  // containing byte interval, NOT the nearest timed draw.
  const srcOwnerMap=new Map(), textureOwnerMap=new Map(), trackedRenderers=new WeakSet(), drawOwnerCache=new WeakMap();
  const ownerLabelsLimit=16000, labelsPerResource=12;
  let ownerLabels=0,droppedLabels=0;
  function recordOwner(map,id,label){
    if(!id)return;
    const group=map.get(id)??new Map();
    const key=[label.geometry,label.object,label.material,label.slot,label.offset,label.length].join('/');
    if(group.has(key))return;
    if(ownerLabels>=ownerLabelsLimit||group.size>=labelsPerResource){droppedLabels++;return;}
    if(!map.has(id))map.set(id,group);
    group.set(key,label);ownerLabels++;
  }
  function ancestorPath(o){
    const names=[];let p=o;
    for(let i=0;p&&i<8;i++,p=p.parent)if(p.name)names.push(String(p.name).slice(0,100));
    return names;
  }
  function registerDrawGeometry(geometry,object){
    if(!geometry||!object||typeof object!=='object')return;
    let cached=drawOwnerCache.get(object);
    if(!cached){cached=new Map();drawOwnerCache.set(object,cached);}
    let path;
    function add(slot,a){
      const view=a?.isInterleavedBufferAttribute?a.data?.array:a?.array;
      const v=available(view);if(!v)return;
      const key=geometry.id+':'+slot+':'+(a.id??'');
      // Consecutive frames with the original view do no further attribution work.
      if(cached.get(key)===view)return;cached.set(key,view);
      const label={geometry:geometry.id,object:object.id,objectType:object.type,owners:(path??=ancestorPath(object)),slot,
        offset:v.base,length:v.size,version:a.version??a.data?.version};
      if(slot==='index'){
        const start=geometry.drawRange?.start, count=geometry.drawRange?.count;
        label.drawStart=Number.isFinite(start)?start:null;
        label.drawCount=Number.isFinite(count)?count:null;
        label.indexCapacity=a.count;
        // Count actually initialized for first selected/zero-draw trials can be
        // exported directly at fence crossing under this optional custom tag.
        label.selectedIndices=Number.isFinite(object.userData?.p4IndexPreparedCount)?object.userData.p4IndexPreparedCount:null;
      }
      recordOwner(srcOwnerMap,sourceId(v.backing),label);
    }
    add('index',geometry.index);
    for(const [k,a] of Object.entries(geometry.attributes??{}))add('attribute:'+k,a);
    for(const [k,aa] of Object.entries(geometry.morphAttributes??{})){
      if(Array.isArray(aa))for(const [i,a] of aa.entries())add('morph:'+k+':'+i,a);
    }
    add('instanceMatrix',object.instanceMatrix);add('instanceColor',object.instanceColor);
  }
  const textureSlots=['map','alphaMap','aoMap','lightMap','emissiveMap','normalMap','bumpMap','roughnessMap','metalnessMap','envMap',
    'displacementMap','gradientMap','clearcoatMap','clearcoatNormalMap','clearcoatRoughnessMap','sheenColorMap','sheenRoughnessMap',
    'transmissionMap','thicknessMap','iridescenceMap','iridescenceThicknessMap','specularColorMap','specularIntensityMap','anisotropyMap'];
  function registerDrawTextures(renderer,scene,material,object){
    const props=renderer?.properties;if(!props?.has||!material||!object)return;
    let path;
    const register=(slot,texture)=>{
      if(!texture?.isTexture||!props.has(texture))return;
      // Three r180 source-cached GL object. Table is diagnostic-only, so when
      // missing we do not create a render resource or call native GL getters.
      const glTexture=props.get(texture)?.__webglTexture;if(!glTexture)return;
      recordOwner(textureOwnerMap,getId(glTexture),{material:material.id,texture: texture.id,
        object:object.id,owners:(path??=ancestorPath(object)),slot});
    };
    for(const name of textureSlots)register(name,material[name]);
    if(!material.envMap)register('scene.environment',scene?.environment);
    for(const [name,u] of Object.entries(material.uniforms??{})){
      if(Array.isArray(u?.value))for(const [i,t] of u.value.entries())register('uniform:'+name+'['+i+']',t);
      else register('uniform:'+name,u?.value);
    }
  }
  function trackRenderer(renderer){
    if(!renderer||typeof renderer.renderBufferDirect!=='function'||trackedRenderers.has(renderer))return false;
    const direct=renderer.renderBufferDirect;
    renderer.renderBufferDirect=function(...a){
      try{return Reflect.apply(direct,this,a);}
      finally{
        try{registerDrawGeometry(a[2],a[4]);registerDrawTextures(this,a[1],a[3],a[4]);}
        catch{/* diagnostics cannot mask a draw exception */}
      }
    };
    trackedRenderers.add(renderer);return true;
  }
  const serialize=map=>[...map].map(([id,labels])=>[id,[...labels.values()]]);
  window.__townGPUUploadTrace={mark(label){phase=String(label);return performance.now();},
    registerDrawGeometry,registerDrawTextures,trackRenderer,
    snapshot(){return {rows:rows.slice(),dropped,sourceOwners:serialize(srcOwnerMap),textureOwners:serialize(textureOwnerMap),droppedLabels};}};
}
// Offline digest; keep raw rows when correlating exact GL/renderer clocks.
function summarizeTownGPUUploadTrace({rows,dropped},n=15){
 const phases=new Map(), buffers=new Map(), textures=new Map();
 function get(map,key,initial){if(!map.has(key))map.set(key,initial);return map.get(key);}
 for(const r of rows){
  if(!r.town)continue;
  const ph=get(phases,r.phase,{phase:r.phase,clientBytes:0,allocBytes:0,firstClientWrites:0,repeatedClientWrites:0,
    sameSourceRangeRepeats:0,textureRequests:0,vaoBinds:0,unchangedVaoBinds:0,attribSetups:0});
  const dt=r.end-r.t;
  if(r.name==='bufferData'||r.name==='bufferSubData'){
   ph.allocBytes+=r.allocationBytes;ph.clientBytes+=r.clientBytes;
   if(r.clientWriteNumber===1)ph.firstClientWrites++;
   else if(r.clientWriteNumber>1)ph.repeatedClientWrites++;
   const row=get(buffers,r.ctx+'/'+r.buffer,{ctx:r.ctx,buffer:r.buffer,clientBytes:0,allocationBytes:0,clientWrites:0,maxMs:0,locations:new Set(),last:null,sameRangeRepeats:0});
   row.locations.add(r.target);row.clientBytes+=r.clientBytes;row.allocationBytes+=r.allocationBytes;row.maxMs=Math.max(row.maxMs,dt);
   if(r.kind==='client-data'){
    row.clientWrites++;
    const signature=[r.src,r.srcByteOffset,r.dstByteOffset,r.clientBytes].join('/');
    if(r.buffer&&row.last===signature){row.sameRangeRepeats++;ph.sameSourceRangeRepeats++;}
    row.last=signature;
   }else row.last=null;
  }else if(r.name==='bindVertexArray'){ph.vaoBinds++;if(r.unchanged)ph.unchangedVaoBinds++;}
  else if(r.name.startsWith('vertexAttrib'))ph.attribSetups++;
  else{
   ph.textureRequests++;
   const row=get(textures,r.ctx+'/'+r.texture,{ctx:r.ctx,texture:r.texture,count:0,totalMs:0,maxMs:0,kinds:{}});
   row.count++;row.totalMs+=dt;row.maxMs=Math.max(row.maxMs,dt);row.kinds[r.kind]=(row.kinds[r.kind]??0)+1;
  }
 }
 return {dropped,phases:[...phases.values()],
   topBuffers:[...buffers.values()].sort((a,b)=>b.clientBytes-a.clientBytes).slice(0,n).map(({last,locations,...x})=>({...x,locations:[...locations]})),
   topTextures:[...textures.values()].sort((a,b)=>b.totalMs-a.totalMs).slice(0,n)};
}
// Resolve ownership using an EXACT WebGLTexture from Three properties or
// a containing typed-source byte interval. Overlapping candidates remain
// explicit; ARRAY and ELEMENT are kept separate.
function identifyTownGPUUploadOwners(snapshot){
 const sources=new Map(snapshot.sourceOwners??[]), textures=new Map(snapshot.textureOwners??[]);
 const matches=[],unmapped={clientBytes:0,textureCalls:0};
 for(const row of snapshot.rows??[]){
  if(!row.town)continue;
  if(row.kind==='client-data'&&row.clientBytes>0){
   const candidates=(sources.get(row.src)??[]).filter(owner=>(row.target===34963)===(owner.slot==='index')&&
      owner.offset<=row.srcByteOffset&&row.srcByteOffset+row.clientBytes<=owner.offset+owner.length);
   const exact=candidates.filter(owner=>row.srcByteOffset===owner.offset&&row.clientBytes===owner.length);
   // Exact size does not prove sole identity if another registered range
   // contains the transfer. Keep those possible aliases visible.
   if(candidates.length)matches.push({row,confidence:candidates.length===1?'unique-containing':'shared-source',exactOwners:exact,owners:candidates});
   else unmapped.clientBytes+=row.clientBytes;
  }else if(row.texture){
   const candidates=textures.get(row.texture)??[];
   if(candidates.length)matches.push({row,confidence:'native-texture',owners:candidates});
   else unmapped.textureCalls++;
  }
 }
 return {matches,unmapped,droppedRows:snapshot.dropped??0,droppedLabels:snapshot.droppedLabels??0};
}
module.exports={installTownGPUUploadTrace,summarizeTownGPUUploadTrace,identifyTownGPUUploadOwners};
