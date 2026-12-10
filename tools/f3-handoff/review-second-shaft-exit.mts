/** Read-only survey of the already accepted second-shaft station V. No model
 * recreation, transport, state or grant. Only source- and ray-certified feet. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {BufferAttribute,BufferGeometry,Mesh,MeshBasicMaterial,DoubleSide,Raycaster,Vector3,Group} from 'three';
import {createSecondMineScene} from '../voxel-tavern/town-blockout/underground-second-mine';
import {mountR30InterlayerLift,r30InterlayerLiftSite as site,splitR30LiftAperture} from '../voxel-tavern/town-blockout/town-c-r30-interlayer-lift';
import {secondMineToWorld} from '../../src/shared/underground-second-mine-presence-domain';
import {originalSecondShaftPins as pins} from '../../src/shared/original-second-shaft-pins';
const hash=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
const station=readFileSync('public'+pins.station.uri);assert.equal(hash(station),pins.station.sha256);
const length=station.readUInt32LE(12),j=JSON.parse(station.subarray(20,20+length).toString()),bin=station.subarray(28+length);
const a=(id:number)=>{
 const x=j.accessors[id],v=j.bufferViews[x.bufferView],o=(v.byteOffset??0)+(x.byteOffset??0),k=x.type==='VEC3'?3:1,N=x.count*k;
 assert.equal(v.byteStride??k*(x.componentType===5123?2:4),k*(x.componentType===5123?2:4));
 const read=x.componentType===5126?((i:number)=>bin.readFloatLE(o+i*4)):x.componentType===5125?((i:number)=>bin.readUInt32LE(o+i*4)):((i:number)=>bin.readUInt16LE(o+i*2));
 return new BufferAttribute(x.componentType===5126?Float32Array.from({length:N},(_,i)=>read(i)):Uint32Array.from({length:N},(_,i)=>read(i)),k);
};
const mat=new MeshBasicMaterial({side:DoubleSide}),meshes=j.meshes.flatMap((m:any)=>m.primitives.map((p:any)=>{
 const g=new BufferGeometry().setAttribute('position',a(p.attributes.POSITION));if(p.indices!=null)g.setIndex(a(p.indices));g.computeBoundingBox();g.computeBoundingSphere();return new Mesh(g,mat);
}));
const room=createSecondMineScene({liftAperture:{site:{lower:site.aperture.lower,height:0,ceiling:5},readOpen:()=>false,split:(rect,hole)=>splitR30LiftAperture({minX:rect.minE,maxX:rect.maxE,minZ:rect.minN,maxZ:rect.maxN},{minX:hole.minE,maxX:hole.maxE,minZ:hole.minN,maxZ:hole.maxN}).map(v=>({minE:v.minX,maxE:v.maxX,minN:v.minZ,maxN:v.maxZ}))}});
const lift=mountR30InterlayerLift(new Group());lift.showDomain(site.lower.domainId);
const ray=new Raycaster();const point=new Vector3();const down=new Vector3(0,-1,0);
const visible=(e:number,n:number)=>{ray.set(point.set(e,.25,-n),down);return ray.intersectObjects(meshes).some(h=>Math.abs(h.point.y)<.026)};
const sample=(e:number,n:number)=>room.canStand(e,n,.4,1.8)&&!lift.blocks(site.lower.domainId,secondMineToWorld({east:e,north:n,height:0}),.4)&&visible(e,n);
try{
 const probes=Array.from({length:46},(_,i)=>({n:2+i*.5,source:room.canStand(0,2+i*.5,.4,1.8),visual:visible(0,2+i*.5),both:sample(0,2+i*.5)}));
 console.log('U_EXIT_CENTRE '+JSON.stringify(probes));
 if(process.argv.includes('--grid')){
  // Cells touching a failed corner are not usable. Restrict to the existing
  // visible corridor; do not infer support from a GLB AABB.
  const oldBytes=readFileSync('public'+pins.support.uri);assert.equal(hash(oldBytes),pins.support.sha256);
  const old=JSON.parse(oldBytes.toString('utf8'));
  const grid={...old.grid,nz:244,rows:old.grid.rows.map((r:number[])=>[...r]) as number[][]};
  const offsets=[[-.05,-.05],[.05,-.05],[-.05,.05],[.05,.05],[0,0]];
  for(let j=old.grid.nz;j<grid.nz;j++){const row:number[]=[];for(let i=0;i<grid.nx;i++){
   const e=grid.x0+(i+.5)*grid.step,n=grid.n0+(j+.5)*grid.step;
   if(offsets.every(([dx,dn])=>sample(e+dx,n+dn)))row.push(i);
  }grid.rows.push(row)}
  assert.deepEqual(grid.rows.slice(0,old.grid.nz),old.grid.rows,'existing arrival grid must be preserved');
  const value={...old,grid,sourceStationSha256:pins.station.sha256};
  const raw=JSON.stringify(value);console.log('U_EXIT_GRID '+JSON.stringify({sha256:hash(raw),bytes:Buffer.byteLength(raw),cells:grid.rows.flat().length,oldCells:old.grid.rows.flat().length}));
  if(process.argv.includes('--json'))console.log('U_EXIT_JSON '+raw);
 }
}finally{room.dispose();lift.dispose();mat.dispose();meshes.forEach(m=>m.geometry.dispose());}
