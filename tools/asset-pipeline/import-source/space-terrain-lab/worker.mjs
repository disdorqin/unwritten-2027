import {parentPort} from 'node:worker_threads';
import {initCosmos,makeCJ,makeIR,planets} from './engines.ts';
import {composeLandforms} from './landforms.ts';
import {PatchCache,workerData} from './patch.ts';
import {assertNewSphereScope} from './legacy.ts';
await initCosmos();
const engines=new Map(),cache=new PatchCache(),latest=new Map();
parentPort.on('message',q=>{try{
 assertNewSphereScope(q.domainId);
 if(!Number.isSafeInteger(q.generation)||q.generation<0||typeof q.stream!=='string'||!q.stream)throw Error('bad generation/stream');
 const stream=q.domainId+'|'+q.stream,prior=latest.get(stream)??-1;
 if(q.generation<prior){parentPort.postMessage({ok:false,cancelled:true,generation:q.generation,stream:q.stream,domainId:q.domainId});return;}
 latest.set(stream,q.generation);
 if(q.cancel===true){parentPort.postMessage({ok:false,cancelled:true,generation:q.generation,stream:q.stream,domainId:q.domainId});return;}
 const planet=planets.find(p=>p.id===q.planetId);if(!planet)throw Error('unknown planet');
 const name=q.engine??'cosmos',profile=q.profile??'authored';if(!['cosmos','inertialref'].includes(name)||!['raw','authored'].includes(profile))throw Error('unknown engine/profile');
 const key=name+'|'+planet.id+'|'+profile;
 if(!engines.has(key)){const e=name==='cosmos'?makeCJ(planet):makeIR(planet);engines.set(key,profile==='authored'?composeLandforms(e):e);}
 const patch=cache.get(engines.get(key),q.region,q.res??65);
 const {data,transfer}=workerData(patch,q.generation);
 parentPort.postMessage({ok:true,...data,stream:q.stream,domainId:q.domainId,cacheHits:cache.hits},transfer);
}catch(e){parentPort.postMessage({ok:false,generation:q.generation,stream:q.stream,domainId:q.domainId,error:String(e)})}});
