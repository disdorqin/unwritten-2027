/** Original window geometry metadata + actual old collision-certified stands.
 * No browser/Three source scene is constructed at runtime in the new engine. */
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {Group,Vector3} from 'three';
import {createTerrainGrid} from '../voxel-tavern/town-blockout/terrain';
import {mountOriginalTownWalk} from '../voxel-tavern/town-blockout/mounted-original-town-walk';
import {createWindowActivity,type TownWindow} from '../voxel-tavern/town-blockout/town-window';
const baseline='dbd2c6e01';
for(const name of ['town-window.ts','clocktower-wings.ts','landmark-culture.ts','landmark-market.ts','landmark-post.ts','landmark-tavern.ts','landmark-village.ts','museum-shell.ts','landmark-museum.ts','landmark-tower.ts','terrain.ts','layout.json']){
 const p='tools/voxel-tavern/town-blockout/'+name;const git=(r:string)=>execFileSync('git',['rev-parse',r+':'+p],{encoding:'utf8'}).trim();assert.equal(git(baseline),git('HEAD'),name);
}
const grid=createTerrainGrid(),root=new Group(),source=mountOriginalTownWalk(root,grid.heightAt);
root.updateMatrixWorld(true);
const rows=[];
for(const g of root.children){
 const definitions=g.userData.townWindows as TownWindow[]|undefined;if(!definitions?.length)continue;
 const byFace=new Map<string,number>();
 for(const [i,d] of definitions.entries()){
  const p=g.localToWorld(new Vector3(d.x,d.y,d.z));byFace.set([p.x,-p.z,p.y].map(x=>x.toFixed(6)).join(':'),i);
 }
 let face:number|undefined;const stands=new Map<number,number[]>();
 const activity=createWindowActivity({scene:root,announce(){},face(e,n,h){face=byFace.get([e,n,h].map(x=>x.toFixed(6)).join(':'))}} as never,new Map([[g.name,g]]) as never,(e,n,h)=>source.blocked(e,n,h));
 for(const spot of activity.spots){face=undefined;spot.run();assert(face!==undefined,'unmapped window '+g.name);stands.set(face,[spot.x,spot.n,spot.ground,spot.range]);}
 rows.push({id:g.name,matrix:g.matrixWorld.toArray(),definitions:definitions.map((d,i)=>({...d,stand:stands.get(i)??null}))});
}
console.log(JSON.stringify({baseline,rows,windows:rows.reduce((n,r)=>n+r.definitions.length,0),stands:rows.reduce((n,r)=>n+r.definitions.filter(d=>d.stand).length,0)}));
