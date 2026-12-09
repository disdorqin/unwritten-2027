/** Capture only the four fixed dock decks and their equipment, on the original
 * four-sector mounted route. Cabins, signs, towers, stations and authority stay
 * with their own owners. Run from project root with node --import tsx. */
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {Group,Scene,MeshStandardMaterial} from 'three';
import {GLTFExporter} from 'three/examples/jsm/exporters/GLTFExporter.js';
import {sha256} from './b-legacy-common.mjs';
import {createA31PublicSummitRoute} from '../../voxel-tavern/town-blockout/town-a31-public-summit.ts';
const cabins=process.argv.includes('--cabins');
const prefix='/models/world-v4/legacy/'+(cabins?'original-upper-cabins-r1':'original-upper-docks-r1'),dir='public'+prefix;
const manifest='src/client/engine/world/'+(cabins?'original-upper-cabin-visual-pins.json':'original-upper-dock-visual-pins.json');
const save=(path,b)=>{if(process.argv.includes('--write'))writeFileSync(path,b);else assert.deepEqual(readFileSync(path),Buffer.from(b),path)};
if(process.argv.includes('--write'))mkdirSync(dir,{recursive:true});
const town=new Scene(),skyline=new Group();town.add(skyline);
const none=()=>undefined;
const route=createA31PublicSummitRoute({town,skyline,now:()=>0,yieldFrame:async()=>{},cableAuthority:{state:none,now:none,daylight:none,firstRun:{wokeAt:none,openedAt:none,dawnEpoch:none}}});
const pins=[];
try{
 assert(await route.prepare());const upper=route.upperOperation();
 assert(upper?.ready&&upper.audit.candidateEnvelopeClear);assert(!upper.service.serviceOpen());
 const r=upper.ropeway;
 for(const d of cabins?r.decks.filter(d=>d.station===r.decks[0].station):r.decks){
   const id=cabins?'cabin-'+d.cabin:d.station+'-'+d.cabin, aggregate=new Group(),slots=new Map();
   const names=cabins?['summit-line2-cabin-'+d.cabin,'r30-cabin-detail-'+d.cabin]:['night-b-'+d.station+'-dock-'+d.cabin,'r30-dock-equipment-'+id];
   for(const name of names){
     const src=r.group.getObjectByName(name);assert(src);
     if(!cabins){assert.equal(src.position.x,d.east);assert.equal(src.position.y,d.height);assert.equal(src.position.z,-d.north);assert.equal(src.rotation.y,d.yaw);}
     const clone=src.clone(true);clone.position.set(0,0,0);clone.rotation.set(0,0,0);
     if(cabins&&name===names[0]){const doors=clone.children.filter(x=>x.isGroup);assert.equal(doors.length,1);doors[0].name='original-upper-cabin-door';doors[0].position.z=0;}
     clone.traverse(node=>{
       node.userData={};if(!node.isMesh)return;
       const m=node.material;assert(!Array.isArray(m)&&!m.map&&(m.isMeshLambertMaterial||m.isMeshBasicMaterial));
       if(!slots.has(m)){
         const copy=m.isMeshBasicMaterial?m.clone():new MeshStandardMaterial({color:m.color,roughness:1,metalness:0,...(cabins?{transparent:m.transparent,opacity:m.opacity,side:m.side}:{}),emissive:m.emissive,emissiveIntensity:m.emissiveIntensity});
         const name=(cabins?'cabin-finish-':'dock-finish-')+slots.size;
         copy.name=name;copy.userData={};
         slots.set(m,{copy,pin:{name,unlit:!!m.isMeshBasicMaterial,day:m.color.toArray()}});
       }
       node.material=slots.get(m).copy;
     });aggregate.add(clone);
   }
   r.setNight(true);
   for(const [m,s] of slots)s.pin.night=m.color.toArray();
   r.setNight(false);
   for(const [m,s] of slots)assert.deepEqual(m.color.toArray(),s.pin.day);
   const b=Buffer.from(await new GLTFExporter().parseAsync(aggregate,{binary:true,trs:true}));
   const uri=prefix+'/'+id+'.glb';
   save('public'+uri,b);
   pins.push({id,uri,sha256:sha256(b),bytes:b.length,...(cabins?{cabin:d.cabin,sourceNames:names,doorNode:'original-upper-cabin-door'}:{station:d.station,cabin:d.cabin,sourceNames:names,local:[d.east,d.height,-d.north],yaw:d.yaw}),materials:[...slots.values()].map(s=>s.pin)});
   for(const s of slots.values())s.copy.dispose();
 }
 if(cabins){assert.equal(pins.length,2);save(manifest,JSON.stringify({cabins:pins},null,2)+'\n');}else save(manifest,'{\n  "format":1, "scope":"four-fixed-decks-only", "authority":"none",\n  "docks":[\n    '+pins.map(p=>JSON.stringify(p)).join(',\n    ')+'\n  ]\n}\n');
 console.log('UPPER_DOCK_VISUALS',pins.map(p=>[p.id,p.bytes,p.sha256]));
}finally{route.dispose()}
