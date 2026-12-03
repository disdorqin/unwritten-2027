import {FrontSide, InstancedMesh, Material, Mesh, PointLight} from 'three';

const targets = new Map([
  ['za36-dressing-trail','scorch'],
  ['za36-dressing-floor','ice'],
]);

/** Production scene pass, but no draw. Match a nominated replay camera/mask.
 * Caller only invokes behind opt-in entry/controlled transit, never in
 * scene.onBeforeRender or in a playing frame. */
export function createNamedCraterPrewarm(){
  let lastIssue=null, epoch=0;
  function clear(){epoch++;}
  function attempt({renderer,scene,camera,exclusions,budgetMs=2500,now=()=>performance.now()}){
    const reason=code=>({reason:code,ready:[]});
    if(lastIssue||!scene||renderer.getRenderTarget()!==null||renderer.xr.isPresenting)return Promise.resolve(reason('unavailable'));
    const gl=renderer.getContext();
    if(gl.isContextLost()||!gl.getExtension('KHR_parallel_shader_compile'))return Promise.resolve(reason('no-khr'));
    const masks=new Map(exclusions.map(x=>[x.light,x.mask]));
    if(masks.size!==exclusions.length||exclusions.some(x=>x.light.layers.mask!==x.mask))return Promise.resolve(reason('stale-mask'));
    const candidates=[], counts={local:0,external:0,pointLights:0};
    for(const m of exclusions)counts[m.owner==='local'?'local':'external']++;
    scene.traverseVisible(o=>{
      if(!camera.layers.test(o.layers))return;
      if(o instanceof PointLight){if(!masks.has(o))counts.pointLights++;return;}
      const match=targets.has(o.name)?[o.name,targets.get(o.name)]:[...targets].find(([a,b])=>o.name===a+':'+b);
      if(!match||Array.isArray(o.material))return;
      const [name,tag]=match;
      const m=o.material,g=o.geometry;
      if(o.name===name&&m?.name!==tag&&!m?.name?.endsWith(':'+tag))return;
      if(o.constructor!==Mesh&&o.constructor!==InstancedMesh)return;
      if(!m?.isMeshStandardMaterial||m.isMeshPhysicalMaterial||!m.visible||m.transparent||m.side!==FrontSide||
        o.castShadow||Object.keys(g.morphAttributes).length||o.morphTexture||
        m.onBeforeCompile!==Material.prototype.onBeforeCompile||m.customProgramCacheKey!==Material.prototype.customProgramCacheKey)return;
      candidates.push({o,m,g,name,tag});
    });
    if(counts.pointLights!==7)return Promise.resolve({...reason('not-seven-point-mask'),...counts});
    if(candidates.length!==2||new Set(candidates.map(x=>x.name)).size!==2)return Promise.resolve({...reason('target-missing-or-ambiguous'),...counts});
    const started=now(), generation=epoch, issueToken={};
    lastIssue=issueToken;
    const issued=[],errors=[];
    const owned=()=>epoch===generation&&!gl.isContextLost();
    try{
      for(const {light} of exclusions)light.layers.mask=0;
      for(const {o,m,g,name,tag} of candidates){
        if(!owned()||now()-started>=budgetMs)break;
        // Detached descriptor matches instancing, vertex/color and receive-shadow
        // flags. No shader source change, no upload/draw, no detach of live mesh.
        const descriptor=o.constructor===InstancedMesh?new InstancedMesh(g,m,1):new Mesh(g,m);
        if(o.constructor===InstancedMesh)descriptor.instanceColor=o.instanceColor;
        descriptor.receiveShadow=o.receiveShadow;
        descriptor.layers.mask=o.layers.mask;
        try{
          const pending=renderer.compileAsync(descriptor,camera,scene);
          const handle=renderer.properties.get(m).currentProgram;
          issued.push({name,tag,meshId:o.id,materialId:m.id,handle,pending,issueMs:now()-started});
        }catch(e){errors.push(String(e));}
      }
    }finally{
      for(const {light,mask} of exclusions)light.layers.mask=mask;
    }
    let timeout;
    const settled=Promise.all(issued.map(async x=>{
      try{await x.pending;return owned()&&x.handle?.isReady()
        ? {name:x.name,tag:x.tag,meshId:x.meshId,materialId:x.materialId,key:x.handle.cacheKey,issueMs:x.issueMs} : null;
      }catch(e){errors.push(String(e));return null;}
    }));
    const remaining=Math.max(0,budgetMs-(now()-started));
    return Promise.race([settled,new Promise(resolve=>{timeout=setTimeout(()=>resolve(null),remaining);})]).then(value=>{
      clearTimeout(timeout);
      const ready=owned()&&value?value.filter(Boolean):[];
      // one attempted matching pose/session, including fail/timeout.
      return {reason:ready.length===2?'ready':value?'invalid-or-incomplete':'deadline',...counts,
        elapsedMs:now()-started,issued:issued.length,ready,errors};
    });
  }
  return {attempt,clear};
}
