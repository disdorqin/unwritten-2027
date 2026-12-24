/** Native PlayCanvas presentation of the ORIGINAL 3.x terrain height grid.
 * No new S provider, no fake flat ground, no second authority. The source
 * samples are the very arrays used by legacy-town-terrain.ts. Near cells
 * use identical 1m triangle splits; distant 8m fans retain every perimeter
 * vertex, matching the original terrain-mesh resident strategy. */
import {Entity,Mesh,MeshInstance,StandardMaterial,SEMANTIC_COLOR,TYPE_UINT8,type Application} from 'playcanvas';
import {createTerrainGrid,layout,waterHeight,worldBounds,gridStep,type TerrainGridSamples} from '../../../../tools/voxel-tavern/town-blockout/terrain';
import {createTownWater} from '../../../../tools/voxel-tavern/town-blockout/town-water';
import {advanceWeatherCover} from '../../../../tools/voxel-tavern/town-blockout/town-weather';
const span=64;
const width=worldBounds.width/gridStep+1,depth=worldBounds.depth/gridStep+1;
const palette=[[216,225,239],[154,136,124],[188,172,151],[199,183,149],[120,184,217]];
const snowLinear=[.93,.96,1];
const terrainSrgbLinear=Float64Array.from({length:256},(_,i)=>{
 const v=i/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;
});
let terrainSnowLutCover=-1;
// One bounded cache across tiles; one row per actually used retention byte.
const terrainSnowRows:Array<Uint8Array|undefined>=Array(256);
function terrainSnowRow(retention:number,cover:number){
 const existing=terrainSnowRows[retention];if(existing)return existing;
 const row=new Uint8Array(768),t=retention/255*cover;
 for(let c=0;c<3;c++)for(let i=0;i<256;i++){
  const base=terrainSrgbLinear[i]!,v=base+(snowLinear[c]!-base)*t;
  row[c*256+i]=Math.round(255*(v<=.0031308?12.92*v:1.055*v**(1/2.4)-.055));
 }
 return terrainSnowRows[retention]=row;
}
/** Reproduce A's linear vertex-shader mix; encode once for B's UINT8
 * vertex colors, which PlayCanvas decodes before interpolation. */
export function blendTerrainSnowColors(colors:Uint8Array,snow:Uint8Array,cover:number){
 if(colors.length%4||snow.length*4!==colors.length)throw Error('invalid original snow retention mask');
 const amount=Math.max(0,Math.min(1,Number.isFinite(cover)?cover:0)),out=colors.slice();
 if(amount===0)return out;
 if(amount!==terrainSnowLutCover){terrainSnowRows.fill(undefined);terrainSnowLutCover=amount;}
 for(let i=0;i<snow.length;i++){
  const retention=snow[i]!;if(!retention)continue;
  const row=terrainSnowRow(retention,amount),j=i*4;
  out[j]=row[colors[j]!]!;out[j+1]=row[256+colors[j+1]!]!;out[j+2]=row[512+colors[j+2]!]!;
 }
 return out;
}
/** The locked PlayCanvas mesh builder emits separate contiguous vertex
 * streams. Weather changes COLOR only; retain exact byte values and upload
 * only that stream on WebGL2/WebGPU. Other formats keep the original path. */
export function updateTerrainSnowColors(mesh:Mesh,colors:Uint8Array):number{
 const vb=mesh.vertexBuffer,format=vb?.getFormat(),color=format?.elements.find(e=>e.name===SEMANTIC_COLOR);
 if(vb&&format&&!format.interleaved&&color&&color.dataType===TYPE_UINT8&&color.normalize&&
  color.numComponents===4&&color.stride===4&&colors.byteLength===vb.numVertices*4&&
  color.offset%4===0&&color.offset>=0&&color.offset+colors.byteLength<=vb.numBytes){
  const storage=vb.lock();
  const bytes=ArrayBuffer.isView(storage)?new Uint8Array(storage.buffer,storage.byteOffset,storage.byteLength):new Uint8Array(storage);
  if(bytes.byteLength===vb.numBytes){
   bytes.set(colors,color.offset);
   vb.unlock(color.offset,colors.byteLength);
   return colors.byteLength;
  }
 }
 mesh.setColors32(colors);mesh.update();
 return mesh.vertexBuffer?.numBytes??0;
}
type Rect={west:number;east:number;south:number;north:number};
type Tile={id:string;rect:Rect;owners:Owner[];ownerKey:string};
type Owner={id:string;scope:Rect};
export function buildLegacyTownGroundTile(samples:TerrainGridSamples,rect:Rect,detailed:boolean,excluded?:(e:number,n:number)=>boolean){
 const {west,east,south,north}=rect;
 if(gridStep!==1||samples.elevation.length!==width*depth||samples.surfaces.length!==width*depth||
 ![west,east,south,north].every(Number.isInteger)||west<0||south<0||east>worldBounds.width||north>worldBounds.depth||east<=west||north<=south||east-west>span||north-south>span)throw Error('invalid original terrain tile');
 const columns=east-west+1,rows=north-south+1;
 const dense=detailed?new Uint16Array(columns*rows):undefined,map=detailed?undefined:new Map<number,number>();
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],snow:number[]=[],indices:number[]=[];
 const id=(e:number,n:number)=>n*width+e;
 const h=(e:number,n:number)=>samples.elevation[id(Math.max(0,Math.min(worldBounds.width,e)),Math.max(0,Math.min(worldBounds.depth,n)))]!;
 function vertex(e:number,n:number){
  const k=id(e,n),slot=(n-south)*columns+(e-west);if(dense){const cached=dense[slot]!;if(cached)return cached-1}else{const old=map!.get(k);if(old!==undefined)return old;}
  const i=positions.length/3,level=h(e,n),dx=(h(e+1,n)-h(e-1,n))/2,dn=(h(e,n+1)-h(e,n-1))/2,l=Math.hypot(dx,1,dn),rgb=palette[samples.surfaces[k]!]??palette[0]!;
  positions.push(e-west,level,-(n-south));normals.push(-dx/l,1/l,dn/l);
  const variation=.025*(1+Math.sin(e*83.01+n*39.17)),shade=1-variation;
  colors.push(Math.round(rgb[0]!*shade),Math.round(rgb[1]!*shade),Math.round(rgb[2]!*shade),255);
  // Baked per-vertex equivalent of the original triangle snowRetention mask:
  // natural snow gathers most, packed surface half, water/roads stay clear.
  const surface=samples.surfaces[k]!;
  const retention=surface===0?Math.round(211+17*variation):surface===1?Math.round(43+12*variation):surface===2?27:surface===3?18:0;
  snow.push(level>waterHeight+.08?retention:0);
  if(dense)dense[slot]=i+1;else map!.set(k,i);return i;
 }
 function cell(e:number,n:number){if(excluded?.(e,n))return;const a=vertex(e,n),b=vertex(e+1,n),c=vertex(e,n+1),d=vertex(e+1,n+1);indices.push(a,b,c,b,d,c);}
 if(detailed){for(let n=south;n<north;n++)for(let e=west;e<east;e++)cell(e,n);}
 else for(let n=south;n<north;n+=8)for(let e=west;e<east;e+=8){
  const r=Math.min(e+8,east),t=Math.min(n+8,north);let mixed=false;
  if(excluded)for(let j=n;j<t&&!mixed;j++)for(let i=e;i<r;i++)if(excluded(i,j)){mixed=true;break;}
  if(mixed||r-e<2||t-n<2){for(let j=n;j<t;j++)for(let i=e;i<r;i++)cell(i,j);continue;}
  const edge:number[]=[];
  for(let i=e;i<r;i++)edge.push(vertex(i,n));for(let j=n;j<t;j++)edge.push(vertex(r,j));
  for(let i=r;i>e;i--)edge.push(vertex(i,t));for(let j=t;j>n;j--)edge.push(vertex(e,j));
  const center=vertex(Math.floor((e+r)/2),Math.floor((n+t)/2));
  for(let i=0;i<edge.length;i++)indices.push(center,edge[i]!,edge[(i+1)%edge.length]!);
 }
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),colors:new Uint8Array(colors),snow:new Uint8Array(snow),indices:new Uint16Array(indices)};
}
/** Restore the original 3.x water surface, which 4.0 only carried as a
 * terrain colour. Same river shoreline source, same inlet segment, same
 * unlit #315975 colour and the same flat waterHeight plane. No new S, no
 * collision, no second terrain owner; the mesh follows the town visual root. */
export function buildOriginalTownWaterVisual(samples:TerrainGridSamples){
 const sections=createTownWater(createTerrainGrid({samples})).sections;
 const positions:number[]=[];
 for(let i=1;i<sections.length;i++){
  const a=sections[i-1]!,b=sections[i]!;
  positions.push(a.left,waterHeight,-a.n,a.right,waterHeight,-a.n,b.left,waterHeight,-b.n,
   a.right,waterHeight,-a.n,b.right,waterHeight,-b.n,b.left,waterHeight,-b.n);
 }
 const [[ax,an],[bx,bn]]=layout.lake.inlet as [[number,number],[number,number]];
 const dx=bx-ax,dn=bn-an,len=Math.hypot(dx,dn);
 if(len>0){
  const ux=dx/len,uz=-dn/len,wx=dn/len,wz=dx/len;
  const cx=(ax+bx)/2,cz=-(an+bn)/2,halfLength=len/2,halfWidth=7.9/2;
  const corner=(su:number,sw:number):number[]=>[cx+su*halfLength*ux+sw*halfWidth*wx,waterHeight,cz+su*halfLength*uz+sw*halfWidth*wz];
  const c0=corner(-1,-1),c1=corner(1,-1),c2=corner(-1,1),c3=corner(1,1);
  positions.push(...c0,...c2,...c1,...c1,...c2,...c3);
 }
 const normals=new Float32Array(positions.length);
 for(let i=1;i<normals.length;i+=3)normals[i]=1;
 return {positions:new Float32Array(positions),normals,triangles:positions.length/9};
}
const visuals=new WeakMap<Application,{setSnowWeather:(weather:{targetCover:number;pilingRate:number}|undefined,active:boolean)=>void}>();
/** Read-only presentation hook for the already-owned town ground. The
 * environment host drives it; no second snow authority or gameplay field. */
export function townGroundVisualFor(app:Application){return visuals.get(app)}
const overlap=(a:Rect,b:Rect)=>a.west<b.east&&a.east>b.west&&a.south<b.north&&a.north>b.south;
const distance=(a:Rect,e:number,n:number)=>Math.hypot(Math.max(a.west-e,0,e-a.east),Math.max(a.south-n,0,n-a.north));
/** Immutable 64m source tile footprints. Keep inclusive boundary ownership,
 * truncated cells and strict-radius behavior of the original linear query. */
export function createLegacyGroundTileIndex<T extends {rect:Rect}>(tiles:readonly T[]){
 const rows=new Map<number,Map<number,T>>();
 let minE=Infinity,maxE=-Infinity,minN=Infinity,maxN=-Infinity;
 for(const tile of tiles){
  const e=tile.rect.west/span,n=tile.rect.south/span;
  if(!Number.isInteger(e)||!Number.isInteger(n)||tile.rect.east>tile.rect.west+span||tile.rect.north>tile.rect.south+span)throw Error('invalid fixed ground cell');
  let row=rows.get(n);if(!row)rows.set(n,row=new Map());
  if(row.has(e))throw Error('duplicate fixed ground cell');row.set(e,tile);
  minE=Math.min(minE,e);maxE=Math.max(maxE,e);minN=Math.min(minN,n);maxN=Math.max(maxN,n);
 }
 function at(e:number,n:number):T[]{
  if(!Number.isFinite(e)||!Number.isFinite(n))return [];
  const ec=Math.floor(e/span),nc=Math.floor(n/span),out:T[]=[];
  if(ec<minE||nc<minN||ec>maxE+1||nc>maxN+1)return out;
  for(let y=nc-(n===nc*span?1:0);y<=nc;y++)for(let x=ec-(e===ec*span?1:0);x<=ec;x++){
   const t=rows.get(y)?.get(x);if(t&&e>=t.rect.west&&e<=t.rect.east&&n>=t.rect.south&&n<=t.rect.north)out.push(t);
  }return out;
 }
 function within(e:number,n:number,radius:number):T[]{
  if(!Number.isFinite(e)||!Number.isFinite(n)||!(radius>0))return [];
  const out:T[]=[];
  const lower=(value:number)=>{const cell=Math.floor(value/span);return cell-(value===cell*span?1:0);};
  const left=Math.max(minE,lower(e-radius)),right=Math.min(maxE,Math.floor((e+radius)/span));
  const bottom=Math.max(minN,lower(n-radius)),top=Math.min(maxN,Math.floor((n+radius)/span));
  for(let y=bottom;y<=top;y++)for(let x=left;x<=right;x++){
   const t=rows.get(y)?.get(x);if(t&&distance(t.rect,e,n)<radius)out.push(t);
  }return out;
 }
 return {at,within};
}

/** One shared material, bounded near precision, incremental far presentation.
 * Ownership follows mounted original town resource leases. A mounted ridge
 * replaces its actual cells, never an entire rectangular footprint. */
export function createLegacyTownGroundVisual(app:Application,samples:TerrainGridSamples,bounds:Rect){
 const root=new Entity('original-town-ground-visual');root.enabled=false;app.root.addChild(root);
 const material=new StandardMaterial();material.diffuse.set(1,1,1);material.diffuseVertexColor=true;
 // The original palette is authored in sRGB bytes. PlayCanvas consumes
 // vertex COLOR as linear by default, which washed the day terrain to white.
 // Its native gamma flag performs the same sRGB->linear read as 3.x.
 material.vertexColorGamma=true;material.useMetalness=false;material.gloss=.08;material.update();
 const water=new StandardMaterial();water.useLighting=false;
 water.diffuse.set(0x31/255,0x59/255,0x75/255);water.emissive.set(0x31/255,0x59/255,0x75/255);water.update();
 const waterVisual=new Entity('original-town-water-visual');root.addChild(waterVisual);
 const waterData=buildOriginalTownWaterVisual(samples);
 const waterMesh=new Mesh(app.graphicsDevice);waterMesh.setPositions(waterData.positions);waterMesh.setNormals(waterData.normals);waterMesh.update();
 const waterEntity=new Entity('original-town-river-and-inlet');
 waterEntity.addComponent('render',{meshInstances:[new MeshInstance(waterMesh,water,waterEntity)],castShadows:false,receiveShadows:false});
 waterVisual.addChild(waterEntity);
 const tiles:Tile[]=[];
 for(let n=Math.max(0,Math.floor(bounds.south/span)*span);n<Math.min(worldBounds.depth,bounds.north);n+=span)for(let e=Math.max(0,Math.floor(bounds.west/span)*span);e<Math.min(worldBounds.width,bounds.east);e+=span)
  tiles.push({owners:[],ownerKey:'',id:e+','+n,rect:{west:e,east:Math.min(e+span,worldBounds.width,Math.ceil(bounds.east)),south:n,north:Math.min(n+span,worldBounds.depth,Math.ceil(bounds.north))}});
 const live=new Map<string,{entity:Entity;mesh?:Mesh;rawColors?:Uint8Array;snow?:Uint8Array;detailed:boolean;ownerKey:string}>();
 let ridgeOwns:((e:number,n:number)=>boolean)|undefined,enabled=false,disposed=false;
 let snowCover=0,lastAppliedSnow=0,lastWeatherAt=Date.now();
 function remove(id:string){const old=live.get(id);if(!old)return;live.delete(id);old.entity.destroy();old.mesh?.destroy();}
 // Ownership changes on lease sync, not on every camera frame.
 let settled:{east:number;north:number;focus:boolean}|undefined;
 let lastOwners:Owner[]=[];
 function setOwners(mask:typeof ridgeOwns,active:Owner[]){
  // The streaming host calls this even on unchanged residency ticks. Only a
  // different source mask or owner footprint invalidates settled geometry.
  if(mask===ridgeOwns&&active.length===lastOwners.length&&active.every((o,i)=>{
   const p=lastOwners[i]!;
   return o.id===p.id&&o.scope.west===p.scope.west&&o.scope.east===p.scope.east&&
    o.scope.south===p.scope.south&&o.scope.north===p.scope.north;
  }))return;
  lastOwners=active.map(o=>({id:o.id,scope:{...o.scope}}));
  settled=undefined;
  ridgeOwns=mask;
  for(const t of tiles){
   t.owners=active.filter(x=>overlap(x.scope,t.rect));
   t.ownerKey=t.owners.map(x=>x.id).sort().join('|');
  }
 }
 function setMounted(value:boolean){
  if(disposed||enabled===value)return;settled=undefined;enabled=value;root.enabled=value;
  if(!value)for(const id of [...live.keys()])remove(id);
 }
 const tileIndex=createLegacyGroundTileIndex(tiles);
 const tilesAt=tileIndex.at;
 const coversAt=(e:number,n:number)=>tilesAt(e,n).length>0;
 function readyAt(e:number,n:number,radius=0){if(!enabled)return false;return tilesAt(e,n).some(t=>live.get(t.id)?.detailed===true)&&(!radius||tileIndex.within(e,n,radius).every(t=>live.get(t.id)?.detailed===true));}
 function step(e:number,n:number,domain:string){
  if(!enabled||disposed)return;
  const focus=domain==='town';
  if(settled&&settled.east===e&&settled.north===n&&settled.focus===focus)return;
  settled=undefined;
  // Select the same stable minimum as the former map/filter/sort without
  // allocating or sorting 110 per-tile rows on each render tick.
  let t:Tile|undefined,detailed=false,key='',selected:Owner[]=[],best=Infinity;
  for(const tile of tiles){
   const old=live.get(tile.id),d=distance(tile.rect,e,n),detail=focus&&(d<72||(old?.detailed===true&&d<104));
   const {owners:touched,ownerKey}=tile;
   if(old&&old.detailed===detail&&old.ownerKey===ownerKey)continue;
   const rank=(d===0?-10000:detail?-1000:0)+d;if(rank>=best)continue;
   best=rank;t=tile;key=ownerKey;detailed=detail;selected=touched;
  }
  if(!t){settled={east:e,north:n,focus};return;}
  const mask=ridgeOwns&&selected.length?(x:number,z:number)=>ridgeOwns!(x,z)&&selected.some(o=>x>=o.scope.west&&x<o.scope.east&&z>=o.scope.south&&z<o.scope.north):undefined;
  const data=buildLegacyTownGroundTile(samples,t.rect,detailed,mask),entity=new Entity('canonical-town-terrain:'+t.id);let mesh:Mesh|undefined;
  try{entity.setLocalPosition(t.rect.west,0,-t.rect.south);if(data.indices.length){
    mesh=new Mesh(app.graphicsDevice);mesh.setPositions(data.positions);mesh.setNormals(data.normals);
    mesh.setColors32(blendTerrainSnowColors(data.colors,data.snow,snowCover));mesh.setIndices(data.indices);mesh.update();
    entity.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,entity)],castShadows:false,receiveShadows:true});
   }
   root.addChild(entity);remove(t.id);live.set(t.id,{entity,mesh,rawColors:data.colors,snow:data.snow,detailed,ownerKey:key});
  }catch(e){entity.destroy();mesh?.destroy();throw e;}
 }
 function setSnowWeather(weather:{targetCover:number;pilingRate:number}|undefined,_active:boolean){
  if(disposed)return;
  const now=Date.now(),dt=Math.max(0,Math.min(1,(now-lastWeatherAt)/1000));lastWeatherAt=now;
  snowCover=advanceWeatherCover(snowCover,dt,weather??{targetCover:0,pilingRate:0});
  if(Math.abs(snowCover-lastAppliedSnow)<.02)return;
  lastAppliedSnow=snowCover;
  for(const tile of live.values())if(tile.mesh&&tile.rawColors&&tile.snow){
   updateTerrainSnowColors(tile.mesh,blendTerrainSnowColors(tile.rawColors,tile.snow,snowCover));
  }
 }
 const controller={setSnowWeather};
 visuals.set(app,controller);
 function destroy(){if(disposed)return;disposed=true;if(visuals.get(app)===controller)visuals.delete(app);for(const id of [...live.keys()])remove(id);root.destroy();material.destroy();waterMesh.destroy();water.destroy();}
 return {root,setMounted,setOwners,coversAt,readyAt,step,setSnowWeather,destroy,count:()=>live.size,waterTriangles:()=>waterData.triangles};
}
