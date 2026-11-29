import {buildCraterRailExtension} from './voxel-tavern/town-blockout/town-crater-rail-extension';
import {buildTownRailRoute} from './voxel-tavern/town-blockout/town-railway';
import {ar30SurfacePort} from './voxel-tavern/town-blockout/town-a-r30-surface-port';
import {createAR30RimAccessSurvey} from './voxel-tavern/town-blockout/town-a-r30-rim-access';
import {rimPublicAccessFootway} from './voxel-tavern/town-blockout/town-a-r30-west-landscape';
import {createTerrainGrid,worldBounds} from './voxel-tavern/town-blockout/terrain';
import {mountWestCraterRoad} from './voxel-tavern/town-blockout/town-za22-crater-road';
import {createMeteorCrater,meteorCraterFixturePlan,meteorCraterFloorRadius,meteorCraterDepth} from './voxel-tavern/town-blockout/meteor-crater';
import {auditBR32CraterCampAccess} from './voxel-tavern/town-blockout/town-b-r32-crater-camp-access';
import {supportFootprintOverlaps,type OrientedSupportBox} from './voxel-tavern/town-blockout/town-a-r30-oriented-support';

/** Read current final rendered/walk surface, not an old fixed-height fixture.
 * The survey is only used to aim actual keyboard/mouse movement; no pose
 * writes or authority bypass. Dense entry knots retain the tight turn. */
export function buildBR30NativeRoute(includeCamp=false,compact=false){
  const grid=createTerrainGrid(),port=ar30SurfacePort(),road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n),{unifiedStory:port.story});
  const rail=buildCraterRailExtension(grid,road,buildTownRailRoute(grid).points);
  const assembly=port.attach(road,rail);
  const approach=createAR30RimAccessSurvey(road,rail,.40).trace(rimPublicAccessFootway);
  const a=road.anchor,c=Math.cos(a.yaw),s=Math.sin(a.yaw);
  const fixture=createMeteorCrater(meteorCraterFixturePlan);
  const point=(t:number)=>{
    const p=fixture.mainTrailPoint(t),east=a.east+p.east*c+p.north*s,north=a.north+p.north*c-p.east*s;
    const height=road.heightAt(east,north);
    if(height===undefined||!Number.isFinite(height))throw Error('Missing support t='+t);
    return {t,east,north,height};
  };
  const ts=[0,.002,.004,.006,.008,...Array.from({length:100},(_,i)=>(i+1)/100)];
  const original=ts.map(point);
  let points=original,compactAudit:{samples:number;maxOffset:number;maxGrade:number;original:number;knots:number}|undefined;
  if(compact){
    const dense=Array.from({length:8401},(_,i)=>point(i/8400));
    const boxes=[...road.group.userData.colliders,...rail.group.userData.colliders,...road.group.userData.floors,...rail.group.userData.floors] as OrientedSupportBox[];
    const radius=.76,cell=4,bins=new Map<string,OrientedSupportBox[]>();
    for(const b of boxes)for(let e=Math.floor((b.min[0]!-radius)/cell);e<=Math.floor((b.max[0]!+radius)/cell);e++)for(let n=Math.floor((-b.max[2]!-radius)/cell);n<=Math.floor((-b.min[2]!+radius)/cell);n++){
      const k=e+','+n,list=bins.get(k)??[];list.push(b);bins.set(k,list);
    }
    const test=(p:typeof original[number],q:typeof original[number])=>{
      const d=Math.hypot(q.east-p.east,q.north-p.north);
      if(d>21)return;
      const i0=Math.floor(p.t*8400),i1=Math.ceil(q.t*8400),steps=Math.ceil(d/.08);
      let prev=p.height,maxOffset=0,maxGrade=0;
      for(let i=0;i<=steps;i++){
        const t=i/steps,e=p.east+(q.east-p.east)*t,n=p.north+(q.north-p.north)*t,h=road.heightAt(e,n);
        if(h===undefined||!Number.isFinite(h)||road.fenceBlocks(e,n,h,radius))return;
        if((bins.get(Math.floor(e/cell)+','+Math.floor(n/cell))??[]).some(b=>h+.025<b.max[1]!&&h+1.775>b.min[1]!&&supportFootprintOverlaps(e,n,b,radius)))return;
        let gap=Infinity;
        for(let j=i0;j<=i1;j++){const a=dense[j]!;gap=Math.min(gap,Math.hypot(e-a.east,n-a.north));}
        const grade=i>0?Math.abs(h-prev)/(d/steps):0;
        if(gap>.70||grade>.20)return;
        prev=h;maxOffset=Math.max(maxOffset,gap);maxGrade=Math.max(maxGrade,grade);
      }
      if(Math.abs(prev-q.height)>.001)return;
      return {samples:steps+1,maxOffset,maxGrade};
    };
    // Preserve the tight entrance turn; only replace certified inner chords.
    points=original.slice(0,6);let samples=0,maxOffset=0,maxGrade=0;
    for(let i=5;i<original.length-1;){
      let j=Math.min(original.length-1,i+4),survey;
      while(j>i&&!(survey=test(original[i]!,original[j]!)))j--;
      if(!survey)throw Error('Compact crater chord blocked at '+original[i]!.t);
      samples+=survey.samples;maxOffset=Math.max(maxOffset,survey.maxOffset);maxGrade=Math.max(maxGrade,survey.maxGrade);
      points.push(original[j]!);i=j;
    }
    compactAudit={samples,maxOffset,maxGrade,original:original.length,knots:points.length};
  }
  const exit=points.at(-1)!,r=(meteorCraterFloorRadius-2)/meteorCraterFloorRadius;
  const east=a.east+(exit.east-a.east)*r,north=a.north+(exit.north-a.north)*r,height=road.heightAt(east,north);
  if(height===undefined||Math.abs(height-(a.rimHeight-meteorCraterDepth))>.12)throw Error('Actual bottom datum mismatch');
  const floor={east,north,height};
  const view=road.midgroundS5.crystalViews.find(v=>v.cluster==='r30-crystal-4-1')?.view;
  const camp=includeCamp?auditBR32CraterCampAccess(road,rail).routes.find(r=>r.id==='fire-ring'&&r.reachable):undefined;
  if(includeCamp&&(!camp?.reachable||!camp.knots))throw Error('No certified native camp route');
  return {approach,anchor:a,lip:points[0],points,compactAudit,floor,camp:camp?.reachable?{target:camp.target,knots:camp.knots}:undefined,floorYaw:Math.atan2(a.east-east,a.north-north),floorExitYaw:Math.atan2(east-a.east,north-a.north),view};
}
