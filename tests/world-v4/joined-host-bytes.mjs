// Mirror prepare=c-joined-host: canonical pinned JSON first, static bytes otherwise.
import {readFileSync} from 'node:fs';
import {createCJoinedPinnedJson} from '../../src/server/c-joined-pinned-json.mjs';
const pinned=createCJoinedPinnedJson('public/models');
export async function getJoinedHostBytes(uri,signal){
 signal?.throwIfAborted();
 const path=uri.split('?')[0];
 return Uint8Array.from(pinned.get(path)??readFileSync('public'+path)).buffer;
}
