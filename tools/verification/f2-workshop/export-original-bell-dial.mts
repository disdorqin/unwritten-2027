import {createHash}from'node:crypto';import{writeFileSync}from'node:fs';import{Group,Matrix4}from'three';
import{createTerrainGrid,worldBounds}from'../../voxel-tavern/town-blockout/terrain.ts';
import{mountWestCraterRoad}from'../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import{buildCraterRailExtension}from'../../voxel-tavern/town-blockout/town-crater-rail-extension.ts';
import{installCraterWorkshopWorld}from'../../voxel-tavern/town-blockout/town-b-r30-crater-workstations.ts';
const g=createTerrainGrid(),road=mountWestCraterRoad(worldBounds.depth,n=>g.groundHeightAt(0,n)),rail=buildCraterRailExtension(g,road),w=installCraterWorkshopWorld(road,rail);
const id=process.argv[2];if(!['bellows','calibration'].includes(id))throw Error('choose a station');const model=w.group.getObjectByName('b-r30-'+id),parts=[],geometries=[],materials=[],textures=[],ge=new Map,ma=new Map,te=new Map;
const b64=(a)=>Buffer.from(a.buffer,a.byteOffset,a.byteLength).toString('base64');
function geom(m){if(ge.has(m))return ge.get(m);const i=geometries.length;ge.set(m,i);const a=m.attributes;geometries.push({p:b64(a.position.array),n:b64(a.normal.array),uv:b64(a.uv.array),i:m.index?b64(new Uint32Array(m.index.array)):null});return i}
function mat(m){if(ma.has(m))return ma.get(m);const i=materials.length;ma.set(m,i);let tx=null;if(m.map){if(!te.has(m.map)){te.set(m.map,textures.length);const t=m.map.image;textures.push({w:t.width,h:t.height,rgba:b64(t.data)});}tx=te.get(m.map);}
materials.push({rgb:m.color.toArray(),emissive:m.emissive?.toArray()??[0,0,0],strength:m.emissiveIntensity??0,texture:tx});return i}
const zero={bellowsStroke:0,bellowsPressure:0,bellowsInBand:false,bellowsCast:false,bellowsHeld:0,gaugeNeedle:0,sortingFill:[0,0,0],weighingNeedle:0,turnout:'straight',calibrationAngles:[0,0,0],calibrationLocked:[false,false,false],calibrationTargets:[0,0,0]};const draw=v=>{w.show(v);model.updateWorldMatrix(true,true);};draw(zero);
const nodes=[],objects=[],pieces=[];model.traverse(o=>{if(o===model||o.userData.p3WorkshopState||o.parent?.userData.p3WorkshopState)return;const parent=objects.indexOf(o.parent);objects.push(o);nodes.push({parent,m:o.matrix.toArray()});if(o.isMesh){for(let i=0;i<(o.isInstancedMesh?o.count:1);i++){const n=new Matrix4();if(o.isInstancedMesh)o.getMatrixAt(i,n);
 pieces.push({o,i});parts.push({name:o.name,node:objects.length-1,geo:geom(o.geometry),mat:mat(o.material),local:n.toArray(),visible:o.visible});}}});
const phases=id==='bellows'?['bellowsStroke','bellowsPressure','bellowsInBand','bellowsCast',...Array.from({length:5},(_,i)=>'held'+(i+1))]:['calibrationAngles','calibrationTargets','calibrationLocked'].flatMap(x=>[0,1,2].map(i=>x+i));
const origColors=pieces.map(({o})=>o.material.color.toArray()),origMats=pieces.map(({o})=>o.material);
for(const phase of phases){const v=structuredClone(zero);if(phase.startsWith('held'))v.bellowsHeld=Number(phase.slice(4))/5;
 else if(phase.startsWith('calibration')){const key=phase.slice(0,-1),j=Number(phase.slice(-1));v[key][j]=key==='calibrationLocked'?true:1;}
 else v[phase]=phase==='bellowsInBand'||phase==='bellowsCast'?true:1;draw(v);
 objects.forEach((o,j)=>{const m=o.matrix.toArray();if(m.some((x,i)=>Math.abs(x-nodes[j].m[i])>1e-6))(nodes[j].poses??={})[phase]=m;});
 pieces.forEach(({o},j)=>{const rgb=o.material.color.toArray();if(origMats[j]!==o.material||rgb.some((v,i)=>Math.abs(v-origColors[j][i])>1e-6))(parts[j].states??={})[phase]={mat:mat(o.material),rgb};});
}
const site=w.sites.find(s=>s.id===id),v={schema:1,id,site,quaternion:model.quaternion.toArray(),geometries,materials,textures,nodes,parts};const raw=JSON.stringify(v)+'\n';writeFileSync('public/models/world-v4/legacy/original-crater-workshops-r1/'+id+'.json',raw);console.log(id,Buffer.byteLength(raw),createHash('sha256').update(raw).digest('hex'),parts.length,nodes.filter(n=>n.poses).length);
