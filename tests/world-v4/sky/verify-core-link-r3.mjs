import assert from 'node:assert/strict';
import fs from 'node:fs';
import {Group} from 'three';
import {mountSkyCity} from '../../../tools/voxel-tavern/town-blockout/sky-city.ts';
const p='assets-source/world-v4/sky/core-link-r3/';
const data=JSON.parse(fs.readFileSync(p+'index.json','utf8'));
const s=JSON.parse(fs.readFileSync(p+'east-overpass.support.json','utf8'));
const c=mountSkyCity(new Group());c.show('full');
try {
 const m=c.footModel();
 let foot={x:data.legacyRouteENH[0][0],z:-data.legacyRouteENH[0][1],y:0};
 for(const [x,n] of data.legacyRouteENH.slice(1)){foot=m.step(foot,x,-n);assert.ok(foot);}
 assert.ok(m.step(foot,43,5));
 let probes=0;
 for(const r of s.surfaces){
   for(let x=r.e[0]+.001;x<r.e[1];x+=.12){
     if(x>18)break;
     for(const z of [5-.28,5,5+.28]){
       assert.ok(!m.obstructs(43+x,z,r.h,.28),JSON.stringify({x:43+x,z,h:r.h}));probes++;
     }
   }
 }
 // Old rail is still an actual blocker at foot level and remains unchanged.
 let blocked=false;
 for(let x=54;x<60;x+=.05)blocked ||= m.obstructs(x,5,0,.28);
 assert.ok(blocked);
 console.log('PASS old paved ring→east staircase,',probes,'raised bridge source-clearance probes; original old railing still present.');
} finally {c.dispose();}
