import {Frustum,Group,Material,Matrix4,Mesh,Scene,Sphere,type Camera,type Object3D,type PointLight,type WebGLRenderer} from 'three';

type Mask = {light:PointLight;mask:number};
type Job = {root:Object3D;remaining:Object3D[]};

/** Review-only. Warm a single off-camera, newly registered ordinary mesh.
 * Never changes production visibility, moves a source mesh or delays mounting. */
export function createLateMeshShaderWarmup(){
 const known=new WeakSet<Object3D>(),jobs:Job[]=[];
 const frustum=new Frustum(),view=new Matrix4(),bounds=new Sphere();
 let primed=false,busy=false,generation=0,attempts=0,pass=0;
 function register(roots:readonly Object3D[]){
  for(const root of roots){
   if(known.has(root))continue;
   known.add(root);
   // Initial render-root registration is not a streaming arrival.
   if(primed&&jobs.length<8)jobs.push({root,remaining:[root]});
  }
  primed=true;
 }
 function tick(renderer:WebGLRenderer,scene:Scene,camera:Camera,masked:readonly Mask[]){
  pass++;
  if(busy||attempts>=16||!jobs.length||document.hidden||typeof window.requestIdleCallback!=='function')return;
  const gl=renderer.getContext();
  if(gl.isContextLost()||!gl.getExtension('KHR_parallel_shader_compile'))return;
  frustum.setFromProjectionMatrix(view.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  for(let inspected=0;inspected<24&&jobs.length;inspected++){
   const job=jobs[0], source=job.remaining.pop();
   if(!source){jobs.shift();continue;}
   for(let p: Object3D|null=source;p;p=p.parent){
    if(!p.visible)break;
    if(p!==scene)continue;
    if(job.remaining.length+source.children.length<=256)job.remaining.push(...source.children);
    if(source.constructor!==Mesh)break;
    const mesh=source as Mesh,mat=mesh.material;
    const b=mesh.geometry.boundingSphere;
    if(!mesh.frustumCulled||!camera.layers.test(mesh.layers)||!b||Array.isArray(mat)||!mat.visible||
      mat.transparent||mat.onBeforeCompile!==Material.prototype.onBeforeCompile||
      mat.customProgramCacheKey!==Material.prototype.customProgramCacheKey||
      mesh.castShadow||frustum.intersectsSphere(bounds.copy(b).applyMatrix4(mesh.matrixWorld)))break;
    // A detached descriptor prevents compile() from collecting the same
    // embedded lights twice. Keep geometry, material and object flags.
    const descriptor=new Mesh(mesh.geometry,mat),staging=new Group();
    descriptor.receiveShadow=mesh.receiveShadow;
    descriptor.layers.mask=mesh.layers.mask;staging.add(descriptor);
    const selectedCamera=camera.clone();
    const excluded=masked.map(({light,mask})=>({light,mask}));
    const epoch=generation,capturedPass=pass,name=job.root.name;
    busy=true;attempts++;
    window.requestIdleCallback(deadline=>{
     if(epoch!==generation)return;
     if(deadline.didTimeout||deadline.timeRemaining()<5||capturedPass!==pass||document.hidden||gl.isContextLost()||
      mesh.geometry!==descriptor.geometry||mesh.material!==mat){busy=false;return;}
     let attached:Object3D|null=mesh;
     while(attached&&attached!==scene&&attached.visible)attached=attached.parent;
     if(attached!==scene){busy=false;return;}
     // compileAsync starts compile() synchronously. Copy the preceding
     // render pass's exclusions only for that call, restoring in finally.
     if(excluded.some(({light,mask})=>light.layers.mask!==mask)){busy=false;return;}
     const start=performance.now();
     let issueMs=0;
     const report=(resolved:boolean)=>{
      if(epoch!==generation)return;
      busy=false;
      document.dispatchEvent(new CustomEvent('town-p-late-shader-warm',{detail:{root:name,issueMs,waitMs:performance.now()-start,resolved}}));
     };
     let pending:Promise<unknown>|undefined;
     try{
      for(const {light} of excluded)light.layers.mask=0;
      pending=renderer.compileAsync(staging,selectedCamera,scene);
     }catch{/* Keep the normal render path. */}
     finally{for(const {light,mask} of excluded)light.layers.mask=mask;}
     issueMs=performance.now()-start;
     if(pending)void pending.then(()=>report(true),()=>report(false));
     else report(false);
    },{timeout:80});
    return;
   }
  }
 }
 return {register,tick,clear(){jobs.length=0;generation++;busy=false;}};
}
