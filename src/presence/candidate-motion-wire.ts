/** Negotiated candidate WS extension. The original 12-byte input and
 * complete snapshot frame remain unchanged for legacy clients and POLL.
 * Deltas update existing AOI members only; they never change membership. */
import {RECORD_BYTES,readRecord,writeSnapshot,type PresenceRecord} from './protocol.js';
/** v1 shipped with a six-record near frame. v2 raises the ceiling to sixteen
 * so a dense room can refresh every dirty actor inside the near radius. Keep
 * both names: a v1 client still advertises v1 and its decoder rejects any
 * larger frame, so the host must honour the advertised version per peer. */
export const candidateMotionCapabilityV1='near-motion-v1';
export const candidateMotionCapabilityV2='near-motion-v2';
export const candidateMotionCapability=candidateMotionCapabilityV2;
export const candidateFootPrefix=0x40;
export const candidateNearMask=0x80;
/** Wire ceiling. A per-peer limit may be lower; see `candidateNearLimitFor`. */
export const candidateNearLimit=16;
export const candidateNearLimitV1=6;
export function candidateNearLimitFor(capability:unknown):number|undefined{
 if(capability===candidateMotionCapabilityV2)return candidateNearLimit;
 if(capability===candidateMotionCapabilityV1)return candidateNearLimitV1;
 return undefined;
}
/** 2026-12-13: the dense-room near lane could not keep up with the near radius.
 * A 16 m radius around a full plaza holds far more than six dirty actors, so a
 * six-record frame left every co-located peer waiting several rotation cycles
 * (measured 64-guest staleness P95 361 ms). The near mask already reserves
 * seven count bits, so the v2 per-frame ceiling is 16 while an empty or sparse
 * room still sends only what changed. */
export const candidateNearRadius=16;
export const candidateFootBytes=9+RECORD_BYTES;
export function writeCandidateFoot(record:PresenceRecord,revision:number,version:number){
 if(![revision,version].every(v=>Number.isInteger(v)&&v>=0&&v<=0xffffffff))return;
 const bytes=new Uint8Array(candidateFootBytes),v=new DataView(bytes.buffer);
 v.setUint8(0,candidateFootPrefix);v.setUint32(1,revision,true);v.setUint32(5,version,true);
 const r=[record.id,record.east,record.north,record.height,record.yaw,record.seq];
 r.forEach((x,i)=>v.setUint16(9+i*2,x,true));return bytes;
}
export function readCandidateFoot(bytes:Uint8Array){
 if(bytes.byteLength!==candidateFootBytes||bytes[0]!==candidateFootPrefix)return;
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength),record=readRecord(bytes.subarray(9));
 if(!record)return;
 return {record,revision:v.getUint32(1,true),version:v.getUint32(5,true)};
}
export function writeCandidateNear(records:readonly PresenceRecord[]){
 if(!records.length||records.length>candidateNearLimit||new Set(records.map(r=>r.id)).size!==records.length)throw Error('invalid near snapshot');
 const bytes=writeSnapshot(records);bytes[0]=candidateNearMask|records.length;return bytes;
}
export function decodeCandidateNear(data:ArrayBuffer){
 const b=new Uint8Array(data),count=b[0]&0x7f;
 if((b[0]&candidateNearMask)===0||!count||count>candidateNearLimit||b.length!==1+count*RECORD_BYTES)return;
 const ids=new Set<number>(),v=new DataView(data);
 for(let i=0;i<count;i++){const id=v.getUint16(1+i*RECORD_BYTES,true);if(!id||ids.has(id))return;ids.add(id);}
 const copy=b.slice();copy[0]=count;return copy.buffer;
}
