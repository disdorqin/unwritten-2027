/** Pinned X01 landing-kit hulls.
 *
 * One source of truth for three places that must agree byte for byte: the
 * client mission scene that mounts them, the formal isolated host that refuses
 * any other bytes at `/models/...`, and the release package verifier. Values
 * are the frozen `assets-source/world-v4/space/d19-landing-kit/variant.json`
 * definitions; a drift fails closed in all three.
 */
export type X01HullRole='expedition'|'interceptor'|'escort'|'transport-engineering';
export type X01HullPin=Readonly<{id:string;role:X01HullRole;uri:string;sha256:string;bytes:number}>;
export const x01LandingKitPins:readonly X01HullPin[]=Object.freeze([
 Object.freeze({id:'uw.space.d19-landing-kit.expedition',role:'expedition',uri:'/models/world-v4/space/d19-landing-kit/expedition.glb',sha256:'9324a3a4e696365ec7fb8ed757520a518a2d3b6c781ddb6aaf54effaed4a907b',bytes:5320}),
 Object.freeze({id:'uw.space.d19-landing-kit.interceptor',role:'interceptor',uri:'/models/world-v4/space/d19-landing-kit/interceptor.glb',sha256:'ec744fb1e856e5b26cb1e81e4653b1914eb5bb54819dd5ed9bf2318da9fb41bc',bytes:5320}),
 Object.freeze({id:'uw.space.d19-landing-kit.escort',role:'escort',uri:'/models/world-v4/space/d19-landing-kit/escort.glb',sha256:'e71539de1033705c70c9fd013a61412cfa71b9230f15aff080bdc8cd88e0d079',bytes:5320}),
 Object.freeze({id:'uw.space.d19-landing-kit.transport-engineering',role:'transport-engineering',uri:'/models/world-v4/space/d19-landing-kit/transport-engineering.glb',sha256:'9634baf235a2dfc8cf68fb932cb496136a06646f34798b742193ad85cd4d2cc6',bytes:5320}),
]);
export const x01LandingKitPinFor=(role:X01HullRole):X01HullPin|undefined=>x01LandingKitPins.find(p=>p.role===role);
