/** Native PlayCanvas presentation of the ORIGINAL 3.x terrain height grid.
 * No new S provider, no fake flat ground, no second authority. The source
 * samples are the very arrays used by legacy-town-terrain.ts. Near cells
 * use identical 1m triangle splits; distant 8m fans retain every perimeter
 * vertex, matching the original terrain-mesh resident strategy. */
import {Entity,Mesh,MeshInstance,StandardMaterial,type Application} from 'playcanvas';
import {worldBounds,gridStep,type TerrainGridSamples} from '../../../../tools/voxel-tavern/town-blockout/terrain';
const span=64;
const width=worldBounds.width/gridStep+1,depth=worldBounds.depth/gridStep+1;
const palette=[[216,225,239],[154,136,124],[188,172,151],[199,183,149],[120,184,217]];
type Rect={west:number;east:number;south:number;north:number};
type Tile={id:string;rect:Rect};
type Owner={id:string;scope:Rect};
export function buildLegacyTownGroundTile(samples:TerrainGridSamples,rect:Rect,detailed:boolean,excluded?:(e:number,n:number)=>boolean){
 const {west,east,south,north}=rect;
 if(gridStep!==1||samples.elevation.length!==width*depth||samples.surfaces.length!==width*depth||
 ![west,east,south,north].every(Number.isInteger)||west<0||south<0||east>worldBounds.width||north>worldBounds.depth||east<=west||north<=south||east-west>span||north-south>span)throw Error('invalid original terrain tile');
 const columns=east-west+1,rows=north-south+1;
 const dense=detailed?new Uint16Array(columns*rows):undefined,map=detailed?undefined:new Map<number,number>();
 const positions:number[]=[],normals:number[]=[],colors:number[]=[],indices:number[]=[];
 const id=(e:number,n:number)=>n*width+e;
 const h=(e:number,n:number)=>samples.elevation[id(Math.max(0,Math.min(worldBounds.width,e)),Math.max(0,Math.min(worldBounds.depth,n)))]!;
 function vertex(e:number,n:number){
  const k=id(e,n),slot=(n-south)*columns+(e-west);if(dense){const cached=dense[slot]!;if(cached)return cached-1}else{const old=map!.get(k);if(old!==undefined)return old;}
  const i=positions.length/3,level=h(e,n),dx=(h(e+1,n)-h(e-1,n))/2,dn=(h(e,n+1)-h(e,n-1))/2,l=Math.hypot(dx,1,dn),rgb=palette[samples.surfaces[k]!]??palette[0]!;
  positions.push(e-west,level,-(n-south));normals.push(-dx/l,1/l,dn/l);
  const shade=1-.025*(1+Math.sin(e*83.01+n*39.17));
  colors.push(Math.round(rgb[0]!*shade),Math.round(rgb[1]!*shade),Math.round(rgb[2]!*shade),255);if(dense)dense[slot]=i+1;else map!.set(k,i);return i;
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
 return {positions:new Float32Array(positions),normals:new Float32Array(normals),colors:new Uint8Array(colors),indices:new Uint16Array(indices)};
}
const overlap=(a:Rect,b:Rect)=>a.west<b.east&&a.east>b.west&&a.south<b.north&&a.north>b.south;
const distance=(a:Rect,e:number,n:number)=>Math.hypot(Math.max(a.west-e,0,e-a.east),Math.max(a.south-n,0,n-a.north));
/** One shared material, bounded near precision, incremental far presentation.
 * Ownership follows mounted original town resource leases. A mounted ridge
 * replaces its actual cells, never an entire rectangular footprint. */
export function createLegacyTownGroundVisual(app:Application,samples:TerrainGridSamples,bounds:Rect){
 const root=new Entity('original-town-ground-visual');root.enabled=false;app.root.addChild(root);
 const material=new StandardMaterial();material.diffuse.set(1,1,1);material.diffuseVertexColor=true;material.useMetalness=false;material.gloss=.08;material.update();
 const tiles:Tile[]=[];
 for(let n=Math.max(0,Math.floor(bounds.south/span)*span);n<Math.min(worldBounds.depth,bounds.north);n+=span)for(let e=Math.max(0,Math.floor(bounds.west/span)*span);e<Math.min(worldBounds.width,bounds.east);e+=span)
  tiles.push({id:e+','+n,rect:{west:e,east:Math.min(e+span,worldBounds.width,Math.ceil(bounds.east)),south:n,north:Math.min(n+span,worldBounds.depth,Math.ceil(bounds.north))}});
 const live=new Map<string,{entity:Entity;mesh?:Mesh;detailed:boolean;ownerKey:string}>();
 let owners:Owner[]=[],ridgeOwns:((e:number,n:number)=>boolean)|undefined,enabled=false,disposed=false;
 function remove(id:string){const old=live.get(id);if(!old)return;live.delete(id);old.entity.destroy();old.mesh?.destroy();}
 function setOwners(mask:typeof ridgeOwns,active:Owner[]){ridgeOwns=mask;owners=active;}
 function setMounted(value:boolean){
  if(disposed||enabled===value)return;enabled=value;root.enabled=value;
  if(!value)for(const id of [...live.keys()])remove(id);
 }
 const tilesAt=(e:number,n:number)=>tiles.filter(t=>e>=t.rect.west&&e<=t.rect.east&&n>=t.rect.south&&n<=t.rect.north);
 const coversAt=(e:number,n:number)=>tilesAt(e,n).length>0;
 function readyAt(e:number,n:number,radius=0){if(!enabled)return false;return tilesAt(e,n).some(t=>live.get(t.id)?.detailed===true)&&(!radius||tiles.filter(t=>distance(t.rect,e,n)<radius).every(t=>live.get(t.id)?.detailed===true));}
 function step(e:number,n:number,domain:string){
  if(!enabled||disposed)return;
  const focus=domain==='town';
  // Select the same stable minimum as the former map/filter/sort without
  // allocating or sorting 110 per-tile rows on each render tick.
  let t:Tile|undefined,detailed=false,key='',selected:Owner[]=[],best=Infinity;
  for(const tile of tiles){
   const old=live.get(tile.id),d=distance(tile.rect,e,n),detail=focus&&(d<72||(old?.detailed===true&&d<104));
   const touched=owners.length?owners.filter(x=>overlap(x.scope,tile.rect)):undefined;
   const ownerKey=touched?.length?touched.map(x=>x.id).sort().join('|'):'';
   if(old&&old.detailed===detail&&old.ownerKey===ownerKey)continue;
   const rank=(d===0?-10000:detail?-1000:0)+d;if(rank>=best)continue;
   best=rank;t=tile;key=ownerKey;detailed=detail;selected=touched??[];
  }
  if(!t)return;
  const mask=ridgeOwns&&selected.length?(x:number,z:number)=>ridgeOwns!(x,z)&&selected.some(o=>x>=o.scope.west&&x<o.scope.east&&z>=o.scope.south&&z<o.scope.north):undefined;
  const data=buildLegacyTownGroundTile(samples,t.rect,detailed,mask),entity=new Entity('canonical-town-terrain:'+t.id);let mesh:Mesh|undefined;
  try{entity.setLocalPosition(t.rect.west,0,-t.rect.south);if(data.indices.length){
    mesh=new Mesh(app.graphicsDevice);mesh.setPositions(data.positions);mesh.setNormals(data.normals);mesh.setColors32(data.colors);mesh.setIndices(data.indices);mesh.update();
    entity.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,entity)],castShadows:false,receiveShadows:true});
   }
   root.addChild(entity);remove(t.id);live.set(t.id,{entity,mesh,detailed,ownerKey:key});
  }catch(e){entity.destroy();mesh?.destroy();throw e;}
 }
 function destroy(){if(disposed)return;disposed=true;for(const id of [...live.keys()])remove(id);root.destroy();material.destroy();}
 return {root,setMounted,setOwners,coversAt,readyAt,step,destroy,count:()=>live.size};
}
