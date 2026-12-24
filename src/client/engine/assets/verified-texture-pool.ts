import {d09MobileImagePin} from '../../../shared/world-v4/space/d09-mobile-visual';
/** Explicit immutable PNG sharing within one ContainerRegistry. Keep PC's
 * decoder and material creation; coalesce actual decoded texture identities
 * only after exact byte verification and sampler-state matching.
 * PC 2.24.3 Asset.unload fires before reading _resources; each registered
 * subasset detaches its resource on unload and releases our shared owner. */
import {Texture,StandardMaterial,type Asset} from 'playcanvas';
import type {LoadKey} from './registry';
import {fetchResumableVisual} from './resume-pinned-visual';
import banner from '../../../shared/original-tavern-street-banner-pin.json';
export interface VerifiedVisualPin {uri:string;sha256:string;bytes:number;kind?:string}
export interface PreparedImages {
 glb:ArrayBuffer;
 imageUrl(uri:string):string;
 hashes:ReadonlyMap<string,string>;
 shareable:boolean;
 dispose():void;
}
type Entry={texture:Texture;refs:number};
const isOriginalBannerAtlas=(p:VerifiedVisualPin)=>p.uri===banner.atlas.uri&&p.sha256===banner.atlas.sha256&&p.bytes===banner.atlas.bytes;
const valid=(p:VerifiedVisualPin)=>(/^\/models\/[a-zA-Z0-9_./-]+$/.test(p.uri)||(p.uri==='/vertical-slice/runtime/Scene_tavern-local.glb'&&p.sha256==='43e03f5147e1ec636e50eb07cd166e241e775b2c7051623ddc83c708c614ed3b'&&p.bytes===16371592)||isOriginalBannerAtlas(p))&&!p.uri.split('/').some(s=>s==='.'||s==='..')&&/^[a-f0-9]{64}$/.test(p.sha256)&&Number.isSafeInteger(p.bytes)&&p.bytes>0;
const digest=async(b:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),n=>n.toString(16).padStart(2,'0')).join('');
const materialSlots=Object.getOwnPropertyNames(StandardMaterial.prototype).filter(s=>s.endsWith('Map')&&!s.startsWith('_'));
const resolve=(base:string,uri:string)=>new URL(uri,new URL(base,document.baseURI));
type Gltf={images?:{uri?:string;bufferView?:number;mimeType?:string}[];buffers?:{uri?:string}[];textures?:{source?:number;extensions?:unknown}[]};
export class VerifiedTexturePool {
 private readonly pins=new Map<string,VerifiedVisualPin>();
 private readonly entries=new Map<string,Entry>();
 private hits=0;
 private adopted=0;
 private verified=0;
 constructor(pins:readonly VerifiedVisualPin[],private readonly nativeD09MobileAO=false){
  for(const p of pins){
   if(p.kind&&p.kind!=='V')continue;
   if(!valid(p))throw Error('invalid verified visual pin');
   const old=this.pins.get(p.uri);
   if(old&&(old.sha256!==p.sha256||old.bytes!==p.bytes))throw Error('conflicting verified visual pin');
   this.pins.set(p.uri,Object.freeze({...p}));
  }
 }
 matchesPins(pins:readonly VerifiedVisualPin[]):boolean{return pins.every(p=>{const v=this.pins.get(p.uri);return !!v&&v.sha256===p.sha256&&v.bytes===p.bytes&&(!p.kind||p.kind==='V')})}
 private async fetchPin(p:VerifiedVisualPin,signal:AbortSignal){
  const url=p.uri+'?v='+p.sha256;
  const bytes=p.uri==='/models/world-v4/weiyang/original-rooms-v1/life-band.glb'
   ? await fetchResumableVisual(url,p.bytes,signal)
   : await fetch(url,{signal}).then(response=>{if(!response.ok)throw Error('verified visual HTTP '+response.status);return response.arrayBuffer()});
  signal.throwIfAborted();
  if(bytes.byteLength!==p.bytes||await digest(bytes)!==p.sha256)throw Error('verified visual integrity mismatch '+p.uri);
  signal.throwIfAborted();this.verified++;return bytes;
 }
 /** Unpinned legacy resources retain the old isolated decode path. Pinned
  * GLBs always decode the verified bytes, even without shareable textures.
  * External dependencies must be separately pinned or preparation fails. */
 async prepare(key:LoadKey,signal:AbortSignal):Promise<PreparedImages|undefined>{
  const at=resolve(document.baseURI,key.uri),pin=this.pins.get(at.pathname);
  if(at.origin!==location.origin||!pin||!(/\.(glb|gltf)$/.test(pin.uri)))return;
  if(pin.sha256!==key.contentHash||pin.bytes!==key.byteLength)throw Error('verified visual pin mismatch '+pin.uri);
  const glb=await this.fetchPin(pin,signal),data=new DataView(glb);
  let doc:Gltf;
  if(pin.uri.endsWith('.gltf')){
   // The JSON container must be self-contained or have separately pinned PNGs.
   // PlayCanvas receives these same checked bytes, not a second URL fetch.
   doc=JSON.parse(new TextDecoder().decode(glb)) as Gltf;
   if((doc.buffers??[]).some(b=>!b.uri||!b.uri.startsWith('data:')))throw Error('unverified external glTF buffer');
  }else{
   if(glb.byteLength<20||data.getUint32(0,true)!==0x46546c67||data.getUint32(4,true)!==2||data.getUint32(8,true)!==glb.byteLength||data.getUint32(16,true)!==0x4e4f534a)throw Error('invalid verified GLB');
   const jsonLength=data.getUint32(12,true);if(jsonLength>glb.byteLength-20)throw Error('invalid verified GLB JSON');
   doc=JSON.parse(new TextDecoder().decode(new Uint8Array(glb,20,jsonLength))) as Gltf;
  }
  const images=doc.images??[],used=new Set((doc.textures??[]).map(t=>t.source));
  if((doc.buffers??[]).some(b=>b.uri&&!b.uri.startsWith('data:')))throw Error('unverified external GLB buffer');
  const shareable=images.every((im,i)=>!!im.uri&&!im.uri.startsWith('data:')&&used.has(i))&&(doc.textures??[]).every(t=>!t.extensions&&Number.isInteger(t.source)&&t.source!>=0&&t.source!<images.length);
  const unique=new Map<string,VerifiedVisualPin>();
  for(const im of images){
   // Embedded data are already covered by the primary GLB hash.
   if(!im.uri||im.uri.startsWith('data:'))continue;
   const u=resolve(key.uri,im.uri),p=this.pins.get(u.pathname);
   if(u.origin!==location.origin||u.search||u.hash||!p||!p.uri.endsWith('.png'))throw Error('unverified external GLB image '+im.uri);
   unique.set(u.pathname,p);
  }
  if(key.verifiedPins){
   const expected=new Map(key.verifiedPins.map(p=>[p.uri,p]));
   if(expected.size!==key.verifiedPins.length||expected.size!==unique.size+1||!expected.has(pin.uri)||[...unique.keys()].some(uri=>!expected.has(uri))||!this.matchesPins(key.verifiedPins))throw Error('load-local GLB closure mismatch');
  }
  const urls=new Map<string,string>(),hashes=new Map<string,string>();
  let closed=false;
  const dispose=()=>{if(closed)return;closed=true;for(const u of urls.values())URL.revokeObjectURL(u);urls.clear();hashes.clear()};
  try{
   // Serial verification bounds temporary image-byte overlap; HTTP immutable
   // cache remains the encoded cache, not another persistent store.
   for(const [path,p] of unique){
    // Only the individually pinned, offline-derived mobile D09 AO may
    // replace its original visual bytes; the GLB and external source
    // closure are still checked above. Actual decoded image hash is used
    // for texture-object ownership, not the original 4K hash.
    const selected=d09MobileImagePin(p,this.nativeD09MobileAO);
    const bytes=await this.fetchPin(selected,signal),url=URL.createObjectURL(new Blob([bytes],{type:'image/png'}));
    urls.set(path,url);hashes.set(url,selected.sha256);
   }
   return {glb,hashes,shareable,imageUrl(uri){
    const u=resolve(key.uri,uri),value=urls.get(u.pathname);
    if(u.origin!==location.origin||!value)throw Error('verified GLB image closure changed');
    return value;
   },dispose};
  }catch(e){dispose();throw e}
 }
 private textureKey(t:Texture,sha:string,key:LoadKey):string|undefined{
  if(t.cubemap||t.volume||t.arrayLength>0||t.depth!==1||t.compareOnRead||t.storage||!t.getSource())return;
  return JSON.stringify([sha,key.decoderGeneration??'default',key.backendGeneration??'default',key.deviceGeneration??0,
    t.width,t.height,t.depth,t.format,t.type,t.encoding,t.mipmaps,t.numLevels,t.minFilter,t.magFilter,t.addressU,t.addressV,t.addressW,t.anisotropy,t.compareFunc,t.flipY,t.premultiplyAlpha]);
 }
 /** Called after real engine decode, before a container can be leased. */
 adopt(raw:unknown,hashes:ReadonlyMap<string,string>,key:LoadKey){
  const r=raw as {textures?:Asset[];materials?:Asset[]};
  if(!Array.isArray(r.textures)||!Array.isArray(r.materials)||r.materials.some(a=>!(a.resource instanceof StandardMaterial)))return;
  const mats=r.materials.map(a=>a.resource as StandardMaterial),groups=new Map<Texture,{assets:Asset[];key:string}>();
  for(const a of new Set(r.textures)){
   const sha=hashes.get((a.file as {url?:string}|null)?.url??''),t=a.resource;
   if(!sha||!(t instanceof Texture))continue;
   const k=this.textureKey(t,sha,key);if(!k)continue;
   const g=groups.get(t);
   if(g){if(g.key!==k)throw Error('inconsistent texture ownership');g.assets.push(a)}else groups.set(t,{assets:[a],key:k});
  }
  for(const [texture,g] of groups){
   // Public StandardMaterial map accessors, no private uniform rewriting.
   const references:{mat:Record<string,unknown>;slot:string}[]=[];
   for(const material of mats){
    const mat=material as unknown as Record<string,unknown>;
    for(const slot of materialSlots)if(mat[slot]===texture)references.push({mat,slot});
   }
   if(!references.length)continue;
   let entry=this.entries.get(g.key);
   if(!entry){entry={texture,refs:0};this.entries.set(g.key,entry);this.adopted++}
   else if(entry.texture!==texture){
    for(const ref of references)ref.mat[ref.slot]=entry.texture;
    for(const mat of new Set(references.map(r=>r.mat))) (mat as unknown as StandardMaterial).update();
    for(const a of g.assets)a.resource=entry.texture;
    texture.destroy();this.hits++;
   }
   const owned=entry;
   for(const asset of g.assets){
    owned.refs++;
    asset.once('unload',()=>{
     // Asset.unload copies old resources AFTER this event (pinned PC).
     // Detach before its native destructor to avoid killing another owner.
     asset.resources=[];
     if(--owned.refs===0){if(this.entries.get(g.key)===owned)this.entries.delete(g.key);owned.texture.destroy()}
    });
   }
  }
 }
 get diagnostics(){
  const entries=[...this.entries.values()];
  return {textures:entries.length,references:entries.reduce((n,e)=>n+e.refs,0),gpuEstimatedBytes:entries.reduce((n,e)=>n+e.texture.gpuSize,0),hits:this.hits,adopted:this.adopted,verifiedResources:this.verified};
 }
}
