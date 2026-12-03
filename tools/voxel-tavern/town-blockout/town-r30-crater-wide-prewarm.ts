import { BufferGeometry, Frustum, Group, InstancedMesh, Material, Mesh, type Camera, type Scene, type WebGLRenderer } from 'three';

type Program = {cacheKey:string;isReady():boolean};
type ProgramProperties = {programs?:Map<string,Program>};
type Mask = {light:{layers:{mask:number}};mask:number};
const rootHints = /meteor-crater|market-stalls|lantern-workshop|za36-dressing|crater-outer-works|crater-mouth-works/i;
/** Loopback entry-only bounded hypothesis test; never runs while playing. */
export async function prepareCraterWideSnapshot(
  renderer:WebGLRenderer,scene:Scene,camera:Camera,view:Frustum,mask:readonly Mask[],budgetMs:number,
) {
  const gl=renderer.getContext();
  if(renderer.getRenderTarget()!==null||renderer.xr.isPresenting||gl.isContextLost()||
     !gl.getExtension('KHR_parallel_shader_compile')||mask.some(x=>x.light.layers.mask!==x.mask))return {status:'wrong-context'};
  const started=performance.now(),deadline=started+Math.min(12000,budgetMs);
  const ranked:{mesh:Mesh<BufferGeometry,Material|Material[]>;rank:number}[]=[];
  scene.traverseVisible(o=>{
    if(!(o instanceof Mesh)||!camera.layers.test(o.layers)||o.castShadow
       ||(o.constructor!==Mesh&&o.constructor!==InstancedMesh)||!o.geometry||
       Object.keys(o.geometry.morphAttributes).length||(o instanceof InstancedMesh&&o.morphTexture))return;
    let owned=false;
    for(let n=o as import('three').Object3D|null;n&&!owned;n=n.parent)owned=rootHints.test(n.name);
    if(!owned)return;
    // Existing GPU bounds only. Do not build new geometry or bounds on this pass.
    const visible=!o.frustumCulled||!!o.geometry.boundingSphere&&view.intersectsObject(o);
    ranked.push({mesh:o,rank:visible?0:1});
  });
  ranked.sort((a,b)=>a.rank-b.rank);
  const candidates=new Group(),used=new Set<string>(),materials=new Set<Material>();
  let issueError='';
  for(const {mesh} of ranked){
    if(candidates.children.length>=160||performance.now()>=deadline)break;
    const source=Array.isArray(mesh.material)?mesh.material:[mesh.material];
    if(!source.length||source.every(m=>!m.visible))continue;
    const g=mesh.geometry;
    const geomFlags=Object.keys(g.attributes).sort().join(',');
    const signature=[...source.map(m=>m.uuid),geomFlags,mesh instanceof InstancedMesh,
      !!(mesh instanceof InstancedMesh&&mesh.instanceColor),mesh.receiveShadow].join('|');
    if(used.has(signature))continue;used.add(signature);
    const descriptor=mesh instanceof InstancedMesh?new InstancedMesh(g,mesh.material,1):new Mesh(g,mesh.material);
    if(mesh instanceof InstancedMesh&&descriptor instanceof InstancedMesh)descriptor.instanceColor=mesh.instanceColor;
    descriptor.receiveShadow=mesh.receiveShadow;
    descriptor.layers.mask=mesh.layers.mask;
    candidates.add(descriptor);
    for(const m of source)materials.add(m);
  }
  if(!candidates.children.length)return {status:'empty',sceneMatches:ranked.length};
  const before=new Set(renderer.info.programs??[]);
  try{
    for(const {light} of mask)light.layers.mask=0;
    // r183 compile issues links; await the exact new handles, never a mutable currentProgram.
    renderer.compile(candidates,camera,scene);
  }catch(error){issueError=String(error);}
  finally{for(const {light,mask:bits} of mask)light.layers.mask=bits;}
  const issued=new Set<Program>();
  for(const material of materials){
    const properties=renderer.properties.get(material) as ProgramProperties;
    for(const program of properties.programs?.values()??[]){
      if(!before.has(program as never))issued.add(program);
    }
  }
  const issueMs=performance.now()-started;
  while(!gl.isContextLost()&&performance.now()<deadline&&[...issued].some(p=>!p.isReady())){
    await new Promise(resolve=>window.setTimeout(resolve,16));
  }
  const ready=gl.isContextLost()?[]:[...issued].filter(p=>p.isReady());
  return {status:issueError?'error':issued.size===0?'no-new-programs':ready.length===issued.size?'prepared':'deadline',sceneMatches:ranked.length,
    planned:candidates.children.length,issued:issued.size,ready:ready.length,issueMs,elapsedMs:performance.now()-started,
    issueError};
}
