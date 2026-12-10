import {createHash}from'node:crypto';import{writeFileSync}from'node:fs';import{Group,Matrix4}from'three';
import{createTerrainGrid,worldBounds}from'../../voxel-tavern/town-blockout/terrain.ts';
import{mountWestCraterRoad}from'../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import{buildCraterRailExtension}from'../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import{installCraterWorkshopWorld}from'../../voxel-tavern/town-blockout/town-b-r30-crater-workstations.ts';
const g=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>g.groundHeightAt(0,n)),rail=buildCraterRailExtension(g,road),w=installCraterWorkshopWorld(road,rail);
const model=w.group.getObjectByName('b-r30-turnout'),parts=[],geometries=[],materials=[],textures=[],ge=new Map,ma=new Map,te=new Map;
const b64=(a)=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
function geom(m){if(ge.has(m))return ge.get(m);const i=geometries.length;ge.set(m,i);const a=m.attributes;geometries.push({p:b64(a.position.array),n:b64(a.normal.array),uv:b64(a.uv.array),i:m.index?b64(new Uint32Array(m.index.array)):null});return i}
function mat(m){if(ma.has(m))return ma.get(m);const i=materials.length;ma.set(m,i);let tx=null;if(m.map){if(!te.has(m.map)){te.set(m.map,textures.length);const t=m.map.image;textures.push({w:t.width,h:t.height,rgba:b64(t.data)});}tx=te.get(m.map);}
materials.push({rgb:m.color.toArray(),emissive:m.emissive?.toArray()??[0,0,0],strength:m.emissiveIntensity??0,texture:tx});return i}
const state=turnout=>({bellowsStroke:0,gaugeNeedle:0,sortingFill:[0,0,0],weighingNeedle:0,turnout});
w.show(state('straight'));model.updateWorldMatrix(true,true);
const meshes=[]; model.traverse(o=>{if(o.isMesh&&o.visible)meshes.push(o);});
const inv=model.matrixWorld.clone().invert(),positions=()=>meshes.flatMap(o=>Array.from({length:o.isInstancedMesh?o.count:1},(_,i)=>{const m=inv.clone().multiply(o.matrixWorld);if(o.isInstancedMesh){const n=new Matrix4();o.getMatrixAt(i,n);m.multiply(n);}return m.toArray();}));
const start=positions(),before=meshes.map(m=>({rgb:m.material.color.toArray(),emissive:m.material.emissive?.toArray()??[0,0,0]}));w.show(state('branch'));model.updateWorldMatrix(true,true);const end=positions();
let k=0;for(const [j,m] of meshes.entries()){if(Array.isArray(m.material))throw Error('multiple materials unsupported');for(let i=0;i<(m.isInstancedMesh?m.count:1);i++,k++){const moving=start[k].some((v,i)=>Math.abs(v-end[k][i])>.00001);const changed=before[j].rgb.some((v,i)=>Math.abs(v-m.material.color.toArray()[i])>.00001);parts.push({name:m.name,geo:geom(m.geometry),mat:mat(m.material),straight:start[k],...(moving?{branch:end[k]}:{}),...(changed?{signal:before[j]}:{} )});}}
const site=w.sites.find(s=>s.id==='turnout');if(!parts.some(p=>p.branch)||!parts.some(p=>p.signal))throw Error('no authentic movement or signal');const modelOut={schema:1,id:'turnout',site,quaternion:model.quaternion.toArray(),geometries,materials,textures,parts};const raw=JSON.stringify(modelOut)+'\n';writeFileSync('public/models/world-v4/legacy/original-crater-workshops-r1/turnout.json',raw);console.log(JSON.stringify({bytes:Buffer.byteLength(raw),sha:createHash('sha256').update(raw).digest('hex'),parts:parts.length,moves:parts.filter(p=>p.branch).length,site}));
