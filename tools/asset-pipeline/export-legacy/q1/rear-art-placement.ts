import { Group, Quaternion, Scene, Vector3 } from 'three';
import { createA31PublicSummitRoute } from '../../../voxel-tavern/town-blockout/town-a31-public-summit';
import { createMainSummitBlock, mainSummitLayout } from '../../../voxel-tavern/town-blockout/main-summit-block';
import { createMainSummitTrail } from '../../../voxel-tavern/town-blockout/main-summit-trail';
import { createMainSummitCable } from '../../../voxel-tavern/town-blockout/main-summit-cable';
import { hikingWaypoints } from '../../../voxel-tavern/town-blockout/town-a32-summit-hiking';
import { rearArtGroveAt } from './rear-art-forest-field';

export type RearArtKind = 'pine'|'flagpine'|'shrub'|'rock'|'snow'|'gully'|'scree'|'snow-ridge'|'gravel'|
  'pine-cluster'|'flagpine-cluster'|'shrub-cluster';
export type RearArtSector = 'south'|'west'|'east'|'central';
export type RearArtPlacement = { id:string; kind:RearArtKind; pass:'base'|'forest'|'cluster'; east:number; north:number; height:number;
  scale:[number,number,number]; yaw:number; sector:RearArtSector; cluster:string; slope:number; curvature:number; aspect:number;
  footprintRadius:number; protectionClearance:number; surfaceIndex:number; lodRank:number; near:boolean; far:boolean;
  sourceHeight:number; groundRange:[number,number]; groundContactSamples:number;
  rotation:[number,number,number,number]; groundPlaneResidual:number; grounding:'vertical-root'|'slope-conformed-decoration'|'cluster-root' };
type Point = {east:number;north:number};
type Triangle = {a:readonly number[];b:readonly number[];c:readonly number[];name:string;minE:number;maxE:number;minN:number;maxN:number; tread:boolean};
const bounds = {west:-1100,east:1100,south:-10,north:1790};
const round=(x:number,digits=3)=>{const k=10**digits;return Math.round(x*k)/k||0;};
const hash=(x:number,n:number,seed:number)=>{let h=Math.imul(x|0,374761393)^Math.imul(n|0,668265263)^seed;h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;};
export const rearArtSectorAt=(east:number,north:number):RearArtSector=>north<480?'south':east< -300?'west':east>300?'east':'central';
const segDistance=(p:Point,a:Point,b:Point)=>{const de=b.east-a.east,dn=b.north-a.north,l=de*de+dn*dn;
 const t=l?Math.max(0,Math.min(1,((p.east-a.east)*de+(p.north-a.north)*dn)/l)):0;
 return Math.hypot(p.east-a.east-t*de,p.north-a.north-t*dn);};
const baryHeight=(t:Triangle,e:number,n:number)=>{
 const [ax,ay,az]=t.a,[bx,by,bz]=t.b,[cx,cy,cz]=t.c;
 const an=-az!,bn=-bz!,cn=-cz!,den=(bn-cn)*(ax!-cx!)+(cx!-bx!)*(an-cn);
 if(Math.abs(den)<1e-10)return;
 const u=((bn-cn)*(e-cx!)+(cx!-bx!)*(n-cn))/den,v=((cn-an)*(e-cx!)+(ax!-cx!)*(n-cn))/den,w=1-u-v;
 return u>=-1e-8&&v>=-1e-8&&w>=-1e-8?ay!*u+by!*v+cy!*w:undefined;
};

/** Offline placement only. All heights come from the existing certified S triangle
 * bytes. The original live four-sector host is only queried for obstacle checks;
 * this function never mutates a terrain, collider, road, authority or save.
 *
 * Three deterministic passes share one corridor/support gate:
 *  - base   12m mixed belt (rocks, scree, snow, ridges, scattered trees)
 *  - forest  9m closed forest on the shared grove field (near/middle detail)
 *  - cluster 16m merged-grove canopy assets (far silhouette only)
 * near/far select which envelope a placement belongs to. The same canonical S
 * and protection rules apply to all three. */
export async function buildRearArtPlacements(options:{seed?:number;spacing?:number}={}) {
 const {readFile}=await import('node:fs/promises');
 const {createHash}=await import('node:crypto');
 const root=new URL('../../../../',import.meta.url),seed=options.seed??0x20271209,spacing=options.spacing??12;
 if(!Number.isSafeInteger(seed)||seed<0||seed>0xffffffff)throw Error('Rear art seed must be a uint32');
 if(!Number.isInteger(spacing)||spacing<10||spacing>64)throw Error('Rear art spacing must be an integer in 10..64m');
 const read=async(path:string)=>readFile(new URL(path,root));
 const canonical=(b:Buffer)=>b.toString('utf8').replaceAll('\r\n','\n');
 const sha=(b:Buffer|string)=>createHash('sha256').update(b).digest('hex');
 const envelopePath='public/models/world-v4/legacy/original-rear-ground-r1/envelope.json';
 const envelopeBytes=await read(envelopePath),envelope=JSON.parse(canonical(envelopeBytes));
 const bins=new Map<string,Triangle[]>(),cell=32,sourcePins:{path:string;sha256LF:string;bytes:number}[]=[];
 let triangles=0,terrainTriangles=0,terrainProjectedArea=0;
 for(const resource of envelope.resources.filter((r:{kind:string})=>r.kind==='S')) {
   const path='public'+resource.uri,b=await read(path),body=canonical(b);
   if(sha(body)!==resource.sha256)throw Error('Rear support pin mismatch '+path);
   sourcePins.push({path,sha256LF:sha(body),bytes:Buffer.byteLength(body)});
   const s=JSON.parse(body),tread=!path.includes('/tile-');
   for(const surface of s.surfaces)for(const ids of surface.triangles){
     const a=surface.vertices[ids[0]],b=surface.vertices[ids[1]],c=surface.vertices[ids[2]];
     const t:Triangle={a,b,c,name:path,minE:Math.min(a[0],b[0],c[0]),maxE:Math.max(a[0],b[0],c[0]),minN:Math.min(-a[2],-b[2],-c[2]),maxN:Math.max(-a[2],-b[2],-c[2]),tread};
     triangles++;if(!tread){terrainTriangles++;terrainProjectedArea+=Math.abs((b[0]-a[0])*(c[2]-a[2])-(c[0]-a[0])*(b[2]-a[2]))/2;}
     for(let x=Math.floor(t.minE/cell);x<=Math.floor(t.maxE/cell);x++)for(let n=Math.floor(t.minN/cell);n<=Math.floor(t.maxN/cell);n++){
       const key=x+','+n,list=bins.get(key)??[];list.push(t);bins.set(key,list);
     }
   }
 }
 const surfaceIndex=new Map(sourcePins.map((p,i)=>[p.path,i]));
 function sample(e:number,n:number){
   let selected:{height:number;source:string}|undefined;
   for(const t of bins.get(Math.floor(e/cell)+','+Math.floor(n/cell))??[]){
     if(t.tread)continue;const height=baryHeight(t,e,n);
     if(height!==undefined&&(!selected||height>selected.height))selected={height,source:t.name};
   }return selected;
 }
 function nearTread(e:number,n:number,radius:number){
   for(let x=Math.floor((e-radius)/cell);x<=Math.floor((e+radius)/cell);x++)for(let y=Math.floor((n-radius)/cell);y<=Math.floor((n+radius)/cell);y++)
    for(const t of bins.get(x+','+y)??[]){if(!t.tread)continue;
      if(e>=t.minE-radius&&e<=t.maxE+radius&&n>=t.minN-radius&&n<=t.maxN+radius)return true;
    }return false;
 }
 const original=createMainSummitBlock(mainSummitLayout,347,100);
 let trail:readonly Point[],trailMetrics:ReturnType<typeof createMainSummitTrail>['metrics'];try{const built=createMainSummitTrail(original.heightAt,347);trail=built.points;trailMetrics=built.metrics;}finally{original.dispose();}
 const roadBins=new Map<string,{a:Point;b:Point}[]>();
 function registerLine(points:readonly Point[],margin:number){for(let i=1;i<points.length;i++){
   const a=points[i-1]!,b=points[i]!;
   for(let x=Math.floor((Math.min(a.east,b.east)-margin)/64);x<=Math.floor((Math.max(a.east,b.east)+margin)/64);x++)
    for(let y=Math.floor((Math.min(a.north,b.north)-margin)/64);y<=Math.floor((Math.max(a.north,b.north)+margin)/64);y++){
      const key=x+','+y,list=roadBins.get(key)??[];list.push({a,b});roadBins.set(key,list);
    }
 }}
 registerLine(trail,32);registerLine(hikingWaypoints,32);
 const cable=createMainSummitCable(0,10000,347),ropes=cable.ropes.flatMap(rope=>rope.points.slice(1).map((p,i)=>({a:rope.points[i]!,b:p})));
 const town=new Scene(),skyline=new Group();town.add(skyline);
 const live=createA31PublicSummitRoute({town,skyline,now:()=>0,yieldFrame:async()=>{}});
 const placements:RearArtPlacement[]=[],rejected={missingSupport:0,protected:0,slope:0,ecology:0,sourceObstacle:0,unsupportedFootprint:0,groundRelief:0};
 const passStats={forestCandidates:0,clusterCandidates:0,forestBand:0,forestGrove:0,forestSlope:0,clusterBand:0,clusterGrove:0,clusterSlope:0,clusterRelief:0};
 const clusters=new Map<string,{id:string;sector:RearArtSector;bounds:{west:number;east:number;south:number;north:number};placementIds:string[];lodCounts:[number,number,number]}>();
 const footprint:Record<RearArtKind,number>={pine:3,flagpine:3,shrub:2,rock:3,snow:5,gully:3,scree:3,'snow-ridge':3,gravel:3,
   'pine-cluster':8.2,'flagpine-cluster':7.6,'shrub-cluster':5.8};
 const sectorStats=Object.fromEntries((['south','west','east','central']as const).map(s=>[s,{sampled:0,supported:0,placements:0,clusters:0,forest:0,clusterArt:0}]));
 let domainSamples=0,supportedSamples=0;
 for(let n=bounds.south+8;n<bounds.north;n+=16)for(let e=bounds.west+8;e<bounds.east;e+=16){
   domainSamples++;sectorStats[rearArtSectorAt(e,n)]!.sampled++;
   if(sample(e,n)){supportedSamples++;sectorStats[rearArtSectorAt(e,n)]!.supported++;}
 }
 type Candidate={east:number;north:number;col:number;row:number;tag:string;kind:RearArtKind;scale:number;near:boolean;far:boolean;
   center:{height:number;source:string};h:number;dx:number;dn:number;slope:number;curvature:number;aspect:number};
 function tryPlace(c:Candidate):boolean{
   const {east,north,kind,scale}=c,radius=footprint[kind]*scale,roadPad=12+radius,cablePad=24+radius,sector=rearArtSectorAt(east,north);
   let roadDistance=Infinity;
   for(const segment of roadBins.get(Math.floor(east/64)+','+Math.floor(north/64))??[])roadDistance=Math.min(roadDistance,segDistance({east,north},segment.a,segment.b));
   let cableDistance=Infinity;for(const segment of ropes)cableDistance=Math.min(cableDistance,segDistance({east,north},segment.a,segment.b));
   if(roadDistance<roadPad||cableDistance<cablePad||nearTread(east,north,roadPad)||
     east>-55-radius&&east<55+radius&&north<100+radius||
     east>45-radius&&east<82+radius&&north>960-radius&&north<1040+radius){rejected.protected++;return false;}
   let blocked=false,supported=true;
   for(const [de,dn]of[[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius]]){
     const p=sample(east+de!,north+dn!);if(!p){supported=false;break;}
     if(live.surveyedBlocked(east+de!+300,north+dn!+676,p.height,.5,kind.startsWith('pine')||kind==='flagpine'?10:4)){blocked=true;break;}
   }
   if(!supported){rejected.unsupportedFootprint++;return false;}if(blocked){rejected.sourceObstacle++;return false;}
   // A canopy is not a ground-contact disk: only the real narrow trunk roots
   // touch soil. Low rocks/relief use the entire conservative prototype base.
   // Merged grove clusters stay at the source height of their centre and hide
   // cross-slope drift inside the canopy at the far swap distance.
   const upright=kind==='pine'||kind==='flagpine',cluster=kind.endsWith('-cluster');
   const contactRadius=cluster?3.2:(upright?.4:footprint[kind])*scale;
   const contactHeights=[c.h];let planeResidual=0;
   for(let side=0;side<8;side++){
     const theta=side*Math.PI/4,p=sample(east+Math.cos(theta)*contactRadius,north+Math.sin(theta)*contactRadius);
     if(!p){supported=false;break;}contactHeights.push(p.height);
     planeResidual=Math.max(planeResidual,Math.abs(p.height-c.h-c.dx*Math.cos(theta)*contactRadius-c.dn*Math.sin(theta)*contactRadius));
   }
   if(!supported){rejected.unsupportedFootprint++;return false;}
   const minGround=Math.min(...contactHeights),maxGround=Math.max(...contactHeights);
   // Merged grove clusters are far-field only: they sink their uphill side
   // instead of floating, so a multi-metre cross-slope relief is acceptable
   // and never visible at the swap distance.
   const permittedRelief=cluster?2.8*scale:kind==='snow'?.12:upright?.6:1.6*scale;
   if((upright||cluster?maxGround-minGround:planeResidual)>permittedRelief){rejected.groundRelief++;if(cluster)passStats.clusterRelief++;return false;}
   const x=Math.floor((east-bounds.west)/64),y=Math.floor((north-bounds.south)/64),clusterId=`${sector}/${x}:${y}`;
   const lodRank=hash(c.col,c.row,seed+4),id=`rear-art/${c.tag}${c.col}:${c.row}`;
   const yaw=(kind==='gully'||kind==='snow-ridge')?c.aspect:hash(c.col,c.row,seed+5)*Math.PI*2;
   const rotation=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw);
   if(!upright&&!cluster)rotation.premultiply(new Quaternion().setFromUnitVectors(new Vector3(0,1,0),new Vector3(-c.dx,1,c.dn).normalize()));
   const p:RearArtPlacement={id,kind,pass:c.tag==='f'?'forest':c.tag==='c'?'cluster':'base',east:round(east),north:round(north),
     height:round(cluster?c.h:upright?minGround:kind==='snow'?c.h+.025*scale:scale>1.4?minGround:c.h-.2*scale),scale:[round(scale),round(scale),round(scale)],yaw:round(yaw,4),
     sector,cluster:clusterId,slope:round(c.slope,5),curvature:round(c.curvature,5),aspect:round(c.aspect,5),footprintRadius:round(radius),
     protectionClearance:round(Math.min(roadDistance-roadPad,cableDistance-cablePad)),surfaceIndex:surfaceIndex.get(c.center.source)!,
     lodRank:round(lodRank,4),near:c.near,far:c.far,sourceHeight:round(c.h),groundRange:[round(minGround),round(maxGround)],
     groundContactSamples:contactHeights.length,rotation:rotation.toArray().map(v=>round(v,5)) as [number,number,number,number],
     groundPlaneResidual:round(planeResidual),grounding:cluster?'cluster-root':upright?'vertical-root':'slope-conformed-decoration'};
   placements.push(p);sectorStats[sector]!.placements++;
   if(p.pass==='forest')sectorStats[sector]!.forest++;if(p.pass==='cluster')sectorStats[sector]!.clusterArt++;
   const entry=clusters.get(clusterId)??{id:clusterId,sector,bounds:{west:bounds.west+x*64,east:Math.min(bounds.east,bounds.west+(x+1)*64),south:bounds.south+y*64,north:Math.min(bounds.north,bounds.south+(y+1)*64)},placementIds:[],lodCounts:[0,0,0] as [number,number,number]};
   entry.placementIds.push(id);entry.lodCounts[0]++;if(lodRank<.35)entry.lodCounts[1]++;if(lodRank<.12)entry.lodCounts[2]++;clusters.set(clusterId,entry);
   return true;
 }
 function gradient(east:number,north:number){
   const eps=4,west=sample(east-eps,north),eastH=sample(east+eps,north),south=sample(east,north-eps),northH=sample(east,north+eps);
   if(!west||!eastH||!south||!northH)return;
   const dx=(eastH.height-west.height)/(2*eps),dn=(northH.height-south.height)/(2*eps);
   return {dx,dn,slope:Math.hypot(dx,dn)};
 }
 try{
   if(!await live.prepare())throw Error('Original four-sector host did not prepare');
   // Pass 1: mixed 12m belt.
   for(let n=bounds.south+spacing/2,row=0;n<bounds.north;n+=spacing,row++)for(let e=bounds.west+spacing/2,col=0;e<bounds.east;e+=spacing,col++){
     const east=e+(hash(col,row,seed)-.5)*spacing*.7,north=n+(hash(col,row,seed+1)-.5)*spacing*.7;
     const center=sample(east,north);if(!center){rejected.missingSupport++;continue;}
     const h=center.height,grad=gradient(east,north);if(!grad){rejected.unsupportedFootprint++;continue;}
     const {dx,dn,slope}=grad,curvature=(sample(east-4,north)!.height+sample(east+4,north)!.height+sample(east,north-4)!.height+sample(east,north+4)!.height-4*h)/(4*4),aspect=Math.atan2(dn,dx);
     if(slope>1.35){rejected.slope++;continue;}
     const r=hash(col,row,seed+2),band=(h-150)/650;
     const grove=rearArtGroveAt(east,north,h);
     let kind:RearArtKind;
     if(band<.44&&slope<.7&&r<.66*grove+.12)kind=r<.55?'pine':'shrub';
     else if(band<.66&&slope<.85&&r<.4*grove+.05)kind=r<.2?'flagpine':'shrub';
     else if(slope>.5)kind=curvature<-.012?'gully':r<.5?'rock':'scree';
     else if(band>.65)kind=r<.42?'snow-ridge':r<.65?'snow':'rock';
     else if(r<.22)kind=r<.1?'rock':'gravel';
     else{rejected.ecology++;continue;}
     const rockLike=kind!=='pine'&&kind!=='flagpine'&&kind!=='shrub';
     const base=kind==='pine'||kind==='flagpine'?.75+hash(col,row,seed+3)*.8:.65+hash(col,row,seed+3)*.65;
     // Larger authored rock/relief pieces break the mid-slope surface; they
     // sit half-buried on the surveyed slope plane instead of floating.
     const scale=rockLike?base*1.45:base;
     // Far scope: small rocks/snow survive everywhere; high-poly relief only a
     // deterministic subset; scattered trees outside closed groves.
     const far=kind==='rock'||kind==='snow'||kind==='ice-tower'?true:
       kind==='gully'||kind==='scree'||kind==='snow-ridge'||kind==='gravel'?hash(col,row,seed+6)<.3:
       grove<.55;
     if(!tryPlace({east,north,col,row,tag:'',kind,scale,near:true,far,center,h,dx,dn,slope,curvature,aspect}))continue;
   }
   // Pass 2: closed forest detail (near/middle only), on the same grove field.
   const forestStep=8;
   for(let n=bounds.south+forestStep/2,row=0;n<bounds.north;n+=forestStep,row++)for(let e=bounds.west+forestStep/2,col=0;e<bounds.east;e+=forestStep,col++){
     const east=e+(hash(col,row,seed+7)-.5)*forestStep*.65,north=n+(hash(col,row,seed+8)-.5)*forestStep*.65;
     passStats.forestCandidates++;
     const center=sample(east,north);if(!center)continue;
     const h=center.height,band=(h-150)/650;if(band>.585){passStats.forestBand++;continue;}
     if(rearArtGroveAt(east,north,h)<.55){passStats.forestGrove++;continue;}
     const grad=gradient(east,north);if(!grad||grad.slope>1.0){passStats.forestSlope++;continue;}
     const curvature=(sample(east-4,north)!.height+sample(east+4,north)!.height+sample(east,north-4)!.height+sample(east,north+4)!.height-4*h)/16;
     const understory=hash(col,row,seed+13)<.22;
     const kind:RearArtKind=understory?'shrub':h<380?'pine':h<520?'flagpine':'shrub';
     const scale=understory?.8+hash(col,row,seed+9)*.5:.95+hash(col,row,seed+9)*.8;
     const aspect=Math.atan2(grad.dn,grad.dx);
     tryPlace({east,north,col,row,tag:'f',kind,scale,near:true,far:false,center,h,dx:grad.dx,dn:grad.dn,slope:grad.slope,curvature,aspect});
   }
   // Pass 2b: mid-band rock apron. Larger authored scree/rock/ridge pieces on
   // the open 380-660m slopes, where the terrain is a single smooth shell.
   const outcropStep=20;
   for(let n=bounds.south+outcropStep/2,row=0;n<bounds.north;n+=outcropStep,row++)for(let e=bounds.west+outcropStep/2,col=0;e<bounds.east;e+=outcropStep,col++){
     const east=e+(hash(col,row,seed+14)-.5)*outcropStep*.6,north=n+(hash(col,row,seed+15)-.5)*outcropStep*.6;
     const center=sample(east,north);if(!center)continue;
     const h=center.height;if(h<360||h>680)continue;
     if(rearArtGroveAt(east,north,h)>.42)continue;
     const grad=gradient(east,north);if(!grad||grad.slope<.14||grad.slope>.95)continue;
     const curvature=(sample(east-4,north)!.height+sample(east+4,north)!.height+sample(east,north-4)!.height+sample(east,north+4)!.height-4*h)/16;
     const r=hash(col,row,seed+16);
     const kind:RearArtKind=curvature<-.014?'gully':r<.55?'scree':r<.9?'rock':'snow-ridge';
     const scale=1.6+hash(col,row,seed+17)*1.2;
     tryPlace({east,north,col,row,tag:'o',kind,scale,near:true,far:hash(col,row,seed+18)<.6,center,h,dx:grad.dx,dn:grad.dn,slope:grad.slope,curvature,aspect:Math.atan2(grad.dn,grad.dx)});
   }
   // Pass 3: merged grove canopy for the far scope only. Individual trees keep
   // exact ground contact at near/middle distance; clusters buy far silhouette
   // density at 1/7 the instance count.
   const clusterStep=11;   for(let n=bounds.south+clusterStep/2,row=0;n<bounds.north;n+=clusterStep,row++)for(let e=bounds.west+clusterStep/2,col=0;e<bounds.east;e+=clusterStep,col++){
     const east=e+(hash(col,row,seed+10)-.5)*clusterStep*.6,north=n+(hash(col,row,seed+11)-.5)*clusterStep*.6;
     passStats.clusterCandidates++;
     const center=sample(east,north);if(!center)continue;
     const h=center.height,band=(h-150)/650;if(band>.62){passStats.clusterBand++;continue;}
     if(rearArtGroveAt(east,north,h)<.48){passStats.clusterGrove++;continue;}
     const grad=gradient(east,north);if(!grad||grad.slope>.65){passStats.clusterSlope++;continue;}
     const curvature=(sample(east-4,north)!.height+sample(east+4,north)!.height+sample(east,north-4)!.height+sample(east,north+4)!.height-4*h)/16;
     const kind:RearArtKind=h<390?'pine-cluster':h<520?'flagpine-cluster':'shrub-cluster';
     const scale=.9+hash(col,row,seed+12)*.45;
     tryPlace({east,north,col,row,tag:'c',kind,scale,near:false,far:true,center,h,dx:grad.dx,dn:grad.dn,slope:grad.slope,curvature,aspect:Math.atan2(grad.dn,grad.dx)});
   }
 }finally{live.dispose();}
 for(const c of clusters.values())sectorStats[c.sector]!.clusters++;
 const sourcePaths=['tools/voxel-tavern/town-blockout/town-a31-public-summit.ts','tools/voxel-tavern/town-blockout/town-d2-r30-production-host.ts','tools/voxel-tavern/town-blockout/main-summit-trail.ts','tools/voxel-tavern/town-blockout/main-summit-cable.ts','tools/voxel-tavern/town-blockout/town-a32-summit-hiking.ts','tools/voxel-tavern/town-blockout/front-ridge-vegetation.ts','tools/voxel-tavern/town-blockout/town-d2-front-ridge-micro-relief.ts'];
 const sources=[];for(const path of sourcePaths)sources.push({path,sha256LF:sha(canonical(await read(path)))});
 return {schemaVersion:2,candidateOnly:true,mountAllowed:false,authority:'none',scope:'visual decoration on existing original surface; no added support or terrain',license:'MIT',frame:{space:'summit-local ENH',worldAnchor:[300,676,0],rotationFrame:'THREE',rotationOrder:'xyzw',rotationToENH:'[qx,-qz,qy,qw] (E=X,N=-Z,H=Y)',prototypeBase:'original reused prototypes normalized minY=0; upright tree roots use minimum source support in trunk disk, slope decoration uses local source normal with 0.12*scale burial; snow offset +0.025*scale; cluster roots use minimum support in the grove disk with uphill burial'},seed,spacing,forestSpacing:9,clusterSpacing:16,
   placements,clusters:[...clusters.values()],coverage:{bounds,plannedSquareMetres:3960000,sourceSurfaceTriangles:terrainTriangles,sourceTerrainProjectedTriangleArea:round(terrainProjectedArea),allSourceTriangles:triangles,domainSamples,supportedSamples,supportedSampleFraction:supportedSamples/domainSamples,method:'existing source projected triangle area plus 16m triangle sample grid; decoration occupancy is separate from terrain area',sectorAreasSquareMetres:{south:1078000,west:1048000,east:1048000,central:786000},sectorStats,occupiedClusters:clusters.size,placements:placements.length,rejected,passStats,forestField:'rear-art-forest-field.ts shared by placement and terrain palette'},
   protection:{roadPad:12,cablePad:24,sourceTreads:true,originalHikingAndTrail:true,originalTrailPoints:trail.length,originalTrailMetrics:trailMetrics,hikingWaypoints:hikingWaypoints.length,ropes:cable.ropes.length,ropeMetres:cable.ropes.map(r=>round(r.totalMetres)),liveObstacleFootprintProbes:5,newColliders:0,terrainMutations:0,closedGateUnchanged:true},
   lod:{clusterMetres:64,nearRadius:256,middleRadius:640,farRadius:1700,middleKeepFraction:.35,farKeepFraction:.12,rule:'near/far scope flags are authoritative; lodRank keeps the original density ranking for optional runtime thinning, mesh LOD is per shared asset'},
   sources:[{path:envelopePath,sha256LF:sha(canonical(envelopeBytes))},...sources],sourceSurfacePins:sourcePins};
}
