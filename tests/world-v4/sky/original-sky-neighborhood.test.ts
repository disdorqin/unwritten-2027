import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createOriginalSkyEastStatic} from '../../../src/server/original-sky-east-static';
import {createOriginalSkyAcademyStatic} from '../../../src/server/original-sky-academy-static';
import {originalSkyAnnexNeighbourhoodSelection} from '../../../src/client/engine/world/original-sky-academy-intake';
import {loadOriginalSkyEastSupport} from '../../../src/client/engine/physics/original-sky-east-support';
import {parseCollisionSidecar} from '../../../src/client/engine/physics/collision-sidecar';

test('original annex retains every occupied shell and keeps the closed academy door and cliff solid', async()=>{
 const west=await createOriginalSkyEastStatic(process.cwd(),true),annex=createOriginalSkyAcademyStatic(process.cwd(),true);
 const {registry,visualDependencies}=originalSkyAnnexNeighbourhoodSelection();
 const list=registry.chunks.flatMap(c=>c.instances);
 assert.equal(visualDependencies.size,114);
 assert.equal(list.length,535,'includes the original receiving terrain, academy, residential cells and atomic expansion-island extension');
 assert.equal(new Set(list.map(i=>i.instanceId)).size,535);
 assert.equal(list.filter(i=>i.assetId.endsWith('.d-r5-aligned')).length,10,'two reused authored houses are placed on their respective expansion islands');
 assert(registry.chunks.every(c=>!Object.hasOwn(c,'portals')));
 // The shipping loader rejects a strict mount if a blocker is named as
 // a floor owner. Every exact S pin, including the closed leaves, remains.
 const pinned=new Map([...Object.values(registry.sharedAssets??{}),...registry.chunks.flatMap(c=>c.assets??[])].map(a=>[a.assetId,a]));
 assert.equal(pinned.size,99);
 for(const a of pinned.values()){
  const c=a.collision;
  assert(c.sha256&&c.byteLength,'all physical roles retain their exact S pin');
  const sidecar=parseCollisionSidecar(JSON.parse(Buffer.from(await annex.supportBytes(c.uri)).toString('utf8')),a.assetId);
  assert.equal(c.supportRequired,(sidecar.floors.length+(sidecar.surfaces?.length??0))>0,a.assetId);
 }
 assert.equal(pinned.get('uw.sky.academy.door-left')!.collision.supportRequired,false);
 assert.equal(pinned.get('uw.sky.academy.decks')!.collision.supportRequired,true);
 const authority=await loadOriginalSkyEastSupport(west.supportBytes,undefined,true,{registry,read:annex.supportBytes});
 assert.equal(authority.sampled(134.87,32,750,.035),750);
 assert.equal(authority.sampled(224,94.5,750,.035),750);
 assert.equal(authority.sampled(126,100,750,.035),undefined,'residential cliff remains void');
 const stopped=authority.sampled(224,96.3768,750.1,.10);
 assert.equal(stopped,undefined,'the original double leaf is still closed under production capsule rules');
 const older=await loadOriginalSkyEastSupport(west.supportBytes,undefined,true);
 assert.equal(older.sampled(224,94.5,750,.035),undefined,'disabled neighborhood must not silently grant movement');

 // Verify a continuous legal route against real authoritative checks,
 // including the original residences between the bridge and academy area.
 const start={east:135,north:32,height:750},goal={east:224,north:94.5,height:750};
 const plan=[start,{east:176,north:32,height:750},{east:192,north:45,height:750},{east:209,north:66,height:750},goal];
 let checks=0,blocked=0;
 for(let i=1;i<plan.length;i++){
  const a=plan[i-1]!,b=plan[i]!,m=Math.ceil(Math.hypot(b.east-a.east,b.north-a.north)/.14);
  for(let j=1;j<=m;j++){
   const p={east:a.east+(b.east-a.east)*(j-1)/m,north:a.north+(b.north-a.north)*(j-1)/m,height:750};
   const q={east:a.east+(b.east-a.east)*j/m,north:a.north+(b.north-a.north)*j/m,height:750};
   if(!authority.canStep(p,q,()=>false)||!authority.canStep(q,p,()=>false))blocked++;
   checks++;
  }
 }
 // First preserve the original resident-to-academy approach. The island tour
 // below follows the measured clear corridor around the academy and roofs.
 console.log(JSON.stringify({sourceApproachSamples:checks,blockedStraightLineSamples:blocked}));
 assert(checks>800);assert.equal(blocked,0,'fixed original approach must clear all authored blockers both ways');
 const residentialApproach:[number,number][]=[[224,90]];
 for(let east=223.5;east>=217;east-=.5)residentialApproach.push([east,90]);
 for(let n=1;n<=5;n++)residentialApproach.push([216.5-n*.5,90+n*.5]);
 residentialApproach.push([213.5,93.5],[213,94],[212.5,94.5],[212.5,95],[212.5,95.5],[212,96],[211.5,96.5]);
 for(let north=97;north<=107;north+=.5)residentialApproach.push([211.5,north]);
 for(let n=1;n<=38;n++)residentialApproach.push([211-n*.5,107.5+n*.5]);
 residentialApproach.push([192,127],[192,128]);
 const ecologyNorthPath:[number,number][]=[];for(let north=206.5;north<=271.5;north+=2.5)ecologyNorthPath.push([214,north]);
 for(let east=212;east>=194;east-=2)ecologyNorthPath.push([east,271.5]);
 ecologyNorthPath.push([192,280]);
 const craftApproach:[number,number][]=[[224,90],[225.5,88],[227.5,86],[229.5,84],[231.5,82],[233.5,80],[235.5,78],[236.5,77],[239.5,77],[241.5,76.5],[243.5,74.5],[245.5,72.5],[247.5,70.5],[249.5,68.5],[251.5,66.5],[253.5,64.5],[255,64]];
 const expansion:[number,number][]=[...residentialApproach,[192,192],[192,204],[160,204],[160,244],[160,280],
  [192,280],[192,244],[214,244],[214,204],...ecologyNorthPath,[192,244],[160,244],[160,204],[192,204],[192,128],
  ...residentialApproach.slice(0,-1).reverse(),...craftApproach.slice(1),[320,64],[350,64],[350,62.5],[350,61],[350,59.5],[350,58],[350,56.5],[350,55],[350,53.5],[350,52],[350,50.5],[351,49],[351.5,48.5],[352,47.5],[351.5,46],[351,46],[351.5,46],[352,47.5],[351.5,48.5],[351,49],[350,50.5],[350,52],[350,53.5],[350,55],[350,56.5],[350,58],[350,59.5],[350,61],[350,62.5],[350,64],[350,88],[362,64],[385,64],[385,38],[385,64],
  [402,64],[402,64],[385,64],[362,64],[350,64],[320,64],[255,64],...craftApproach.slice(0,-1).reverse(),...residentialApproach.slice(1),[192,128],[192,45],[176,32],[134.87,32]];
 let expansionChecks=0,expansionBlocked=0;
 for(let i=1;i<expansion.length;i++){
  const a=expansion[i-1]!,b=expansion[i]!,m=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.14);
  for(let j=1;j<=m;j++){
   const p={east:a[0]+(b[0]-a[0])*(j-1)/m,north:a[1]+(b[1]-a[1])*(j-1)/m,height:750};
   const q={east:a[0]+(b[0]-a[0])*j/m,north:a[1]+(b[1]-a[1])*j/m,height:750};
   if(!authority.canStep(p,q,()=>false)||!authority.canStep(q,p,()=>false))expansionBlocked++;
   expansionChecks++;
  }
 }
 console.log(JSON.stringify({functionalIslandWalkSamples:expansionChecks,blocked:expansionBlocked}));
 assert(expansionChecks>2000);assert.equal(expansionBlocked,0,'residential bridge → ecology → craft → return is clear in both directions');
});
