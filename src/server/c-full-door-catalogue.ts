/** Resolve the candidate door envelope against the exact frozen V/S selection.
 * Does not activate a world, read player stores or grant authority. */
import {createHash} from 'node:crypto';
import {buildDoorSweep,type DoorSweepInput,type DoorSweep} from '../presence/candidate-door-occupancy.js';
import type {Transform} from '../shared/world-v4/schema.js';
const base='/models/world-v4/underground/runtime/';
const sha=(b:Buffer)=>createHash('sha256').update(b).digest('hex');
type Row=DoorSweepInput&{chunkId:string;assetId:string;sourceVisualSha256:string;collisionSha256:string;portalPoint:number[]};
type Asset={kind:string;visual:{lods:{level:number;sha256:string}[]};collision:{uri:string;sha256:string;supportRequired:boolean}};
export function loadFullDoorCatalogue(files:ReadonlyMap<string,Buffer>){
 // The local host supplies the exact canonical bytes from createCFullPinnedJson.
 // Recheck both independent pins at this authority boundary as well.
 const read=(uri:string)=>{const b=files.get(uri);if(!b)throw Error('door source absent '+uri);return b;};
 const envelope=read(base+'c-full-closed-r2.envelope.json'),doorBytes=read(base+'c-full-closed-r2.door-states.json'),registryBytes=read(base+'c-full-closed-r2.registry.json');
 if(sha(envelope)!=='9a1f894376db386284c9ba7c24a411994099774fcd5151a9f32f640418bb08d8'||sha(doorBytes)!=='0c6ea29d0f9ea0a2c0c4bf19fc338d18ce284d92aa0a00b6fe048db7f1dc0ce9'||sha(registryBytes)!==JSON.parse(envelope.toString()).registrySha256)throw Error('door selection pin mismatch');
 const d=JSON.parse(doorBytes.toString()) as {rows:Row[]};
 const r=JSON.parse(registryBytes.toString()) as {sharedAssets:Record<string,Asset>;chunks:{chunkId:string;domainId:string;instances:{instanceId:string;assetId:string;transform:Transform}[]}[]};
 const result=new Map<string,DoorSweep>();
 for(const row of d.rows){
  const a=r.sharedAssets[row.assetId],c=r.chunks.find(c=>c.chunkId===row.chunkId&&c.domainId===row.domainId),i=c?.instances.find(i=>i.instanceId===row.instanceId);
  if(!a||!i||i.assetId!==row.assetId||a.kind!=='dynamic-interactive'||a.collision.supportRequired||a.collision.sha256!==row.collisionSha256||a.visual.lods.find(l=>l.level===0)?.sha256!==row.sourceVisualSha256||JSON.stringify(i.transform)!==JSON.stringify(row.sourceTransform)||result.has(row.instanceId))throw Error('door identity mismatch '+row.instanceId);
  const b=read(a.collision.uri);
  if(sha(b)!==row.collisionSha256)throw Error('door collision digest mismatch');
  const s=JSON.parse(b.toString());
  if(s.schemaVersion!==2||s.assetId!==row.assetId||s.frame?.space!=='instance-local'||s.frame?.axes!=='THREE'||s.floors?.length!==0||s.colliders?.length!==1)throw Error('door S topology mismatch');
  const {min,max}=s.colliders[0];
  // Source collision is THREE x/y/z; occupancy is canonical east/north/height.
  const sweep=buildDoorSweep(row,[min[0],-max[2],min[1]],[max[0],-min[2],max[1]]);
  result.set(row.instanceId,sweep);
 }
 if(result.size!==25)throw Error('door count mismatch');
 return result;
}
