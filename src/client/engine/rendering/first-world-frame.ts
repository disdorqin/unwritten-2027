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

/** An accepted POLL fallback is a live gameplay link, just like joined WS. */
export const activeGameplayLink=(status:string)=>status==='connected'||status==='polling';


// A locked reconnect may be waiting for the player's recovery consent before
// it can ever have a certified walking foot. Reveal just the protected view;
// rendering and the real arrival/landing checks remain separately mandatory.
export const mayRevealStartupFrame=(rider:boolean,campPrompt:boolean,waiting:boolean,locked:boolean,grounded:boolean)=>
 rider||campPrompt||waiting&&!locked&&grounded;
