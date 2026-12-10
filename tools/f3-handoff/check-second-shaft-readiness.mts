import {readFileSync} from 'node:fs';
import {loadOriginalFirstBed} from '../../src/client/engine/world/original-first-bed-intake';
import {loadOriginalLowerReturn} from '../../src/client/engine/world/original-lower-return-intake';
import {r30InterlayerLiftSite as site} from '../voxel-tavern/town-blockout/town-c-r30-interlayer-lift';
import {createWestCraterStatic} from '../../src/server/west-crater-static';
import {exactPinnedJson} from '../../src/server/c-p01-pinned-json.mjs';
import {originalReturnRoomPin} from '../../src/client/engine/physics/original-return-room';
const http=await createWestCraterStatic('public/models');
const get=async(u:string)=>{const p=u.split('?')[0]!;if(p.endsWith('/room-policy.json'))return Uint8Array.from(exactPinnedJson(readFileSync('assets-source/world-v4/legacy/runtime/c-original-return-room-policy-r1.json'),originalReturnRoomPin.sha256,originalReturnRoomPin.bytes)).buffer;const a=await http.read(p);if(!a)throw Error('missing '+p);return Uint8Array.from(a.bytes).buffer;};
const signal=new AbortController().signal,bed=await loadOriginalFirstBed(signal,get),mine=await loadOriginalLowerReturn(signal,[...bed.sourceGridSurfaces.values()][0]!,get);
import {createOriginalDeepApertureOwner,verifyOriginalDeepApertureOwner,originalDeepAperturePins} from '../../src/client/engine/physics/original-deep-aperture-owner';
const g=mine.sourceGridSurfaces.get('original-lower-return-mine-cut')!,f=site.upper.foot;
let legal=0,hit=0;for(let j=-8;j<=8;j++)for(let i=-8;i<=8;i++){const de=i*.05,dn=j*.05;if(Math.hypot(de,dn)>.4)continue;legal++;const h=g.sample(f.east+de,f.north+dn)?.heightH;if(h!==undefined&&Math.abs(h-f.height)<=.025){hit++}}
console.log(JSON.stringify({site,standing:hit,total:legal,domains:mine.registry.chunks.map(c=>[c.chunkId,c.domainId]),center:g.sample(f.east,f.north)?.heightH}));
const p=originalDeepAperturePins.river,side=await verifyOriginalDeepApertureOwner('river',Uint8Array.from(readFileSync("public"+p.uri)).buffer);
const patch=createOriginalDeepApertureOwner(side,side.ownerChunk,'closed'),foot=site.lower.foot;
const got=patch.providers[0].sample(foot.east,foot.north);
console.log(JSON.stringify({certifiedRegionForOldRiverOnly:side.region,remoteRiverFoot:patch.oldSafeFoot,liftLower:foot,distance:Math.hypot(patch.oldSafeFoot[0]-foot.east,patch.oldSafeFoot[1]-foot.north),lowerSupportedByOldRiverAperture:!!got,entryAllowed:side.entryAllowed}));
