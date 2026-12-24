import {readFile} from 'node:fs/promises';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createGoalAExpeditionGeometry} from './goal-a-expedition-geometry';
import {createGoalBGardenExpeditionGeometry} from './goal-b-garden-expedition-geometry';
import {buildGoalBFloatingGardenSharedTerrainRooms} from './goal-b-floating-garden-rooms';
import {loadGardenArtKit} from './goal-b-garden-art-kit';
import {loadWeiyangArtKit} from './goal-b-weiyang-art-kit';
import {createGoalBWeiyangScene} from './goal-b-weiyang-scene';
import {getGoalBExpeditionManifest} from './goal-b-expedition-manifest';
import {createWeiyangElevatorAuthority,type WeiyangElevatorHost} from './goal-b-weiyang-elevator-authority';
import {createGoalBExpeditionTransferWorldPolicy} from './goal-b-expedition-transfer-policy';
import {defaultPresenceWorldDomains,validatePresenceWorldDomains,worldFootToPresenceLocal,presenceLocalFootToWorld} from '../../../src/presence/world-domain-registry';
type Foot={east:number;north:number;height:number};
type Hub=Awaited<ReturnType<typeof createGoalBWeiyangScene>>;
const registry=validatePresenceWorldDomains(defaultPresenceWorldDomains);
const hubId='weiyang-hub';
/** Disk-backed loader of the exact existing licensed GLBs; no network, browser
 * or alternative geometry. Asset names come only from the frozen builders. */
function asset(url:string){
 if(!url.startsWith('/models/')||url.includes('..')||url.includes('\\')||url.includes(':'))throw Error('Invalid expedition asset URL');
 return new URL('../../../public'+url,import.meta.url);
}
/** The geometry server does not have an image decoder. Remove only material
 * texture references from the in-memory GLB JSON chunk, preserving all
 * node transforms, vertex/index/accessor buffers, and collision extents.
 * Browser assets are never altered. */
function geometryGLB(bytes:Buffer){
 if(bytes.readUInt32LE(0)!==0x46546c67||bytes.readUInt32LE(4)!==2||bytes.readUInt32LE(16)!==0x4e4f534a)throw Error('Invalid GLB');
 const len=bytes.readUInt32LE(12),json=JSON.parse(bytes.toString('utf8',20,20+len));
 function strip(v:unknown){if(!v||typeof v!=='object')return;for(const [key,value] of Object.entries(v)){if(/texture$/i.test(key))delete (v as Record<string,unknown>)[key];else strip(value);}}
 for(const m of json.materials??[])strip(m);
 delete json.textures;delete json.images;delete json.samplers;
 const raw=Buffer.from(JSON.stringify(json)),padded=Buffer.alloc(Math.ceil(raw.length/4)*4,32);raw.copy(padded);
 const rest=bytes.subarray(20+len),head=Buffer.alloc(20);
 head.writeUInt32LE(0x46546c67,0);head.writeUInt32LE(2,4);head.writeUInt32LE(20+padded.length+rest.length,8);head.writeUInt32LE(padded.length,12);head.writeUInt32LE(0x4e4f534a,16);
 return Buffer.concat([head,padded,rest]);
}
const encoded=async(url:string)=>geometryGLB(Buffer.from(await readFile(asset(url),'utf8'),'base64')).toString('base64');
const gltf=new GLTFLoader();
const loader={loadAsync:async(url:string)=>{const bytes=geometryGLB(await readFile(asset(url)));return gltf.parseAsync(Uint8Array.from(bytes).buffer,'');}} as unknown as GLTFLoader;
/** Same asset path and geometry-only decode used by the mounted authority.
 * The optional reader supplies a fixed repository checkout to the offline proof. */
export async function loadGoalBMountedGardenRooms(readBytes:(uri:string)=>Promise<Buffer>=uri=>readFile(asset(uri))){
 const roomLoader={loadAsync:async(uri:string)=>gltf.parseAsync(Uint8Array.from(geometryGLB(await readBytes(uri))).buffer,'')} as unknown as GLTFLoader;
 const kit=await loadGardenArtKit(undefined,async uri=>geometryGLB(Buffer.from((await readBytes(uri)).toString('utf8'),'base64')).toString('base64'));
 try{const rooms=await buildGoalBFloatingGardenSharedTerrainRooms({loader:roomLoader,environmentArt:true,gardenArtKit:kit});return {...rooms,dispose(){rooms.dispose();kit.dispose();}};}
 catch(e){kit.dispose();throw e;}
}

/** One cache of actual scene geometry. Does not own permissions or commit
 * domain transfers. C supplies the original story authorization and CAS. */
type D07SourceGeometry=Pick<ReturnType<typeof import('../../../src/presence/d07-approach-source-host').createD07SourceHost>,'stand'|'step'>;
export function createGoalBMountedExpedition(authorized:(principal:string,from:string,to:string)=>boolean,d07?:D07SourceGeometry){
 const a=createGoalAExpeditionGeometry();
 const b=createGoalBGardenExpeditionGeometry(loadGoalBMountedGardenRooms);
 let hub:Hub|undefined,hubDispose:(()=>void)|undefined,pending:Promise<boolean>|undefined,disposed=false,failure:string|undefined;
 const owner=(id:string)=>getGoalBExpeditionManifest(id)?.owner==='A'?a:b;
 function hubDeck(p:Foot){
  if(!hub||![p.east,p.north,p.height].every(Number.isFinite))return;
  return (Object.keys(hub.decks) as (keyof Hub['decks'])[]).find(d=>Math.abs(hub!.decks[d].height-p.height)<=.025&&hub!.walkableAt(p.east,p.north,d,.28));
 }
 function canStand(id:string,p:Foot){if(id!==hubId)return owner(id).canStand(id,p);const selected=hub&&d07?.stand(p);return selected===undefined?!!hubDeck(p):!!selected;}
 function hubGate(id:string){
  const port=hub?.expeditionPort;
  if(!port||!port.directory.some(g=>g.targets.some(t=>t.domainId===id)))return;
  const p=port.consoleApproach;return canStand(hubId,p)?p:undefined;
 }
 function hubLanding(){
  const port=hub?.expeditionPort;if(!port)return;
  const p={east:port.anchor.east,north:port.anchor.north-3,height:port.anchor.height};
  return canStand(hubId,p)?p:undefined;
 }
 async function prepare(id:string):Promise<boolean>{
  if(disposed)return false;
  if(id!==hubId)return !!getGoalBExpeditionManifest(id)&&await owner(id).prepare(id);
  if(hub)return !!hubLanding();
  if(!pending)pending=(async()=>{
   const kit=await loadWeiyangArtKit(undefined,gltf,encoded);
   try{
    const scene=await createGoalBWeiyangScene({loader,artKit:kit});
    if(disposed){scene.dispose();kit.dispose();return false;}
    hub=scene;hubDispose=()=>{scene.dispose();kit.dispose();};
    if(!hubLanding()||!hubGate('alien-red-landing')){failure='unsupported original console or return floor';hubDispose();hubDispose=undefined;hub=undefined;return false;}
    return true;
   }catch(e){kit.dispose();throw e;}
  })().catch(e=>{failure=String(e);return false;}).finally(()=>{pending=undefined;});
  return pending;
 }
 const ready=(id:string)=>!disposed&&(id===hubId?!!hub:owner(id).ready(id));
 const resolvePlanetAnchor=(id:string,anchor:Parameters<typeof a.resolvePlanetAnchor>[1])=>owner(id).resolvePlanetAnchor(id,anchor);
 const policy=createGoalBExpeditionTransferWorldPolicy(principal=>({ready,prepare,canStand,hubGate,hubLanding,resolvePlanetAnchor,authorized:(p,from,to)=>p===principal&&authorized(p,from,to)}));
 function step(id:string,from:Foot,east:number,north:number){
  if(!ready(id))return;
  const d=registry.get(id);if(!d)return;
  const wireFrom=worldFootToPresenceLocal(d,from),wireTo=worldFootToPresenceLocal(d,{east,north,height:from.height});
  if(!wireFrom||!wireTo)return;
  // Hub geometry and its authored deck heights are canonical world metres.
  // The six planetary owners use room-local terrain coordinates instead.
  const f=id===hubId?from:wireFrom,t=id===hubId?{east,north,height:from.height}:wireTo;
  if(!canStand(id,f))return;
  if(id===hubId&&d07){
   const selected=d07.step(f,t,(from,to)=>{const deck=hubDeck(from);return deck?hub?.step(from,to.east,to.north,deck):undefined;});
   if(selected!==undefined)return selected&&worldFootToPresenceLocal(d,selected)?selected:undefined;
  }
  const length=Math.hypot(t.east-f.east,t.north-f.north);
  if(length>4)return;
  let p=f;const count=Math.max(1,Math.ceil(length/.3));
  for(let i=1;i<=count;i++){
   const e=f.east+(t.east-f.east)*i/count,n=f.north+(t.north-f.north)*i/count;
   const deck=id===hubId?hubDeck(p):undefined;
   const next=id===hubId?(deck&&hub?.step(p,e,n,deck)):owner(id).step(id,p,e,n);
   if(!next)return;p=next;
  }
  return id===hubId?(worldFootToPresenceLocal(d,p)?p:undefined):presenceLocalFootToWorld(d,p);
 }
 function supportsStep(id:string,from:Foot,to:Foot){const p=step(id,from,to.east,to.north);return !!p&&Math.abs(p.height-to.height)<=.025;}
 /** Read-only authored anchors for the mounted resource/route survey. No
  * transfer, device, story or movement authority is created by this read. */
 function hubSurvey(){
  if(!hub||disposed)return;
  return {
   center:{...hub.ring.center},
   ports:hub.ports.map(c=>({id:c.id,port:{...c.port}})),
   life:hub.lifeBand.rooms.map(r=>({id:r.id,approach:{...r.approach},entry:{...r.entry},center:{...r.center}})),
   lifeEntry:{...hub.lifeBand.entry},lifeReturn:{...hub.lifeBand.farReturn},
   zones:hub.deckZones.anchors.map(a=>({...a})),
   console:{...hub.expeditionPort.consoleApproach},
   expedition:{...hub.expeditionPort.anchor},
  };
 }
 function hubStaticSupport(){
  if(!hub||disposed)return;
  return [...hub.cabins.sourceSupport(),hub.lifeBand.sourceSupport(),...hub.deckZones.sourceSupport(),hub.expeditionPort.sourceSupport()];
 }
 return {ready,prepare,canStand,failure:()=>failure,hubGate,hubLanding,resolvePlanetAnchor,policy,step,supportsStep,hubSurvey,hubStaticSupport,createElevator:(host:WeiyangElevatorHost)=>hub&&!disposed?createWeiyangElevatorAuthority(hub,host):undefined,dockingApproach:()=>hub?.dockingApproach(),atDockingApproach:(p:Foot)=>hub?.atDockingApproach(p)===true,
  dispose(){disposed=true;a.dispose();b.dispose();hubDispose?.();hub=undefined;hubDispose=undefined;}};
}
