// Read-only source-derived anchor survey; no mount or registry mutation.
import {writeFileSync,mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {firstMineConnectionDatum as first,firstMineDownFoot,secondMineRegisteredFeet,secondMineWorldFrame} from '../../../src/shared/underground-second-mine-presence-domain.js';
import {r30DeepFrames,r30DeepLocalFeet,r30DeepWorldFeet,r30DepthLinks,r30LinkFloor,r30LinkPoint,r30LinkPassage,r30LinkRibs,r30LinkLanternStations,r30LayerWorld} from '../../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.js';
import {makeR30CrystalFrame,crystalThreshold} from '../../voxel-tavern/town-blockout/town-c-r30-crystal-support.js';
import {crystalCavernPlan,crystalCavernToWorld} from '../../voxel-tavern/town-blockout/underground-crystal-cavern.js';
import {surveyR30ReturnRelocation,r30ReturnRelocationCandidate} from '../../voxel-tavern/town-blockout/town-c-r30-return-relocation-candidate.js';
import {undergroundZodiacSites} from '../../../src/shared/underground-zodiac-sites.js';
const mine=([x,y,z]:readonly [number,number,number])=>{const {landing:o,yaw,localPool:p}=first,c=Math.cos(yaw),s=Math.sin(yaw);return {east:o.east+c*(x-p[0])+s*(z-p[2]),north:o.north+s*(x-p[0])-c*(z-p[2]),height:o.height+y-p[1]}};
const crystal=makeR30CrystalFrame(mine,first.yaw)!;
const controls=[[0,0,0],[1,0,0],[0,1,0],[0,0,1]] as const;
const frames=Object.entries(r30DeepFrames).map(([id,f])=>({id,frame:f,controls:controls.map(([east,north,height])=>({local:[east,north,height],world:r30LayerWorld(f,{east,north,height})}))}));
const links=r30DepthLinks.map(l=>({ ...l,ribs:r30LinkRibs(l),lanterns:r30LinkLanternStations(l),samples:Array.from({length:l.length*4+1},(_,i)=>{const t=i/4;return {along:t,floor:r30LinkFloor(l,t),points:[-1,0,1].map(x=>{const p=r30LinkPoint(l,t,x)!;if(!r30LinkPassage(l,p.east,p.north,.27,1.8))throw Error(l.id+' '+t);return p})}})}));
const output={candidateOnly:true,authority:'unbound',first,firstControls:controls.map(p=>({local:p,world:mine([p[0],p[2],-p[1]])})),firstMineDownFoot,secondMineWorldFrame,secondMineRegisteredFeet,frames,localFeet:r30DeepLocalFeet,worldFeet:r30DeepWorldFeet,crystal:{frame:crystal,threshold:crystalThreshold(crystal),controls:controls.map(p=>({local:p,world:crystalCavernToWorld(crystal,[p[0],p[2],p[1]])})),entry:crystalCavernToWorld(crystal,[crystalCavernPlan.entry.east,crystalCavernPlan.entry.height,crystalCavernPlan.entry.north]),exit:crystalCavernToWorld(crystal,[crystalCavernPlan.exit.east,crystalCavernPlan.exit.height,crystalCavernPlan.exit.north])},returnStation:{...surveyR30ReturnRelocation(),source:r30ReturnRelocationCandidate},zodiac:undergroundZodiacSites,links};
const dest=resolve('assets-source/world-v4/underground/r4');mkdirSync(dest,{recursive:true});writeFileSync(resolve(dest,'legacy-survey.json'),JSON.stringify(output,null,2)+'\n');
console.log('R4_SURVEY',frames.length,links.map(l=>[l.id,l.length,l.samples.length]),output.crystal.threshold,output.returnStation.axisError);
