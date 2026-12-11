/** Read-only original geometry clearance survey for already-certified gallery cells. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createSecondMineScene} from '../voxel-tavern/town-blockout/underground-second-mine';
import {r30InterlayerLiftSite as site,splitR30LiftAperture} from '../voxel-tavern/town-blockout/town-c-r30-interlayer-lift';
import {originalGalleryPins} from '../../src/client/engine/world/original-second-mine-gallery';
const sha=(s:Buffer|string)=>createHash('sha256').update(s).digest('hex');
const raw=readFileSync('public'+originalGalleryPins.support.uri);
assert.equal(sha(raw),originalGalleryPins.support.sha256);
const {grid:g}=JSON.parse(raw.toString());
const room=createSecondMineScene({liftAperture:{site:{lower:site.aperture.lower,height:0,ceiling:5},readOpen:()=>false,split:(rect,hole)=>splitR30LiftAperture({minX:rect.minE,maxX:rect.maxE,minZ:rect.minN,maxZ:rect.maxN},{minX:hole.minE,maxX:hole.maxE,minZ:hole.minN,maxZ:hole.maxN}).map(v=>({minE:v.minX,maxE:v.maxX,minN:v.minZ,maxN:v.maxZ}))}});
try{
 const probes=[[-.05,-.05],[.05,-.05],[-.05,.05],[.05,.05],[0,0]];
 const rows:number[][]=[],counts:Record<number,number>={};
 for(let j=0;j<g.nz;j++){
  const row:number[]=[],n=g.n0+(j+.5)*g.step;
  for(let k=0;k<g.rows[j].length;k+=2)for(let i=g.rows[j][k];i<=g.rows[j][k+1];i++){
   const e=g.x0+(i+.5)*g.step;
   // Certify the entire floor-to-head swept volume, not just an elevated head.
   // Restrict to original iron-gallery ceiling, never extrapolate infinity.
   let cm=180;
   for(const h of [450,400,350,320,300,270,240,210]){
    if(probes.every(([dx,dn])=>room.canStand(e+dx,n+dn,.4,h/100))){cm=h;break;}
   }
   assert(probes.every(([dx,dn])=>room.canStand(e+dx,n+dn,.4,cm/100)));
   counts[cm]=(counts[cm]??0)+1;
   if(row.length&&row[row.length-1]===cm&&row[row.length-2]===i-1)row[row.length-2]=i;else row.push(i,i,cm);
  }rows.push(row);
 }
 const data=JSON.stringify({schema:1,authority:'none',supportSha256:originalGalleryPins.support.sha256,encoding:'inclusive-ranges-centimetres',rows});
 console.log('U_HEADROOM '+JSON.stringify({bytes:Buffer.byteLength(data),sha256:sha(data),counts}));
 console.log('U_HEADROOM_JSON '+data);
}finally{room.dispose()}
