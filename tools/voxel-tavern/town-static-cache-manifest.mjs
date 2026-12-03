import {createHash} from 'node:crypto';

const releaseId=/^[a-f0-9]{40}$/;
const assetPath=/^assets\/[A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8,64}\.(?:m?js|css|wasm|png|jpe?g|webp|avif|svg|woff2?|glb|ktx2|mp3|ogg|wav|webm|mp4)$/;
const maxFile=4*2**20;
const earlyTownImports=new Set(['town-panel','town-a32-terrain-preload','viewer']);

export function makeTownStaticCacheManifest(bundle,release) {
  if(!releaseId.test(release??''))return null;
  const assets=[];
  for(const [name,item] of Object.entries(bundle).sort(([x],[y])=>x.localeCompare(y))){
    // Only files emitted by this Rollup build, never copied public/ files.
    if(name!==item.fileName||!assetPath.test(name))continue;
    const data=Buffer.from(item.type==='chunk'?item.code:item.source);
    if(!data.byteLength||data.byteLength>maxFile)continue;
    assets.push({path:'/'+name,bytes:data.byteLength,sha256:createHash('sha256').update(data).digest('hex')});
  }
  if(assets.length>2048)return null;
  const sizes=new Map(assets.map(a=>[a.path,a.bytes]));
  const queue=Object.values(bundle).filter(x=>x.type==='chunk'&&x.isEntry&&
    (x.name==='townBlockout'||x.facadeModuleId?.replaceAll('\\','/').endsWith('/town-blockout.html'))).map(x=>x.fileName);
  const entry=[],seen=new Set();
  let bytes=0;
  while(queue.length&&entry.length<12){
    const name=queue.shift();
    if(seen.has(name))continue;
    seen.add(name);
    const row=bundle[name], size=sizes.get('/'+name);
    if(size&&/\.(?:m?js|css)$/.test(name)&&bytes+size<=12*2**20){
      entry.push('/'+name);bytes+=size;
    }
    if(row?.type==='chunk'){
      queue.push(...row.imports,...(row.viteMetadata?.importedCss??[]));
      if(row.isEntry)queue.push(...row.dynamicImports.filter(id=>earlyTownImports.has(bundle[id]?.name)));
    }
  }
  return {schema:1,release,assets,entry};
}

export function townStaticCacheManifest(release) {
  return {
    name:'town-static-cache-manifest',
    apply:'build',
    generateBundle:{order:'post',handler(_options,bundle){
      const manifest=makeTownStaticCacheManifest(bundle,release);
      if(!manifest)return;
      const source=JSON.stringify(manifest);
      if(Buffer.byteLength(source)>256*1024)return;
      this.emitFile({type:'asset',fileName:'town-static-cache-manifest.json',source});
    }},
  };
}
