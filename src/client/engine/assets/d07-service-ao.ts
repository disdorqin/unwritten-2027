/** Reviewed original TLS 4K AO family. Only these exact GLBs may share the
 * texture or use the one-at-a-time 96 MiB decoded clone ceiling. */
import type {VerifiedVisualPin} from './verified-texture-pool';
const uri='/models/world-v4/space/tls-v1/';
export const d07ServiceAOPins:readonly VerifiedVisualPin[]=[
 {uri:uri+'crate_a.glb',bytes:181392,sha256:'04d8bcf6c160023cce126663a664be858cfc9cde47fb0be9e21ca4c5760f17e5'},
 {uri:uri+'hab_bay.glb',bytes:641528,sha256:'49dc6960ecc718357a7a7e4785eb4e3a2be47c2de86dfdebfe02025a1527104d'},
 {uri:uri+'locker.glb',bytes:195996,sha256:'61bc4b55021b7ec361d664265f77246d096827cecb8c928a67a681f8ad1e03e5'},
 {uri:uri+'rack.glb',bytes:640784,sha256:'4801fecdbd04cf9011d3ce00cd8d5bb92c4ab85ab4560172f3f31bdd1bae2ccf'},
 {uri:uri+'shared/kit_ao.png',bytes:719530,sha256:'512fcf62bd1266ad55489385b0f7499f1d1d2b0f7940e20b794e31384b6449a8'},
];
const same=(a:VerifiedVisualPin,b:VerifiedVisualPin)=>a.uri===b.uri&&a.sha256===b.sha256&&a.bytes===b.bytes;
export function exactD07ServiceAOClosure(pins:readonly VerifiedVisualPin[]|undefined){
 return !!pins&&pins.length===2&&pins.some(x=>same(x,d07ServiceAOPins[4]!))&&pins.some(x=>d07ServiceAOPins.slice(0,4).some(y=>same(x,y)));
}
export function d07ServiceAtomicMountLimit(assetId:string,pins:readonly VerifiedVisualPin[]|undefined){
 return assetId.startsWith('d07-service:')&&exactD07ServiceAOClosure(pins)?96*1024*1024:80*1024*1024;
}
