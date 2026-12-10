import {readFileSync,writeFileSync} from 'node:fs';import {createHash} from 'node:crypto';
const root=process.env.F1_ORIGINAL_ROOT||process.cwd(),world=root+'/assets-source/world-v4/legacy/',id='uw.town.town-landmark.coaster-station.01';
const {buildCoasterStation}=await import(root+'/tools/voxel-tavern/town-blockout/landmark-station.ts');
const {readWalkGeometry}=await import(root+'/tools/voxel-tavern/town-blockout/landmark-kit.ts');
const {extensionPlots}=await import(root+'/tools/voxel-tavern/town-blockout/town-extension.ts');
const p=extensionPlots.find((x:any)=>x.id==='coaster-station');if(!p)throw Error('missing original coaster station plot');
const [e,n,h]=p.origin,group=buildCoasterStation();group.position.set(e,h,-n);
const native=readWalkGeometry(group);if(!native.floors.length||!native.colliders.length||native.ramps.length)throw Error('unexpected station geometry');
const chunk=JSON.parse(readFileSync(world+'town-landmark.chunk.json','utf8')),i=chunk.instances.find((i:any)=>i.assetId===id);
const glbHash=createHash('sha256').update(readFileSync(world+'glb/'+id+'.glb')).digest('hex');
if(glbHash!=='a4ff771d478524164eee9d6a5f7ac3546d7ef0271197cc88d6cd492d14ecf365')throw Error('station visual pin changed');
const result={assetId:id,glbSha256:glbHash,source:'original 3.x buildCoasterStation + viewer.place(extensionPlot); unmodified visual GLB, no synthetic geometry',instanceId:i.instanceId,
  previousTransform:i.transform,correctedTransform:{...i.transform,position:i.transform.position.map((a:number,k:number)=>a+p.origin[k])},
  collision:{schemaVersion:1,assetId:id,source:'real-builder-userData',frame:{space:'world',axes:'THREE'},floors:native.floors,colliders:native.colliders}};
const out=JSON.stringify(result)+'\n';if(process.argv[2])writeFileSync(process.argv[2],out);else console.log(out);
