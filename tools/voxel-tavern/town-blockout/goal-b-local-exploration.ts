import {Group,Mesh,MeshBasicMaterial,TorusGeometry} from 'three';
import type {GoalBFloatingGardenFlightPoint as Point} from './goal-b-floating-garden-flight';
type Gate=Readonly<Point&{radius:number;heading:number}>;
type Station=Readonly<Point&{id:string;label:string}>;
/** Local, optional activities only. No inventory, persistent record or authority. */
export function createGardenObservation(stations:readonly Station[]){
 const seen=new Set<string>();let disposed=false;
 const near=(p:Point)=>disposed?undefined:stations.find(s=>Math.hypot(s.east-p.east,s.north-p.north)<=1.45&&Math.abs(s.height-p.height)<=.65);
 return {stations,near,observe(p:Point){if(disposed)return false;const s=near(p);if(!s)return false;seen.add(s.id);return true;},
 snapshot(){return {count:seen.size,labels:stations.filter(s=>seen.has(s.id)).map(s=>s.label),complete:seen.size===stations.length};},
 reset(){seen.clear();},dispose(){disposed=true;seen.clear();}};
}
export function createLocalFlightPractice(gates:readonly Gate[],requiresLanding:boolean){
 let count=0,active=false,complete=false,seconds=0,metres=0,prior:Point|undefined,disposed=false;
 function reset(){count=0;active=false;complete=false;seconds=0;metres=0;prior=undefined;}
 return {gates,reset,start(p:Point){if(disposed)return;reset();active=true;prior={...p};},
 update(p:Point,dt:number,flying:boolean,recovered=false,legalLanding=false){
  if(disposed||!active||!prior)return;
  if(recovered){active=false;prior=undefined;return;}
  if(flying||legalLanding){
   seconds+=dt;metres+=Math.hypot(p.east-prior.east,p.north-prior.north);
   const g=gates[count];
   if(g&&flying){
    const nx=Math.sin(g.heading),nz=Math.cos(g.heading);
    const a=(prior.east-g.east)*nx+(prior.north-g.north)*nz,b=(p.east-g.east)*nx+(p.north-g.north)*nz;
    if(a<0&&b>=0&&b>a){
     const t=-a/(b-a),e=prior.east+(p.east-prior.east)*t,n=prior.north+(p.north-prior.north)*t,y=prior.height+(p.height-prior.height)*t;
     if(Math.hypot(e-g.east,n-g.north,y-g.height)<=g.radius)count++;
    }
   }
  }
  prior={...p};
  if(!requiresLanding&&count===gates.length){complete=true;active=false;}
  if(!flying){complete=legalLanding&&count===gates.length;active=false;}
 },
 snapshot(){return {count,total:gates.length,active,complete,seconds,metres};},dispose(){disposed=true;reset();}};
}
export function buildLocalActivityMarkers(stations:readonly Station[],gates:readonly Gate[]){
 const group=new Group();group.name='goal-b-optional-local-activity-markers';
 group.userData={authority:false,support:false,collision:false};
 const materials=[new MeshBasicMaterial({color:'#f4d49a'}),new MeshBasicMaterial({color:'#a4edda',transparent:true,opacity:.83})];
 const geos:TorusGeometry[]=[];
 for(const s of stations){
  const geo=new TorusGeometry(.52,.035,6,24);geos.push(geo);
  const m=new Mesh(geo,materials[0]);m.name='observe-'+s.id;m.rotation.x=-Math.PI/2;m.position.set(s.east,s.height+.065,-s.north);m.raycast=()=>undefined;group.add(m);
 }
 for(const [i,g] of gates.entries()){
  const geo=new TorusGeometry(g.radius,.095,6,40);geos.push(geo);
  const m=new Mesh(geo,materials[1]);m.name='practice-gate-'+(i+1);m.rotation.y=-g.heading;m.position.set(g.east,g.height,-g.north);m.raycast=()=>undefined;group.add(m);
 }
 return {group,dispose(){group.removeFromParent();group.clear();geos.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());}};
}
/** Stations use the actual traversable route and the existing specimen beds
 * and outer root-garden observation ring. The host's original collision wins. */
export function gardenObservationStations(route:readonly Point[],anchors:{greenhouse:Point;crystalRootGarden:Point}){
 const g=anchors.greenhouse,r=anchors.crystalRootGarden;
 const targets=[{id:'leaf',label:'温室宽叶标本',east:g.east,north:g.north-3},{id:'flower',label:'温室开花标本',east:g.east,north:g.north+3},{id:'crystal',label:'晶根园发光晶簇',east:r.east-14,north:r.north}];
 return targets.map(t=>{
  const p=route.reduce((a,b)=>Math.hypot(a.east-t.east,a.north-t.north)<=Math.hypot(b.east-t.east,b.north-t.north)?a:b);
  if(Math.hypot(p.east-t.east,p.north-t.north)>2)throw Error('Observation station lacks surveyed route: '+t.id);
  return Object.freeze({...p,id:t.id,label:t.label});
 });
}
export function gardenGlideGates(launch:Point&{heading:number}){
 return [30,65,100].map(distance=>Object.freeze({east:launch.east+Math.sin(launch.heading)*distance,north:launch.north+Math.cos(launch.heading)*distance,height:launch.height+.25-distance/6,heading:launch.heading,radius:3.2}));
}
export function cloudScenicGates(runway:{start:Point;end:Point}){
 const heading=Math.atan2(runway.end.east-runway.start.east,runway.end.north-runway.start.north);
 return [12,28,44].map((distance,i)=>Object.freeze({east:runway.end.east+Math.sin(heading)*distance,north:runway.end.north+Math.cos(heading)*distance,height:runway.end.height+[5,10,14][i]!,heading,radius:5}));
}
