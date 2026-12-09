import assert from 'node:assert/strict';
import test from 'node:test';
import {createTerrainGrid,worldBounds} from '../../tools/voxel-tavern/town-blockout/terrain';
import {ar30SurfacePort} from '../../tools/voxel-tavern/town-blockout/town-a-r30-surface-port';
import {mountWestCraterRoad} from '../../tools/voxel-tavern/town-blockout/town-za22-crater-road';
import {createTownRailway} from '../../tools/voxel-tavern/town-blockout/town-railway';
import {buildCraterRailExtension} from '../../tools/voxel-tavern/town-blockout/town-crater-rail-extension';
import {createMountedPresenceWestWalk} from '../../tools/voxel-tavern/town-blockout/mounted-presence-west-walk';
test('original west gate physical source and actual mounted walk predicates',()=>{
 const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
 const townRail=createTownRailway(grid,()=>0),rail=buildCraterRailExtension(grid,road,townRail.route.points),assembly=port.attach(road,rail);
 try{
 const west=createMountedPresenceWestWalk({road,groups:[road.group,rail.group],assembly,groundAt:road.heightAt,readyAt:road.terrainReadyAt});
 const x=road.lip.east+1,n=road.lip.north;
 const p=(east:number,north:number)=>{const h=road.heightAt(east,north);if(h===undefined)return;const height=west.floorAt({east,north,height:h});return height===undefined?undefined:{east,north,height};};
 const rows=[];
 for(let i=0;i<=18;i++){const north=n-4.5+i*.5;const left=p(x-1,north),right=p(x+1,north);rows.push({north,at:!!p(x,north),fence:road.fenceBlocks(x,north,road.lip.height,.27),left:!!left,right:!!right,forward:!!left&&!!right&&west.supportsStep(left,right),back:!!left&&!!right&&west.supportsStep(right,left)});}
 console.log('C_WEST_FENCE '+JSON.stringify({lip:road.lip,rows}));
 const route=[];
 for(let east=-2;east>=-76;east-=.5){const foot=p(east,n);if(!foot)route.push(east)}
 console.log('C_WEST_CENTRE_MISSING '+JSON.stringify(route));
 assert.equal(road.fenceBlocks(x,n,road.lip.height,.27),false);
 assert.equal(rows.filter(r=>r.forward&&r.back).length,7);
 for(const r of rows)if(r.fence){assert.equal(r.forward,false);assert.equal(r.back,false);}
 // Search only on the real mounted terrain and validate each edge in both
 // directions with the original swept foot predicate. No synthetic support.
 const start=[-4,159] as const,goal=[-74,159] as const,key=(e:number,n:number)=>e+','+n;
 const queue=[{east:start[0] as number,north:start[1] as number}],prev=new Map<string,string>(),feet=new Map<string,NonNullable<ReturnType<typeof p>>>();
 const startFoot=p(...start);assert.ok(startFoot);feet.set(key(...start),startFoot);prev.set(key(...start),'');
 let found=false;
 for(let i=0;i<queue.length;i++){
  const u=queue[i],k=key(u.east,u.north),from=feet.get(k)!;
  if(k===key(...goal)){found=true;break;}
  for(const [dx,dn] of [[.5,0],[-.5,0],[0,.5],[0,-.5]]){
   const e=u.east+dx,nn=u.north+dn,nk=key(e,nn);
   if(e< -76||e> -2||nn<150||nn>168||prev.has(nk))continue;
   const to=p(e,nn);
   if(!to||!west.supportsStep(from,to)||!west.supportsStep(to,from))continue;
   feet.set(nk,to);prev.set(nk,k);queue.push({east:e,north:nn});
  }
 }
 const path:NonNullable<ReturnType<typeof p>>[]=[];if(found)for(let k=key(...goal);k;k=prev.get(k)!)path.push(feet.get(k)!);
 console.log('C_WEST_SOURCE_ROUTE '+JSON.stringify({found,visited:queue.length,points:path.length,metres:(path.length-1)*.5,turns:path.filter((u,i)=>i===0||i===path.length-1||(path[i-1].east-u.east)!==(u.east-path[i+1].east)||(path[i-1].north-u.north)!==(u.north-path[i+1].north))}));
 assert.ok(found,'no bidirectional route on actual mounted west carrier');
 for(const side of [-1,1])assert.equal(road.fenceBlocks(x,n+side*3.25,road.lip.height,.27),true);
 }finally{assembly.dispose()}
});
