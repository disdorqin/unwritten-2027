/** Exact missing town-side strip of the original 1m grid. Output only;
 * persist its reviewed bytes through the authorized file writer. No added
 * height, road, gate or authority. Clip the original terrain triangles at
 * the existing town-core west bound, keeping the original face palette. */
import {createTerrainGrid,gridStep} from '../../voxel-tavern/town-blockout/terrain.ts';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
const sha=b=>createHash('sha256').update(b).digest('hex'),encode=x=>JSON.stringify(x)+'\n';
const grid=createTerrainGrid(),west=0,east=1.8,south=140,north=220;
if(gridStep!==1)throw Error('original terrain grid revision changed');
const prefix='/models/world-v4/legacy/original-town-west-seam-r1/';
const assetId='uw.town.original-west-seam.01',chunkId='original-town-west-seam';
const linear=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const palette=['d8e1ef','9a887c','bcac97','c7b795','78b8d9'].map(hex=>[0,2,4].map(i=>linear(parseInt(hex.slice(i,i+2),16)/255)));
const positions=[],normals=[],colors=[],vertices=[],triangles=[];
const point=i=>[i%grid.gridWidth,Math.floor(i/grid.gridWidth),grid.elevation[i]];
const cross=(a,b,c)=>{const u=b.map((x,i)=>x-a[i]),v=c.map((x,i)=>x-a[i]);const n=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]],l=Math.hypot(...n);return n.map(x=>x/l)};
function clip(poly){
 const out=[];for(let j=0;j<poly.length;j++){const a=poly[j],b=poly[(j+1)%poly.length],ai=a[0]<=east,bi=b[0]<=east;
  if(ai)out.push(a);if(ai!==bi){const t=(east-a[0])/(b[0]-a[0]);out.push([east,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t]);}
 }return out;
}
function face(a,b,c,variation){
 const s0=grid.surfaces[a],s1=grid.surfaces[b],s2=grid.surfaces[c],s=s0===s1||s0===s2?s0:s1===s2?s1:0;
 const color=palette[s].map(x=>x*(1-variation*(s===0?.027:.018)));
 const p=clip([point(a),point(b),point(c)]);
 for(let i=1;i+1<p.length;i++){
  const t=[p[0],p[i],p[i+1]],v=t.map(([e,n,h])=>[e,h,-n]),normal=cross(...v),index=vertices.length;
  if(!normal.every(Number.isFinite)||normal[1]<=0)throw Error('degenerate source face');
  vertices.push(...t);triangles.push([index,index+1,index+2]);
  for(const q of v){positions.push(...q);normals.push(...normal);colors.push(...color);}
 }
}
for(let n=south;n<north;n++)for(let e=0;e<2;e++){
 const a=n*grid.gridWidth+e,b=a+1,c=a+grid.gridWidth,d=c+1,v=Math.sin(e*83.01+n*39.17)+1;
 face(a,b,c,v);face(b,d,c,v);
}
const f32=a=>Buffer.from(Float32Array.from(a).buffer);
const parts=[f32(positions),f32(normals),f32(colors)],bin=Buffer.concat(parts);
const bounds={min:[west,south,Math.min(...vertices.map(p=>p[2]))],max:[east,north,Math.max(...vertices.map(p=>p[2]))]};
const visual=encode({asset:{version:'2.0',generator:'Original town grid, exact west seam clip'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1,COLOR_0:2},material:0}]}],materials:[{pbrMetallicRoughness:{baseColorFactor:[1,1,1,1],metallicFactor:0,roughnessFactor:1}}],buffers:[{byteLength:bin.length,uri:'data:application/octet-stream;base64,'+bin.toString('base64')}],bufferViews:parts.map((b,i)=>({buffer:0,byteOffset:parts.slice(0,i).reduce((n,p)=>n+p.length,0),byteLength:b.length,target:34962})),accessors:parts.map((b,i)=>({bufferView:i,componentType:5126,count:b.length/12,type:'VEC3',...(i===0?{min:[west,bounds.min[2],-north],max:[east,bounds.max[2],-south]}:{})}))});
const collision=encode({schemaVersion:2,assetId,source:'Original town terrain grid exact clipped triangles',frame:{space:'world',axes:'ENH'},floors:[],colliders:[],surfaces:[{id:'canonical-town-seam',vertices,triangles}]});
const pin=(uri,text,kind)=>({uri,kind,bytes:Buffer.byteLength(text),sha256:sha(text)});
const v=pin(prefix+'strip.gltf',visual,'V'),s=pin(prefix+'strip.collision.json',collision,'S');
const asset={assetId,kind:'fixed-static',revision:sha(encode([v,s])),visual:{materialFamily:'original-town-terrain',lods:[{level:0,uri:v.uri,byteLength:v.bytes,sha256:v.sha256}],bounds},collision:{uri:s.uri,byteLength:s.bytes,sha256:s.sha256,supportRequired:true}};
const registry={schemaVersion:1,domainId:'town',chunks:[{chunkId,domainId:'town',bounds,assetIds:[assetId],instances:[{instanceId:chunkId+'.ground',assetId,domainId:'town',chunkId,transform:{position:[0,0,0],rotation:[0,0,0,1],scale:[1,1,1]}}]}],sharedAssets:{[assetId]:asset},sharedAssetDigests:{[assetId]:sha(encode(asset))}};
const sourceFiles=['tools/voxel-tavern/town-blockout/terrain.ts','tools/voxel-tavern/town-blockout/terrain-mesh.ts'].map(path=>({path,sha256LF:sha(readFileSync(path,'utf8').replaceAll('\r\n','\n'))}));
const r=encode(registry),manifest=encode({schemaVersion:1,sourceFiles,bounds,triangles:triangles.length,registry,visual:v,collision:s,registrySha256:sha(r)});
if(process.argv.includes('--verify')){
 for(const [name,text] of [['strip.gltf',visual],['strip.collision.json',collision],['manifest.json',manifest]])if(sha(readFileSync('public'+prefix+name,'utf8').replaceAll('\r\n','\n'))!==sha(text))throw Error('seam source drift '+name);
 console.log(JSON.stringify({triangles:triangles.length,visualBytes:v.bytes,supportBytes:s.bytes,manifestSha256:sha(manifest),bounds}));
}else if(process.argv.includes('--part')){
 const i=process.argv.indexOf('--part'),name=process.argv[i+1],offset=Number(process.argv[i+2]);
 const file={'strip.gltf':visual,'strip.collision.json':collision,'manifest.json':manifest}[name];
 if(!file||!Number.isSafeInteger(offset)||offset<0)throw Error('bad part');
 console.log(JSON.stringify({content:file.slice(offset,offset+16000),length:file.length}));
}else console.log(JSON.stringify({triangles:triangles.length,visualBytes:v.bytes,supportBytes:s.bytes,manifestSha256:sha(manifest),bounds}));
