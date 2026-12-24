// Presence/HUD draws or an indexed (but as yet invisible) tile cannot prove
// the player saw their world. Match the active camera's culled bucket to
// a currently mounted domain root, including nested and instanced meshes.
type Node={readonly parent:Node|null};
export function firstWorldFrame(
 frame:{rendered?:boolean;draws:number}|null|undefined,
 visible:{opaque:readonly {node:Node}[];transparent:readonly {node:Node}[]}|undefined,
 world:Iterable<Node>,
){
 if(!frame?.rendered||!(frame.draws>0)||!visible)return false;
 const roots=new Set(world);if(!roots.size)return false;
 for(const bucket of [visible.opaque,visible.transparent])for(const mesh of bucket)
  for(let node:Node|null=mesh.node;node;node=node.parent)if(roots.has(node))return true;
 return false;
}

// Only an accepted current-domain ride with its own version-checked cabin
// presentation may replace the walking-foot prerequisite during recovery.
export function confirmedCabinView(
  state:{ride:{rideId:string;line:number;cabin:number;domain:string;domainRevision:number}|null|undefined;pending:boolean;recovery:boolean},
  car:{rideId:string;line:number;cabin:number}|null|undefined,domain:string,revision:number,
){
 const r=state.ride;
 return !!r&&!state.pending&&!state.recovery&&!!car&&r.rideId===car.rideId&&r.line===car.line&&r.cabin===car.cabin&&r.domain===domain&&r.domainRevision===revision;
}

/** The current-domain authoritative rail passenger and exact leased/rendered
 * train art are both required; a pending command or an absent train never
 * dismisses the protective loading cover. Walking remains locked. */
export const confirmedRailView=(domain:string,locked:boolean,passenger:{rideId:string}|undefined,artReady:boolean,rootMounted:boolean)=>
 domain==='town'&&locked&&!!passenger&&/^[0-9a-f]{32}$/.test(passenger.rideId)&&artReady&&rootMounted;

/** An accepted POLL fallback is a live gameplay link, just like joined WS. */
export const activeGameplayLink=(status:string)=>status==='connected'||status==='polling';


// A locked reconnect may be waiting for the player's recovery consent before
// it can ever have a certified walking foot. Reveal just the protected view;
// rendering and the real arrival/landing checks remain separately mandatory.
export const mayRevealStartupFrame=(rider:boolean,campPrompt:boolean,waiting:boolean,locked:boolean,grounded:boolean)=>
 rider||campPrompt||waiting&&!locked&&grounded;

/** A fresh central plaza view must not reveal after just one mounted building.
 * Limit the gate to the original street assembly + original skyline, not
 * all town fill/map content. Restores elsewhere and protected transport keep
 * their existing arrival rules. Registry data is the sole geometry owner. */
export function originalPlazaStartupChunks(chunks:readonly {chunkId:string;domainId:string}[]):string[]{
 return chunks.filter(c=>c.domainId==='town'&&(c.chunkId==='town-street'||
   c.chunkId.startsWith('town-street-')||c.chunkId==='town-core-tavern-captured'||c.chunkId==='town-skyline')).map(c=>c.chunkId);
}
export function missingOriginalPlazaStartupChunks(ids:readonly string[],domain:string,foot:{east:number;north:number},
 released:boolean,ready:(id:string)=>boolean):string[]{
 if(!originalPlazaStartupActive(domain,foot,released))return [];
 return ids.filter(id=>!ready(id));
}

/** The original 3.6 outdoor camera used 2400m, including the original
 * mountain/return approaches. Keep the 4.0 bounded defaults for interior
 * and new-world domains; this changes only culling, not residency or S. */
export const originalOutdoorFarClip=(legacy:boolean,domain:string,otherwise:number)=>
 legacy&&['town','west','mountain','summit'].includes(domain)?2400:otherwise;

export const originalPlazaStartupActive=(domain:string,foot:{east:number;north:number},released:boolean)=>
 !released&&domain==='town'&&foot.east>=161&&foot.east<=251&&foot.north>=152&&foot.north<=212;
/** Preserve the central plaza's actual original ridge silhouette, not just
 * the low foothills and the grey distant proxy. Prefer the original nearest
 * five tiles, then the high terrain intersecting the default north view.
 * Bound additional residency; the normal loader still assigns distance LOD
 * and exact V/S authority. No extra meshes or force-loaded high detail. */
export function originalPlazaFrontChunks(owners:readonly {id:string;scope:{west:number;east:number;south:number;north:number};maxHeight:number}[],
 foot:{east:number;north:number;height?:number}):string[]{
 if(!originalPlazaStartupActive('town',foot,false))return [];
 const rows=owners.map(({id,scope:b,maxHeight})=>{
  const dx=Math.max(b.west-foot.east,0,foot.east-b.east),dn=Math.max(b.south-foot.north,0,foot.north-b.north),d=Math.hypot(dx,dn);
  return {id,d,visible:dn>0&&dx<=dn&&dn<=520,angle:(maxHeight-(foot.height??12)-1.62)/Math.max(1,d)};
 });
 const near=rows.filter(x=>x.d<=200).sort((a,b)=>a.d-b.d||a.id.localeCompare(b.id)).slice(0,5);
 const nearest=new Set(near.map(x=>x.id));
 const skyline=rows.filter(x=>x.visible&&x.angle>=.23&&!nearest.has(x.id))
  .sort((a,b)=>b.angle-a.angle||a.id.localeCompare(b.id)).slice(0,22);
 return [...near,...skyline].map(x=>x.id);
}

/** While the original plaza HTML cover is still waiting for required V/S,
 * hidden ordinary draws add GPU backlog without showing the player anything.
 * Never suppress an active view, protected arrival, recovery, or other domain. */
export const holdPassivePlazaDraws=(passive:boolean,plazaWaiting:boolean,ready:boolean,available:boolean)=>
 passive&&plazaWaiting&&!ready&&available;
export const originalWorldWaitNotice='等待真实世界画面超时，继续恢复资源';
export const clearRecoveredWorldWait=(log:readonly string[])=>log.filter(t=>t!==originalWorldWaitNotice);
