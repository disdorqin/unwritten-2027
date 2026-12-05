/** Inspect actual original source meshes in isolated process.
 * No server, no browser, no old source modifications. Candidate wall cuts
 * remain closed in the game; emitted local source triangles are review data. */
import {writeFileSync} from 'node:fs';
import {Matrix4,Vector3,Mesh,InstancedMesh,Group} from 'three';
import {createUndergroundMineLayout} from '../../../src/shared/underground-mine-layout.js';
import {resolveUndergroundCampPickaxeSite} from '../../../src/shared/underground-camp-pickaxe.js';
import {undergroundMineSpec} from '../../voxel-tavern/town-blockout/underground-domain-host.js';
import {secondMineRooms,secondMineAnchors,canStandSecondMine} from '../../../src/shared/underground-second-mine-layout.js';
import {buildTownC2R30Enclosure} from '../../voxel-tavern/town-blockout/town-c2-r30-enclosure.js';
import {warriorCityShellPieces,createWarriorCityShell} from '../../voxel-tavern/town-blockout/underground-warrior-city-shell.js';
import {warriorForgeHallSite} from '../../voxel-tavern/town-blockout/underground-warrior-forge-hall.js';
import {createTownC2R30PalaceShell,c2R30PalacePlan} from '../../voxel-tavern/town-blockout/town-c2-r30-palace-shell.js';
import {r30NavigationCoreSocket,r30VaultEnvelope} from '../../voxel-tavern/town-blockout/town-c-r30-vault-interior.js';
import {defaultPresenceWorldDomains} from '../../../src/presence/world-domain-registry.js';
type P=[number,number,number];
type Box={min:P,max:P};
type Triangle={source:string,p:[P,P,P]};
function bounds(p:readonly P[]):Box{return {min:[0,1,2].map(i=>Math.min(...p.map(q=>q[i]!))) as P,max:[0,1,2].map(i=>Math.max(...p.map(q=>q[i]!))) as P}}
function overlap(a:Box,b:Box){return a.min.every((v,i)=>v<=b.max[i]!+1e-6&&a.max[i]!>=b.min[i]!-1e-6)}
function box(e:number,n:number,h:number,w:number,d:number,t:number):Box{return {min:[e-w/2,n-d/2,h-t/2],max:[e+w/2,n+d/2,h+t/2]}}
function sampleBox(p:P,axis:0|1,half=5):Box{const q:[P,P]=[[p[0]-half,p[1]-half,p[2]-1.5],[p[0]+half,p[1]+half,p[2]+6]];return {min:q[0],max:q[1]}}
function boxTri(b:Box,source:string):Triangle[]{const [x,y,z]=b.min,[X,Y,Z]=b.max;const v:P[]=[[x,y,z],[X,y,z],[X,Y,z],[x,Y,z],[x,y,Z],[X,y,Z],[X,Y,Z],[x,Y,Z]];const faces=[[0,3,2,1],[4,5,6,7],[0,1,5,4],[1,2,6,5],[2,3,7,6],[3,0,4,7]];return faces.flatMap(([a,b,c,d])=>[{source,p:[v[a]!,v[b]!,v[c]!]},{source,p:[v[a]!,v[c]!,v[d]!]}] as Triangle[])}
function renderTriangles(g:Group,region:Box):Triangle[]{
 const out:Triangle[]=[];g.updateMatrixWorld(true);const inst=new Matrix4(),m=new Matrix4(),v=new Vector3();let meshIndex=0;
 g.traverse(node=>{const o=node as Mesh&Partial<InstancedMesh>;if(!o.isMesh)return;const identity=(o.name||'mesh')+'/'+meshIndex++;const pos=o.geometry.getAttribute('position'),index=o.geometry.index;if(!pos)return;
   const count=o.isInstancedMesh?o.count!:1;
   for(let j=0;j<count;j++){
     if(o.isInstancedMesh){o.getMatrixAt!(j,inst);m.multiplyMatrices(o.matrixWorld,inst)}else m.copy(o.matrixWorld);
     const points:P[]=[];for(let k=0;k<pos.count;k++){v.fromBufferAttribute(pos,k).applyMatrix4(m);points.push([v.x,-v.z,v.y])}
     if(!overlap(bounds(points),region))continue;
     for(let k=0;k<(index?.count??pos.count);k+=3){
       const p=[0,1,2].map(t=>points[index?index.getX(k+t):k+t]!) as [P,P,P];
       if(overlap(bounds(p),region))out.push({source:identity+'/'+j,p});
     }
   }
 });return out;
}
const mine=createUndergroundMineLayout(undergroundMineSpec),pick=resolveUndergroundCampPickaxeSite(mine,undergroundMineSpec.camp)!;
const minePoint:P=[-100,-72.5,-91];const mineRegion=sampleBox(minePoint,0);
const mineNear:Triangle[]=[];const mineOccupancy=new Map<string,Box>();
for(const [kind,coords] of Object.entries(mine.mesh)){
 if(kind==='water')continue;
 for(let i=0;i<coords.length;i+=9){
  const p=[0,3,6].map(k=>[coords[i+k]!, -coords[i+k+2]!,coords[i+k+1]!]) as [P,P,P];const b=bounds(p);
  if(overlap(b,mineRegion))mineNear.push({source:'original-mine.mesh.'+kind,p});
  // Broad-phase occupancy is exact projected source triangle bounds, not
  // whole first-layer rectangle and not a newly guessed playable surface.
  if(b.max[0]-b.min[0]>.001&&b.max[1]-b.min[1]>.001)mineOccupancy.set(JSON.stringify(b),b);
 }
}
const river=buildTownC2R30Enclosure(),city=createWarriorCityShell(),palace=createTownC2R30PalaceShell(()=>false);
const riverPoint:P=[55,140,0],cityPoint:P=[160,30,0],palacePoint:P=[15,87,-2.4];
const riverRegion=sampleBox(riverPoint,0),cityRegion=sampleBox(cityPoint,1),palaceRegion=sampleBox(palacePoint,0);
const riverBoxes=river.boxes.map(p=>({id:p.id,b:box(p.x,p.n,p.y,p.w,p.d,p.h)}));
const cityBoxes=warriorCityShellPieces.map(p=>({id:p.id,b:box(p.e,p.n,p.y,p.w,p.d,p.h)}));
const nearRiver=riverBoxes.filter(x=>overlap(x.b,riverRegion)).flatMap(x=>boxTri(x.b,x.id));
const nearCity=cityBoxes.filter(x=>overlap(x.b,cityRegion)).flatMap(x=>boxTri(x.b,x.id));
// Confirm the actual old support at inner approach, both shoulders.
const tests:{group:string,point:P,normal:P,near:Triangle[],samples:{point:P,accepted:boolean}[]}[]=[
 {group:'mine',point:minePoint,normal:[-1,0,0],near:mineNear,samples:[]},
 {group:'river',point:riverPoint,normal:[1,0,0],near:nearRiver,samples:[]},
 {group:'city',point:cityPoint,normal:[0,1,0],near:nearCity,samples:[]},
 {group:'palace',point:palacePoint,normal:[1,0,0],near:renderTriangles(palace.group,palaceRegion),samples:[]}
];
for(const t of tests){
 const [e,n,h]=t.point,[dx,dy]=t.normal;
 for(const d of [.65,1.,1.5,2.])for(const s of [-1.0,0,1.0]){
  const p:P=[e-dx*d-dy*s,n-dy*d+dx*s,h];
  let accepted=false;
  if(t.group==='mine'){const q=mine.queryPassage(p[0],-p[1],.27,1.8,'closed');accepted=!!q&&Math.abs(q.floor-h)<1e-5}
  else if(t.group==='river'){
   accepted=canStandSecondMine(p[0],p[1],'high',.27)&&!river.colliders.some(b=>b.y+b.h/2>.025&&b.y-b.h/2<1.8&&Math.hypot(Math.max(0,Math.abs(p[0]-b.x)-b.w/2),Math.max(0,Math.abs(p[1]-b.n)-b.d/2))<.27)
  }else if(t.group==='city'){const q=city.passageLocal(p[0],p[1],.27,1.8);accepted=!!q&&q.clearance>=1.8}
  else {const q=palace.passageLocal(p[0],p[1],.27,1.8);accepted=!!q&&Math.abs(q.floor-h)<1e-5}
  t.samples.push({point:p,accepted})
 }
 console.log('OLD_SIDE',t.group,t.samples.filter(p=>p.accepted).length+'/'+t.samples.length,'triangles',t.near.length)
}
const palaceOccupancy:Box[]=[];
for(let n=0;n<167;n++)for(let e=-22;e<22;e++){
 const h=palace.floorAt(e+.5,n+.5);if(h===undefined)continue;
 palaceOccupancy.push({min:[e,n,h-.3],max:[e+1,n+1,h+17]});
}
palaceOccupancy.push({min:[r30VaultEnvelope.minEast,r30VaultEnvelope.minNorth,-2.7],max:[r30VaultEnvelope.maxEast,r30VaultEnvelope.maxNorth,10]});
const output={candidateOnly:true,authority:'unbound',sourceGeometry:'actual original mesh/solids and source support query',sides:tests,oldOccupancy:{mine:[...mineOccupancy.values()],river:secondMineRooms.map(r=>({min:[r.x0,r.n0,-.8],max:[r.x1,r.n1,r.ceiling+.5]})),city:[{min:[-1.2,-34,-1],max:[181.2,34,22]}],palace:palaceOccupancy},oldAnchors:{mine:mine.anchors,mineGate:mine.expansion!.gate!.position,minePickaxe:pick,workfaces:mine.workfaces,secondMine:secondMineAnchors,forge:warriorForgeHallSite,palace:c2R30PalacePlan,vault:r30NavigationCoreSocket},registeredDomains:defaultPresenceWorldDomains.filter(d=>d.id.startsWith('underground/'))};
writeFileSync('assets-source/world-v4/underground/r4/legacy-side-survey.json',JSON.stringify(output)+'\n');
river.dispose();city.dispose();palace.dispose();
