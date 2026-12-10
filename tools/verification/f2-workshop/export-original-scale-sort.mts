import {createHash}from'node:crypto';import{writeFileSync}from'node:fs';import{Group,Matrix4}from'three';
import{createTerrainGrid,worldBounds}from'../../voxel-tavern/town-blockout/terrain.ts';
import{mountWestCraterRoad}from'../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import{buildCraterRailExtension}from'../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import{installCraterWorkshopWorld}from'../../voxel-tavern/town-blockout/town-b-r30-crater-workstations.ts';
const g=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>g.groundHeightAt(0,n)),rail=buildCraterRailExtension(g,road),w=installCraterWorkshopWorld(road,rail);
const id=process.argv[2];if(!['sorting','weighing'].includes(id))throw Error('choose a station');const model=w.group.getObjectByName('b-r30-'+id),parts=[],geometries=[],materials=[],textures=[],ge=new Map,ma=new Map,te=new Map;
const b64=(a)=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
function geom(m){if(ge.has(m))return ge.get(m);const i=geometries.length;ge.set(m,i);const a=m.attributes;geometries.push({p:b64(a.position.array),n:b64(a.normal.array),uv:b64(a.uv.array),i:m.index?b64(new Uint32Array(m.index.array)):null});return i}
function mat(m){if(ma.has(m))return ma.get(m);const i=materials.length;ma.set(m,i);let tx=null;if(m.map){if(!te.has(m.map)){te.set(m.map,textures.length);const t=m.map.image;textures.push({w:t.width,h:t.height,rgba:b64(t.data)});}tx=te.get(m.map);}
materials.push({rgb:m.color.toArray(),emissive:m.emissive?.toArray()??[0,0,0],strength:m.emissiveIntensity??0,texture:tx});return i}
const state=(fill:number[],weight:number)=>({bellowsStroke:0,gaugeNeedle:0,sortingFill:fill,weighingNeedle:weight,turnout:'straight'});
const draw=(fill:number[],weight:number)=>{w.show(state(fill,weight));model.updateWorldMatrix(true,true)};
draw([0,0,0],0);const meshes=[];model.traverse(o=>{if(o.isMesh&&!o.userData.p3WorkshopState)meshes.push(o);});
const inv=model.matrixWorld.clone().invert();
const placements=()=>meshes.flatMap(o=>Array.from({length:o.isInstancedMesh?o.count:1},(_,i)=>{const m=inv.clone().multiply(o.matrixWorld);if(o.isInstancedMesh){const n=new Matrix4();o.getMatrixAt(i,n);m.multiply(n);}return {name:o.name,geo:geom(o.geometry),mat:mat(o.material),matrix:m.toArray(),visible:o.visible};}));
const initial=placements();for(const x of initial)parts.push({...x});
if(id==='sorting'){for(let bin=0;bin<3;bin++){for(let k=1;k<=6;k++){const levels=[0,0,0];levels[bin]=k/6;draw(levels,0);const after=placements();after.forEach((q,i)=>{const p=parts[i];if(!p.change&&(q.visible!==p.visible||q.mat!==p.mat))p.change={bin,k,mat:q.mat,visible:q.visible};});}}}
if(id==='weighing'){draw([0,0,0],1);const loaded=placements();loaded.forEach((q,i)=>{if(q.matrix.some((x,j)=>Math.abs(x-parts[i].matrix[j])>1e-6))parts[i].loaded=q.matrix;});}
const site=w.sites.find(s=>s.id===id);const v={schema:1,id,site,quaternion:model.quaternion.toArray(),geometries,materials,textures,parts};const raw=JSON.stringify(v)+'\n';writeFileSync('public/models/world-v4/legacy/original-crater-workshops-r1/'+id+'.json',raw);console.log(id,raw.length,createHash('sha256').update(raw).digest('hex'),parts.length,parts.filter(p=>p.change||p.loaded).length);
