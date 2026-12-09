/** Offline extract of the old, detailed 48x32 greenhouse. Never import into runtime. */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { Group, Mesh, Matrix4, Box3, Vector3, BufferGeometry, Material, Float32BufferAttribute } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildGoalBFloatingGardenDome, goalBFloatingGardenDomeAnchors } from '../../voxel-tavern/town-blockout/goal-b-floating-garden-dome';
// Node-only exporter compatibility (no DOM, no renderer, no game session).
class ExportReader {
  result: ArrayBuffer | string | null = null;
  onloadend?: () => void;
  readAsArrayBuffer(b: Blob) { b.arrayBuffer().then(x=>{this.result=x;this.onloadend?.();}); }
  readAsDataURL(b: Blob) { b.arrayBuffer().then(x=>{this.result='data:'+b.type+';base64,'+Buffer.from(x).toString('base64');this.onloadend?.();}); }
}
Object.assign(globalThis,{FileReader:ExportReader});
const root=process.cwd(), out=path.join(root,'public/models/world-v4/sky/ecology-v1'), src=path.join(root,'assets-source/world-v4/sky/ecology-v1');
fs.mkdirSync(out,{recursive:true});fs.mkdirSync(src,{recursive:true});
// This is a production fixture for NEW flat terrain, not a claim about
// canonical alien ground. No old world is edited or mounted.
const dome=buildGoalBFloatingGardenDome({supportAt:()=>0,blocked:()=>false});
const anchor=goalBFloatingGardenDomeAnchors.greenhouse;
dome.group.updateMatrixWorld(true);
const offset=new Matrix4().makeTranslation(-anchor.east,0,anchor.north);
const groups=new Map<Material,BufferGeometry[]>();
const occupied: {name:string,part:'body'|'glass',min:number[],max:number[]}[]=[];
const seen=new Set<string>();
let raw=0,duplicate=0,omitted=0;
dome.group.traverse(node=>{
  const o=node as Mesh;
  if(!o.isMesh||!o.name.startsWith('greenhouse-'))return;
  raw++;
  const matrix=offset.clone().multiply(o.matrixWorld);
  // Flat new foundation makes the old small terrain piers in the open entry
  // bays unnecessary. Keep physical door corridors unobstructed.
  if(o.name.startsWith('greenhouse-terrain-pier')&&Math.abs(matrix.elements[12])<7.9&&Math.abs(matrix.elements[14])>15){omitted++;return;}
  const m=o.material as Material; if(Array.isArray(m))throw new Error('unexpected multi-material source');
  const g=o.geometry.clone();
  const key=JSON.stringify([m.uuid,Array.from(g.attributes.position.array),matrix.elements]);
  if(seen.has(key)){g.dispose();duplicate++;return;}seen.add(key);
  const geom=(g.index?g.toNonIndexed():g).applyMatrix4(matrix);
  if(geom!==g)g.dispose();
  // Source includes indexed boxes, cylinders and triangular gables;
  // use common position/normal and UV where available; no fake textures.
  if(!geom.getAttribute('normal'))geom.computeVertexNormals();
  if(!geom.getAttribute('uv'))geom.setAttribute('uv',new Float32BufferAttribute(new Float32Array(geom.getAttribute('position').count*2),2));
  for(const k of Object.keys(geom.attributes))if(!['position','normal','uv'].includes(k))geom.deleteAttribute(k);
  groups.set(m,[...(groups.get(m)??[]),geom]);
  geom.computeBoundingBox();const b=geom.boundingBox!;
  // Exact mesh bounds per small part are conservative obstacles, NEVER floor.
  // Tall roof is not relevant to ordinary walking. Glass counts as solid.
  if(b.min.y<1.8&&b.max.y>.02)occupied.push({name:o.name,part:m.transparent?'glass':'body',min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y]});
});
if(raw===0||groups.size===0)throw new Error('no greenhouse geometry extracted');
const scene=new Group();scene.name='sky-ecology-conservatory';
const opaque=new Group(), glazing=new Group();opaque.name='conservatory-structure';glazing.name='conservatory-glass';scene.add(opaque,glazing);
let materialIndex=0;
for(const [mat,gs] of groups){
 const g=mergeGeometries(gs,false);if(!g)throw new Error('merge failed');
 const mesh=new Mesh(g,mat);mesh.name=mat.transparent?'glass-panels':'shared-material-'+materialIndex++;
 (mat.transparent?glazing:opaque).add(mesh);gs.forEach(x=>x.dispose());
}
const records=[];
for(const [name,g] of [['conservatory-body',opaque],['conservatory-glass',glazing]] as const){
 const b=new Box3().setFromObject(g);const bin=await new GLTFExporter().parseAsync(g,{binary:true}) as ArrayBuffer;
 const buf=Buffer.from(bin),file=path.join(out,name+'.glb');fs.writeFileSync(file,buf);
 let triangles=0;g.traverse(o=>{const m=o as Mesh;if(m.isMesh)triangles+=m.geometry.attributes.position.count/3;});if(!triangles)throw new Error('empty export '+name);
 records.push({id:name,uri:'/models/world-v4/sky/ecology-v1/'+name+'.glb',boundsENH:{min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y]},triangles,bytes:buf.length,sha256:createHash('sha256').update(buf).digest('hex')});
}
const sidecar={frame:'ENH local metres',floorOwner:'new independent terrain, not this shell',clearEntryCandidate:[[0,-18,0],[0,18,0]],source:'legacy goal-b-floating-garden-dome.ts only greenhouse meshes, duplicated source glass removed, open entry flat-ground piers omitted',state:'offline, no new authority'};
fs.writeFileSync(path.join(src,'support.json'),JSON.stringify({...sidecar,obstacles:occupied},null,2)+'\n');
for(const part of ['body','glass'])fs.writeFileSync(path.join(src,part+'-support.json'),JSON.stringify({...sidecar,obstacles:occupied.filter(x=>x.part===part)},null,2)+'\n');
fs.writeFileSync(path.join(src,'index.json'),JSON.stringify({sourceRevision:'53992122f72afcbb0922f275f969bb5f4e229fbf',sourceObjects:raw,duplicatesRemoved:duplicate,flatEntryPiersOmitted:omitted,materialGroups:groups.size,records,state:'offline'},null,2)+'\n');
console.log(JSON.stringify({raw,duplicate,omitted,groups:groups.size,records}));
dome.dispose();
