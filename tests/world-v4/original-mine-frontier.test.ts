import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import test from 'node:test';
import {createWestCraterStatic} from '../../src/server/west-crater-static';
import {exactPinnedJson} from '../../src/server/c-p01-pinned-json.mjs';
import {originalReturnRoomPin} from '../../src/client/engine/physics/original-return-room';
import {originalMineFrontier} from '../../src/client/engine/physics/original-mine-frontier';
import {loadOriginalFirstBed} from '../../src/client/engine/world/original-first-bed-intake';
import {loadOriginalLowerReturn} from '../../src/client/engine/world/original-lower-return-intake';
import {snowSites,snowGroupSpawns,minerSpawns} from '../../src/shared/original-mine-encounter-pins';
import {originalSnakeSpawns} from '../../src/client/engine/world/original-r30-snake';
const visual='067d4bdca976ca860c9ea26b00414a3c6bd5b436f47c581bf65053f3aa943ffd';
const mask=originalMineFrontier(visual);
test('different visual, off-grid, 43 originally exposed void cells and closed crystal gate fail closed',()=>{
 assert.throws(()=>originalMineFrontier('wrong'));assert.throws(()=>originalMineFrontier(undefined));
 for(const [x,z]of [[NaN,60],[0,140],[0,0],[90,70],[-80,Infinity]])assert.equal(mask.contains(x!,z!),false);
 const bad=["67:289","62:290","67:290","62:291","67:291","62:292","67:292","62:293","67:293","62:294","67:294","62:295","67:295","62:296","67:296","62:297","67:297","62:298","67:298","62:299","67:299","62:300","67:300","62:301","67:301","62:302","67:302","62:303","67:303","62:304","67:304","62:305","67:305","62:306","67:306","62:307","67:307","62:308","67:308","62:309","67:309","62:310","67:310"];
 for(const name of bad){const [i,j]=name.split(':').map(Number);for(const a of [.02,.5,.98])for(const b of [.02,.5,.98])assert.equal(mask.contains(-13+(i!+a)*.2,75+(j!+b)*.2),false,name);}
});
test('ordinary signed first bed + ordinary return owner support the 34 known encounter and collection positions',async()=>{
 const http=await createWestCraterStatic('public/models');
 const get=async(u:string)=>{const path=u.split('?')[0]!;if(path.endsWith('/room-policy.json'))return Uint8Array.from(exactPinnedJson(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json'),originalReturnRoomPin.sha256,originalReturnRoomPin.bytes)).buffer;const asset=await http.read(path);assert(asset,path);return Uint8Array.from(asset.bytes).buffer;};
 const signal=new AbortController().signal,bed=await loadOriginalFirstBed(signal,get),phase=await loadOriginalLowerReturn(signal,[...bed.sourceGridSurfaces.values()][0]!,get),s=phase.sourceGridSurfaces.get('original-lower-return-mine-cut')!;
 let count=0;for(const [id,[east,north]] of Object.entries({...originalSnakeSpawns,...minerSpawns,...snowGroupSpawns,...snowSites})){const result=s.sample(east,north);assert.ok(result&&Number.isFinite(result.heightH),id);assert.ok(result.heightH>=-91.2&&result.heightH<=-90,id);count++;}
 assert.equal(count,34);
});
