
/** Migrate the original C2 scorch paint onto the original terrain vertices.
 * Their detached .018 m overlay intersects that terrain on steep slopes.
 * Uses the same authored patch footprint, tint, and repeating texture. No S,
 * terrain vertex position, mining props or unrelated material is modified. */
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync,writeFileSync,mkdirSync,existsSync} from 'node:fs';
import {dirname} from 'node:path';
import {Color,Matrix4,SRGBColorSpace,Vector2,Vector3} from 'three';
import {createTerrainGrid,worldBounds} from '../../voxel-tavern/town-blockout/terrain.ts';
import {mountWestCraterRoad} from '../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import {c2CraterMoltenBeadsPlan as plan} from '../../voxel-tavern/town-blockout/town-c2-crater-molten-beads.ts';
import {buildWorkshopSplitVariants} from './encode-workshop-split.mjs';

const sha=b=>createHash('sha256').update(b).digest('hex'),json=o=>Buffer.from(JSON.stringify(o)+'\n');
const old='/models/world-v4/legacy/original-crater-workshop-split-r2/',next=old.replace('-r2/','-r3/');
const read=p=>readFileSync('public'+p),prior=read(old+'manifest.json');
assert.equal(sha(prior),'2aa2ffb4adc24fa8b3390a2b9d9dfbd96138bc683ded08a6fe505c245bfcc2c5');
const manifest=JSON.parse(prior),rows=new Map(manifest.cells.map(row=>[row.chunkId.split('/').at(-1),row]));
const g=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>g.groundHeightAt(0,n));
road.group.updateMatrixWorld(true);
const paint=road.group.getObjectByName('c2-molten-beads-scorched-earth'),ground=road.group.getObjectByName('meteor-crater-walk-mesh');
assert(paint?.isMesh&&ground?.isMesh&&paint.geometry.index.count===7200);
const w0=plan.east-plan.width/2,n0=plan.north-plan.depth/2,cell=(e,n)=>Math.floor((e-w0)*2)+':'+Math.floor((n-n0)*2);
const tint=new Map(),world=new Vector3(),local=new Vector3(),uv=new Vector2(),rgb=new Color();
const pp=paint.geometry.getAttribute('position'),cc=paint.geometry.getAttribute('color');
for(let i=0;i<pp.count;i+=4){
 world.fromBufferAttribute(pp,i).applyMatrix4(paint.matrixWorld);
 tint.set(cell(world.x+.25,-world.z+.25),[cc.getX(i),cc.getY(i),cc.getZ(i)]);
}
assert.equal(tint.size,1200);
const texture=paint.material.map,image=texture.image;
assert.equal(texture.colorSpace,SRGBColorSpace);assert.equal(image.data.length,image.width*image.height*4);texture.updateMatrix();
const texel=(x,y,k)=>image.data[4*(((y%image.height+image.height)%image.height)*image.width+(x%image.width+image.width)%image.width)+k]/255;
function sample(e,n){
 const base=tint.get(cell(e,n));if(!base)return;
 texture.transformUv(uv.set((e-w0)/plan.width,(n-n0)/plan.depth));
 const x=uv.x*image.width-.5,y=uv.y*image.height-.5,ix=Math.floor(x),iy=Math.floor(y),a=x-ix,b=y-iy;
 const s=[0,1,2].map(k=>(1-b)*((1-a)*texel(ix,iy,k)+a*texel(ix+1,iy,k))+b*((1-a)*texel(ix,iy+1,k)+a*texel(ix+1,iy+1,k)));
 rgb.setRGB(s[0],s[1],s[2],SRGBColorSpace);
 return [rgb.r,rgb.g,rgb.b].map((v,i)=>Math.round(Math.min(1,Math.max(0,v*base[i]))*255));
}
const inv=road.group.getObjectByName('meteor-crater-surface').matrixWorld.clone().invert(),m=new Matrix4();
const q=v=>Math.fround(Math.round(v*10000)/10000||0),signature=a=>a.map(p=>p.join(',')).sort().join(';');
const patches=new Map();
const get=k=>{if(!patches.has(k))patches.set(k,{remove:new Map(),paint:new Map()});return patches.get(k);};
function visit(mesh,brush){
 const p=mesh.geometry.getAttribute('position'),idx=mesh.geometry.index;
 m.multiplyMatrices(inv,mesh.matrixWorld);
 for(let i=0;i<(idx?.count??p.count);i+=3){
  const pts=[0,1,2].map(j=>{
   const k=idx?idx.getX(i+j):i+j;local.fromBufferAttribute(p,k).applyMatrix4(m);
   let color;if(brush){world.fromBufferAttribute(p,k).applyMatrix4(mesh.matrixWorld);color=sample(world.x,-world.z);}
   return {v:[local.x,-local.z,local.y],color};
  });
  if(brush&&!pts.some(p=>p.color))continue;
  const cell=[0,1].map(k=>Math.floor(pts.reduce((n,p)=>n+p.v[k]/3,0)/64)).join(':');
  const vs=pts.map(p=>p.v.map(q)),key=signature(vs),row=get(cell);
  if(!brush)row.remove.set(key,1+(row.remove.get(key)??0));
  else row.paint.set(key,new Map(vs.flatMap((v,j)=>pts[j].color?[[v.join(','),pts[j].color]]:[])));
 }
}
visit(paint,false);visit(ground,true);
assert.equal([...patches.values()].flatMap(p=>[...p.remove.values()]).reduce((a,b)=>a+b,0),2400);
const writes=new Map();
for(const [cell,patch] of patches){
 const row=rows.get(cell);assert(row&&patch.remove.size&&patch.paint.size,cell+' must be the original shared terrain owner');
 const former=row.asset.visual.lods[0],source=read(former.uri);assert.equal(sha(source),former.sha256);
 const parts=buildWorkshopSplitVariants(source,patch.remove,patch.paint),lods=parts.map((v,level)=>{
  const uri=next+'split-'+cell.replace(':','.')+'.lod'+level+'.glb';writes.set('public'+uri,v.bytes);
  assert(v.bytes.length<=row.asset.visual.lods[level].byteLength,uri+' must not increase the network budget');
  return {level,uri,sha256:v.sha256,byteLength:v.bytes.length};
 });
 const asset={...row.asset,revision:sha(Buffer.from(JSON.stringify(lods))).slice(0,16),visual:{...row.asset.visual,lods}};
 rows.set(cell,{...row,asset,assetDigest:sha(json(asset)),pins:lods.map(l=>({uri:l.uri,sha256:l.sha256,bytes:l.byteLength}))});
 console.log(JSON.stringify({cell,removed:patch.remove.size,repainted:patch.paint.size}));
}
const v={...manifest,cells:[...rows.values()]},bytes=json(v),uri=next+'manifest.json',pin={uri,sha256:sha(bytes),bytes:bytes.length};
writes.set('public'+uri,bytes);
writes.set('src/shared/original-crater-workshop-split-r3-pins.ts',Buffer.from(
 '/** Exact heterogeneous legacy crater visuals; never owns S. */\n'+
 'export const craterWorkshopSplitManifest='+JSON.stringify(pin)+' as const;\n'+
 'export const craterWorkshopSplitPins='+JSON.stringify(v.cells.flatMap(c=>c.pins),null,2)+' as const;\n'));
for(const [p,b] of writes){
 if(process.argv.includes('--write')){mkdirSync(dirname(p),{recursive:true});if(p.startsWith('public')&&existsSync(p))assert(readFileSync(p).equals(b),p+' immutable');else writeFileSync(p,b);}
 else assert(readFileSync(p).equals(b),p+' must reproduce byte-for-byte');
}
