import type { CompiledRegistry, DomainLoader } from './domain-loader';
import { loadCandidateRegistry } from './candidate-registry';
import { browserAllowsNewSpaceResources } from '../player/space-device-admission';

const skyPin = '1f140fe2a938169fe90ff944551b414bf469e5ec77806afd08ef033f27b43ffa';
const minePin = { envelopeUri: '/models/world-v4/underground/runtime/c-p01-closed.envelope.json',
  envelopeSha256: '5f9194fa48f118aae437fc7df4ba916156abe01c88bb4866e0cc876f776479ce', selectionId:'c-p01-closed' };
const stationPin='383117ef03361be7b9694ea718ec4759e1420b767c5552bf4ae753ef4df77bde';
const exactStationPin='8b961ce4600aa9f6231216cbb0f28184d653121e20690640b0246cec10ae501c';
export type ClosedPreparationId = 'd-p01-sky' | 'c-p01-closed' | 'd-p02-station' | 'd-p02-station-exact' | 'c-p01-hlod' | 'c-p01-hlod-meshopt' | 'c-p01-textures' | 'c-full-closed' | 'c-full-hlod-scale' | 'c-full-hlod-legacy' | 'd-p01-core-visual' | 'c-joined-host';
export function closedPreparationId(value: string | null): ClosedPreparationId | undefined {
  return value==='d-p01-sky'||value==='c-p01-closed'||value==='d-p02-station'||value==='d-p02-station-exact'||value==='c-p01-hlod'||value==='c-p01-hlod-meshopt'||value==='c-p01-textures'||value==='c-full-closed'||value==='c-full-hlod-scale'||value==='c-full-hlod-legacy'||value==='d-p01-core-visual'||value==='c-joined-host'?value:undefined;
}
export async function loadClosedPreparation(id: ClosedPreparationId, signal?: AbortSignal): Promise<CompiledRegistry> {
  if(id==='c-joined-host')throw Error('joined host requires exact town budget and companion intake');
  if (id==='c-p01-closed'||id==='c-p01-hlod'||id==='c-p01-hlod-meshopt'||id==='c-p01-textures') return (await loadCandidateRegistry(minePin,{signal})).registry;
  const exactStation=id==='d-p02-station-exact';
  const station=id==='d-p02-station'||exactStation;
  if(station&&!browserAllowsNewSpaceResources())throw Error('pc-only-space-resource-denied');
  const r=await fetch(station?'/__uw4/prepare/'+id:'/__uw4/prepare/d-p01-sky',{signal,cache:'no-store'});
  if (!r.ok) throw Error(id+' closed preparation unavailable');
  const raw=await r.arrayBuffer();
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
  if(digest!==(exactStation?exactStationPin:station?stationPin:skyPin)||raw.byteLength!==(exactStation?43191:station?36171:100558)) throw Error(id+' closed registry pin mismatch');
  const registry=JSON.parse(new TextDecoder().decode(raw)) as CompiledRegistry;
  if(station){
    if(registry.schemaVersion!==1||registry.chunks.length!==8||
      registry.chunks.some(c=>!['candidate-weiyang-service','candidate-weiyang-tremor'].includes(c.domainId)||c.portals?.length)||
      registry.chunks.reduce((n,c)=>n+c.instances.length,0)!==(exactStation?45:33)||Object.keys(registry.sharedAssets??{}).length!==(exactStation?28:24))
      throw Error('D-P02 partial station selection mismatch');
    return registry;
  }
  if(registry.schemaVersion!==1||registry.chunks.length!==8||registry.chunks.some(c=>c.domainId!=='sky')
    ||registry.chunks.reduce((n,c)=>n+c.instances.length,0)!==174||Object.keys(registry.sharedAssets??{}).length!==45)
    throw Error('D-P01 closed selection mismatch');
  return registry;
}
/** Same loader and scene as the player, never another host. Resource-only
 * preparation deliberately does not commit, move the visitor or grant entry. */
export async function prepareClosedSelection(loader: DomainLoader, registry: CompiledRegistry,
  id: ClosedPreparationId, signal?: AbortSignal, during?:()=>Promise<unknown>) {
  const ids=registry.chunks.map(c=>c.chunkId);
  loader.index(registry);
  const lease=await loader.stageWorkset(ids,signal);
  try {
    if(!lease.ready())throw Error('closed workset not ready');
    const chunks=loader.report().chunks.filter(c=>ids.includes(c.chunkId));
    const expected=registry.chunks.reduce((n,c)=>n+c.instances.length,0);
    const instances=chunks.reduce((n,c)=>n+c.runtime.sceneEntities,0);
    if(chunks.length!==ids.length||chunks.some(c=>c.state!=='mounted')||instances!==expected)
      throw Error('closed selection incomplete');
    const probes=id==='d-p01-sky' ? [
      {domainId:'sky',east:101,north:-5,height:750},
      {domainId:'sky',east:144,north:51,height:750},
      // Original mounted aircraft arrival, orbital approach, and old review-only recovery point.
      {domainId:'sky',east:-14,north:-37,height:750},
      {domainId:'sky',east:0,north:34.65,height:763.8},
      {domainId:'sky',east:-14,north:-250,height:796},
    ] : id==='d-p02-station'||id==='d-p02-station-exact' ? [] : [
      {domainId:'underground/mine',east:-50.405343077297076,north:-38.423246484735344,height:-91},
      {domainId:'underground/mine',east:-119,north:189,height:-90},
    ];
    const diagnostic=during?await during():undefined;
    if(!lease.ready())throw Error('closed workset retired during diagnostic');
    return {id, chunks:chunks.length, instances,...(diagnostic?{diagnostic}:{}), colliders:chunks.reduce((n,c)=>n+c.runtime.colliders,0),
      blockers:chunks.reduce((n,c)=>n+c.runtime.blockers,0), probes:probes.map(foot=>({foot,ready:lease.query(foot)})),
      entryAllowed:false as const, authority:'none' as const};
  } finally {
    lease.release();
  }
}
