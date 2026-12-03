import {Group} from 'three';
import {layout} from './terrain';
import {readWalkGeometry,type TownPlot,type Box,type Ramp} from './landmark-kit';
import {buildTavernLandmark} from './landmark-tavern';
import {buildTavernWarmShed} from './tavern-warm-shed';
import {buildTowerLandmark} from './landmark-tower';
import {buildPostLandmark} from './landmark-post';
import {buildMuseumLandmark} from './landmark-museum';
import {buildCultureLandmark} from './landmark-culture';
import {buildVillageLandmark} from './landmark-village';
import {buildMarketLandmark} from './landmark-market';
import {buildLakesideLandmark,buildIcePlayProps} from './landmark-lakeside';
import {buildMascotPen} from './landmark-mascot-pen';
type Ground=(e:number,n:number)=>number;
const radius=.27,body=1.8,epsilon=.025,cellSize=8;
const overlap=(e:number,n:number,b:Box)=>Math.hypot(Math.max(0,b.min[0]!-e,e-b.max[0]!),Math.max(0,b.min[2]!+n,-n-b.max[2]!))<radius;
/** Same original authored collision groups used by viewer. No synthetic
 * plot-wide collider: real doors, ramps, stairs and furniture are retained. */
export function mountOriginalTownWalk(root:Group,ground:Ground){
 const builders:Record<string,(p:TownPlot)=>Group>={
  tavern(p){const g=buildTavernLandmark(p),shed=buildTavernWarmShed(p,ground);g.add(shed.group);g.userData.colliders.push(...shed.colliders);return g;},
  clocktower:buildTowerLandmark,'post-office':buildPostLandmark,memorial:buildMuseumLandmark,
  'long-hall':buildCultureLandmark,cabins:buildVillageLandmark,
  'lantern-workshop':buildMarketLandmark,'market-stalls':buildMarketLandmark,
  glasshouse:buildLakesideLandmark,lighthouse:buildLakesideLandmark,stage:buildVillageLandmark
 };
 const cells=new Map<string,{floors:Box[];colliders:Box[];ramps:Ramp[]}>();
 const groups:Group[]=[];
 for(const p of layout.plots){
  if(p.id==='town-office')continue; // existing independently certified multi-level geometry
  const build=builders[p.id];if(!build)throw Error('No mounted original plot builder: '+p.id);
  const g=build(p);g.position.set(p.origin[0],p.origin[2],-p.origin[1]);g.name=p.id;root.add(g);groups.push(g);
 }
 for(const g of [buildIcePlayProps(),buildMascotPen(ground)]){root.add(g);groups.push(g);}
 for(const g of groups){const geometry=readWalkGeometry(g);
  for(const kind of ['floors','colliders','ramps'] as const)for(const b of geometry[kind]){
   for(let e=Math.floor((b.min[0]!-radius)/cellSize);e<=Math.floor((b.max[0]!+radius)/cellSize);e++)
    for(let n=Math.floor((-b.max[2]!-radius)/cellSize);n<=Math.floor((-b.min[2]!+radius)/cellSize);n++){
     const key=e+','+n,c=cells.get(key)??{floors:[],colliders:[],ramps:[]};if(!cells.has(key))cells.set(key,c);
     if(kind==='ramps')c.ramps.push(b as Ramp);else c[kind].push(b);
    }
  }
 }
 const cell=(e:number,n:number)=>cells.get(Math.floor(e/cellSize)+','+Math.floor(n/cellSize));
 function supportAt(e:number,n:number,hint:number,tolerance:number,base:number){
  const c=cell(e,n);if(!c)return base;
  const limit=hint+tolerance;let h=base;
  for(const b of [...c.floors,...c.colliders])if(b.max[1]!<=limit&&overlap(e,n,b))h=Math.max(h,b.max[1]!);
  for(const b of c.ramps){const z=-n;if(e<b.min[0]!||e>b.max[0]!||z<b.min[2]!||z>b.max[2]!)continue;
   const axis=b.axis==='x'?0:2,span=b.max[axis]!-b.min[axis]!;if(span<=0)continue;
   const f=((axis===0?e:z)-b.min[axis]!)/span,top=b.min[1]!+(b.max[1]!-b.min[1]!)*(b.ascending>0?f:1-f);
   if(top<=limit)h=Math.max(h,top);
  }
  return h;
 }
 function blocked(e:number,n:number,h:number){
  const c=cell(e,n);return !!c&&[...c.colliders,...c.floors].some(b=>h+epsilon<b.max[1]!&&h+body-epsilon>b.min[1]!&&overlap(e,n,b));
 }
 return {supportAt,blocked,groups:groups.map(g=>g.name)};
}
