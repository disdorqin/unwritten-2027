/** Reviewed original TLS 4K AO family. Only these exact GLBs may share the
 * texture or use the one-at-a-time 96 MiB decoded clone ceiling. */
import type {VerifiedVisualPin} from './verified-texture-pool';
const uri='/models/world-v4/space/tls-v1/';
export const d07ServiceAOPins:readonly VerifiedVisualPin[]=[
 {uri:uri+'crate_a.glb',bytes:181392,sha256:'04d8bcf6c160023cce126663a664be858cfc9cde47fb0be9e21ca4c5760f17e5'},
 {uri:uri+'hab_bay.glb',bytes:641528,sha256:'49dc6960ecc718357a7a7e4785eb4e3a2be47c2de86dfdebfe02025a1527104d'},
 {uri:uri+'locker.glb',bytes:195996,sha256:'61bc4b55021b7ec361d664265f77246d096827cecb8c928a67a681f8ad1e03e5'},
 {uri:uri+'rack.glb',bytes:640784,sha256:'4801fecdbd04cf9011d3ce00cd8d5bb92c4ab85ab4560172f3f31bdd1bae2ccf'},
 {uri:uri+'bulkhead.glb',bytes:145672,sha256:'872542d517e801470c32f3bbfe6bf8f2710979ce85db5ddd94b811232151e52f'},
 {uri:uri+'cockpit-body.glb',bytes:17197596,sha256:'4a32e2868ce87e26571c0bd203014a98a97d85f46cdccb6db8cc547da0743444'},
 {uri:uri+'corr_bay.glb',bytes:692512,sha256:'bd9e43ec72c18f637117ec254bb4ed8767013474854e8f60c6e2883e2c227083'},
 {uri:uri+'shared/kit_ao.png',bytes:719530,sha256:'512fcf62bd1266ad55489385b0f7499f1d1d2b0f7940e20b794e31384b6449a8'},
];
const same=(a:VerifiedVisualPin,b:VerifiedVisualPin)=>a.uri===b.uri&&a.sha256===b.sha256&&a.bytes===b.bytes;
export function exactD07ServiceAOClosure(pins:readonly VerifiedVisualPin[]|undefined){
 return !!pins&&pins.length===2&&pins.some(x=>same(x,d07ServiceAOPins.at(-1)!))&&pins.some(x=>d07ServiceAOPins.slice(0,-1).some(y=>same(x,y)));
}
export const isD09NativeAsset=(id:string)=>/^d09-(expedition|escort|interceptor|transport-engineering):/.test(id);
export function d07ServiceAtomicMountLimit(assetId:string,pins:readonly VerifiedVisualPin[]|undefined){
 return (assetId.startsWith('d07-service:')||isD09NativeAsset(assetId))&&exactD07ServiceAOClosure(pins)?(isD09NativeAsset(assetId)&&pins?.some(p=>p.uri===uri+'cockpit-body.glb')?128:96)*1024*1024:80*1024*1024;
}

/** On the D09 mobile visual tier, a known oversized decoded clone is not
 * queued forever. The scene still uses the exact original V/S ownership,
 * and the host may retreat from its still-certified D07 port. */
export function d09MobileAtomicMountLimit(assetId:string,pins:readonly VerifiedVisualPin[]|undefined,mobile:boolean){
 const original=d07ServiceAtomicMountLimit(assetId,pins);
 return mobile&&isD09NativeAsset(assetId)?Math.min(original,96*1024*1024):original;
}
