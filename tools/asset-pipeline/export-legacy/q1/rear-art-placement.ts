import { Group, Scene, Quaternion, Vector3 } from 'three';
import { createA31PublicSummitRoute } from '../../../voxel-tavern/town-blockout/town-a31-public-summit';
import { createMainSummitBlock, mainSummitLayout } from '../../../voxel-tavern/town-blockout/main-summit-block';
import { createMainSummitTrail } from '../../../voxel-tavern/town-blockout/main-summit-trail';
import { createMainSummitCable } from '../../../voxel-tavern/town-blockout/main-summit-cable';
import { hikingWaypoints } from '../../../voxel-tavern/town-blockout/town-a32-summit-hiking';

export type RearArtKind = 'pine'|'flagpine'|'shrub'|'rock'|'snow'|'gully'|'scree'|'snow-ridge'|'gravel';
export type RearArtSector = 'south'|'west'|'east'|'central';
export type RearArtPlacement = { id:string; kind:RearArtKind; east:number; north:number; height:number;
  scale:[number,number,number]; yaw:number; sector:RearArtSector; cluster:string; slope:number; curvature:number; aspect:number;
  footprintRadius:number; protectionClearance:number; sourceSurface:string; lodRank:number;
  sourceHeight:number; groundRange:[number,number]; groundContactSamples:number;
  rotation:[number,number,number,number]; groundPlaneResidual:number; grounding:'vertical-root'|'slope-conformed-decoration' };
type Point = {east:number;north:number};
type Triangle = {a:readonly number[];b:readonly number[];c:readonly number[];name:string;minE:number;maxE:number;minN:number;maxN:number; tread:boolean};
const bounds = {west:-1100,east:1100,south:-10,north:1790};
const round=(x:number)=>Math.round(x*1e6)/1e6||0;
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
 * this function never mutates a terrain, collider, road, authority or save. */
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
 const clusters=new Map<string,{id:string;sector:RearArtSector;bounds:{west:number;east:number;south:number;north:number};placementIds:string[];lodCounts:[number,number,number]}>();
 const footprint:Record<RearArtKind,number>={pine:3,flagpine:3,shrub:2,rock:3,snow:5,gully:3,scree:3,'snow-ridge':3,gravel:3};
 const sectorStats=Object.fromEntries((['south','west','east','central']as const).map(s=>[s,{sampled:0,supported:0,placements:0,clusters:0}]));
 let domainSamples=0,supportedSamples=0;
 for(let n=bounds.south+8;n<bounds.north;n+=16)for(let e=bounds.west+8;e<bounds.east;e+=16){
   domainSamples++;sectorStats[rearArtSectorAt(e,n)]!.sampled++;
   if(sample(e,n)){supportedSamples++;sectorStats[rearArtSectorAt(e,n)]!.supported++;}
 }
 try{
   if(!await live.prepare())throw Error('Original four-sector host did not prepare');
   for(let n=bounds.south+spacing/2,row=0;n<bounds.north;n+=spacing,row++)for(let e=bounds.west+spacing/2,col=0;e<bounds.east;e+=spacing,col++){
     const east=e+(hash(col,row,seed)-.5)*spacing*.7,north=n+(hash(col,row,seed+1)-.5)*spacing*.7;
     const center=sample(east,north);if(!center){rejected.missingSupport++;continue;}
     const h=center.height,eps=4,west=sample(east-eps,north),eastH=sample(east+eps,north),south=sample(east,north-eps),northH=sample(east,north+eps);
     if(!west||!eastH||!south||!northH){rejected.unsupportedFootprint++;continue;}
     const dx=(eastH.height-west.height)/(2*eps),dn=(northH.height-south.height)/(2*eps),slope=Math.hypot(dx,dn),curvature=(west.height+eastH.height+south.height+northH.height-4*h)/(eps*eps),aspect=Math.atan2(dn,dx);
     if(slope>1.35){rejected.slope++;continue;}
     const sector=rearArtSectorAt(east,north),r=hash(col,row,seed+2),band=(h-150)/650;
     const grove=(Math.sin(east*.009+north*.006)+Math.sin(north*.016-east*.004))*.25+.5;
     let kind:RearArtKind;
     if(band<.42&&slope<.65&&r<.72*grove+.18)kind=r<.57?'pine':'shrub';
     else if(band<.68&&slope<.8&&r<.35*grove+.08)kind=r<.2?'flagpine':'shrub';
     else if(slope>.5)kind=curvature<-.012?'gully':r<.5?'rock':'scree';
     else if(band>.65)kind=r<.42?'snow-ridge':r<.65?'snow':'rock';
     else if(r<.22)kind=r<.1?'rock':'gravel';
     else{rejected.ecology++;continue;}
     const scale=kind==='pine'||kind==='flagpine'?.75+hash(col,row,seed+3)*.8:.65+hash(col,row,seed+3)*.65;
     const radius=footprint[kind]*scale,roadPad=12+radius,cablePad=24+radius;
     let roadDistance=Infinity;
     for(const segment of roadBins.get(Math.floor(east/64)+','+Math.floor(north/64))??[])roadDistance=Math.min(roadDistance,segDistance({east,north},segment.a,segment.b));
     let cableDistance=Infinity;for(const segment of ropes)cableDistance=Math.min(cableDistance,segDistance({east,north},segment.a,segment.b));
     // Gate/plaza, summit facilities, all source rope-sweep and actual tread cells
     // remain empty. Full live obstacle probes below preserve the other props.
     if(roadDistance<roadPad||cableDistance<cablePad||nearTread(east,north,roadPad)||
       east>-55-radius&&east<55+radius&&north<100+radius||
       east>45-radius&&east<82+radius&&north>960-radius&&north<1040+radius){rejected.protected++;continue;}
     let blocked=false,supported=true;
     for(const [de,dn]of[[0,0],[radius,0],[-radius,0],[0,radius],[0,-radius]]){
       const p=sample(east+de!,north+dn!);if(!p){supported=false;break;}
       if(live.surveyedBlocked(east+de!+300,north+dn!+676,p.height,.5,kind==='pine'?10:4)){blocked=true;break;}
     }
     if(!supported){rejected.unsupportedFootprint++;continue;}if(blocked){rejected.sourceObstacle++;continue;}
     // A canopy is not a ground-contact disk: only the real narrow trunk roots
     // touch soil. Low rocks/relief use the entire conservative prototype base.
     // Place their lowest edge on the lowest source sample, allowing burial on
     // the uphill side instead of a visible unsupported downhill base.
     const contactRadius=(kind==='pine'||kind==='flagpine'?.4:footprint[kind])*scale;
     const contactHeights=[h];let planeResidual=0;
     for(let side=0;side<8;side++){
       const theta=side*Math.PI/4,p=sample(east+Math.cos(theta)*contactRadius,north+Math.sin(theta)*contactRadius);
       if(!p){supported=false;break;}contactHeights.push(p.height);
       planeResidual=Math.max(planeResidual,Math.abs(p.height-h-dx*Math.cos(theta)*contactRadius-dn*Math.sin(theta)*contactRadius));
     }
     if(!supported){rejected.unsupportedFootprint++;continue;}
     const minGround=Math.min(...contactHeights),maxGround=Math.max(...contactHeights);
     const upright=kind==='pine'||kind==='flagpine';
     const permittedRelief=kind==='snow'?.12:upright?.6:.65*scale;
     if((upright?maxGround-minGround:planeResidual)>permittedRelief){rejected.groundRelief++;continue;}
     const x=Math.floor((east-bounds.west)/64),y=Math.floor((north-bounds.south)/64),cluster=`${sector}/${x}:${y}`;
     const lodRank=hash(col,row,seed+4),id=`rear-art/${col}:${row}`;
     const yaw=(kind==='gully'||kind==='snow-ridge')?aspect:hash(col,row,seed+5)*Math.PI*2;
     const rotation=new Quaternion().setFromAxisAngle(new Vector3(0,1,0),yaw);
     if(!upright)rotation.premultiply(new Quaternion().setFromUnitVectors(new Vector3(0,1,0),new Vector3(-dx,1,dn).normalize()));
     const p:RearArtPlacement={id,kind,east:round(east),north:round(north),height:round(upright?minGround:h-(kind==='snow'?-.025:.12)*scale),scale:[round(scale),round(scale),round(scale)],yaw:round(yaw),sector,cluster,slope:round(slope),curvature:round(curvature),aspect:round(aspect),footprintRadius:round(radius),protectionClearance:round(Math.min(roadDistance-roadPad,cableDistance-cablePad)),sourceSurface:center.source,lodRank:round(lodRank),sourceHeight:round(h),groundRange:[round(minGround),round(maxGround)],groundContactSamples:contactHeights.length,rotation:rotation.toArray().map(round) as [number,number,number,number],groundPlaneResidual:round(planeResidual),grounding:upright?'vertical-root':'slope-conformed-decoration'};
     placements.push(p);sectorStats[sector]!.placements++;
     const c=clusters.get(cluster)??{id:cluster,sector,bounds:{west:bounds.west+x*64,east:Math.min(bounds.east,bounds.west+(x+1)*64),south:bounds.south+y*64,north:Math.min(bounds.north,bounds.south+(y+1)*64)},placementIds:[],lodCounts:[0,0,0] as [number,number,number]};
     c.placementIds.push(id);c.lodCounts[0]++;if(lodRank<.35)c.lodCounts[1]++;if(lodRank<.12)c.lodCounts[2]++;clusters.set(cluster,c);
   }
 }finally{live.dispose();}
 for(const c of clusters.values())sectorStats[c.sector]!.clusters++;
 const sourcePaths=['tools/voxel-tavern/town-blockout/town-a31-public-summit.ts','tools/voxel-tavern/town-blockout/town-d2-r30-production-host.ts','tools/voxel-tavern/town-blockout/main-summit-trail.ts','tools/voxel-tavern/town-blockout/main-summit-cable.ts','tools/voxel-tavern/town-blockout/town-a32-summit-hiking.ts','tools/voxel-tavern/town-blockout/front-ridge-vegetation.ts','tools/voxel-tavern/town-blockout/town-d2-front-ridge-micro-relief.ts'];
 const sources=[];for(const path of sourcePaths)sources.push({path,sha256LF:sha(canonical(await read(path)))});
 return {schemaVersion:1,candidateOnly:true,mountAllowed:false,authority:'none',scope:'visual decoration on existing original surface; no added support or terrain',license:'MIT',frame:{space:'summit-local ENH',worldAnchor:[300,676,0],rotationFrame:'THREE',rotationOrder:'xyzw',rotationToENH:'[qx,-qz,qy,qw] (E=X,N=-Z,H=Y)',prototypeBase:'original reused prototypes normalized minY=0; upright tree roots use minimum source support in trunk disk, slope decoration uses local source normal with 0.12*scale burial; snow offset +0.025*scale'},seed,spacing,
   placements,clusters:[...clusters.values()],coverage:{bounds,plannedSquareMetres:3960000,sourceSurfaceTriangles:terrainTriangles,sourceTerrainProjectedTriangleArea:round(terrainProjectedArea),allSourceTriangles:triangles,domainSamples,supportedSamples,supportedSampleFraction:supportedSamples/domainSamples,method:'existing source projected triangle area plus 16m triangle sample grid; decoration occupancy is separate from terrain area',sectorAreasSquareMetres:{south:1078000,west:1048000,east:1048000,central:786000},sectorStats,occupiedClusters:clusters.size,placements:placements.length,rejected},
   protection:{roadPad:12,cablePad:24,sourceTreads:true,originalHikingAndTrail:true,originalTrailPoints:trail.length,originalTrailMetrics:trailMetrics,hikingWaypoints:hikingWaypoints.length,ropes:cable.ropes.length,ropeMetres:cable.ropes.map(r=>round(r.totalMetres)),liveObstacleFootprintProbes:5,newColliders:0,terrainMutations:0,closedGateUnchanged:true},
   lod:{clusterMetres:64,nearRadius:256,middleRadius:640,farRadius:1700,middleKeepFraction:.35,farKeepFraction:.12,rule:'same stable placement id; only choose one LOD per cluster, S is never changed'},
   sources:[{path:envelopePath,sha256LF:sha(canonical(envelopeBytes))},...sources],sourceSurfacePins:sourcePins};
}
