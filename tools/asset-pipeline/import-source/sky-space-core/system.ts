/** D-owned, offline candidate: one compact authored game system. SI units.
 * No domain registration, network, renderer, reward or terrain generator.
 */
import { Vec, Quaternion as Q, UV, vec3, universeVector, FrameGraph, frameId, ROOT_FRAME, localToUniverse, universeToLocal, createRenderOrigin, toRenderSpace } from './vendor/inertialref/spatial/index.ts';
import type { Vec3, UniverseVector } from './vendor/inertialref/spatial/index.ts';
import { stateVectorAt, sphereOfInfluence } from './vendor/inertialref/physics/kepler.ts';
import type { OrbitalElements } from './vendor/inertialref/physics/kepler.ts';
import { rootSeed, deriveSeed } from './vendor/inertialref/procedural/seed.ts';
import { Rng } from './vendor/inertialref/procedural/rng.ts';
import { regionForDirection } from './vendor/inertialref/universe/regions.ts';
import { siteEvidence } from './sites.ts';

export type ENH = readonly [number,number,number];
export const SYSTEM = frameId('uw-system-01');
export const DOCK = frameId('uw-weiyang-dock');
// Compact game-scale system; chosen to fit finite player thruster authority.
export const STAR_MU = 2e9;
export const STAR_RADIUS = 3600;
export const SYSTEM_ORIGIN = universeVector(93402643,-1042692,860009,140000,240000,440000);
export const PLANETS = [
  {id:'red', radius:4200, mu:1.3e7, orbit:60000, period:4800},
  {id:'garden', radius:5000, mu:1.8e7, orbit:100000, period:5600},
  {id:'silent', radius:3800, mu:8e6, orbit:150000, period:7000},
] as const;
export type BodyId = typeof PLANETS[number]['id'];
const base = rootSeed('unwritten-2027-d-system-01');
export function elements(a:number, anomaly:number, eccentricity=0): OrbitalElements {
  return {semiMajorAxis:a,eccentricity,inclination:0,longitudeOfAscendingNode:0,argumentOfPeriapsis:0,meanAnomalyAtEpoch:anomaly,epoch:0};
}
export const planetOrbit = (id:BodyId) => {
  const p=PLANETS.find(p=>p.id===id)!;
  const rng=new Rng(deriveSeed(base,id));
  return elements(p.orbit,rng.nextFloat53()*Math.PI*2,0.01);
};
export const bodyFrame=(id:BodyId)=>frameId('uw-body-'+id);
export const fixedFrame=(id:BodyId)=>frameId('uw-fixed-'+id);
export const siteFrame=(id:string)=>frameId('uw-site-'+id);
export const enhToLocal=([e,n,h]:ENH)=>vec3(e-64,h,-(n-64));
export const localToENH=(v:Vec3):ENH=>[v.x+64,64-v.z,v.y];

export const SITES=siteEvidence.sites.flatMap((s,i)=>{
  const planet=PLANETS[Math.floor(i/2)]!.id;
  return [
    {id:s.old, planet, kind:'legacy' as const, entry:s.oldEntry, return:s.oldReturn, origin:s.origin, lat:0.22+(i%2)*0.42, lon:-0.8+(i%2)*1.1, package:null},
    {id:s.candidate, planet, kind:'candidate' as const, entry:s.candidateEntry, return:s.candidateReturn, origin:[0,0] as const,lat:-0.32-(i%2)*0.36,lon:0.9+(i%2)*1.2, package:s.candidatePackage},
  ];
});
export type Site=typeof SITES[number];
export function getSite(id:string):Site {
  const s=SITES.find(s=>s.id===id);
  if(!s) throw new Error('unknown site');
  return s;
}
export function createSystem(){
  const g=new FrameGraph();
  g.define({id:SYSTEM,parent:ROOT_FRAME,kind:'system',anchor:{kind:'fixed',position:SYSTEM_ORIGIN,orientation:Q.IDENTITY}});
  for(const p of PLANETS){
    const orbit=planetOrbit(p.id);
    g.define({id:bodyFrame(p.id),parent:SYSTEM,kind:'body',anchor:{kind:'dynamic',evaluate:t=>{
      const s=stateVectorAt(orbit,STAR_MU,t);
      return {...s,orientation:Q.IDENTITY,angularVelocity:Vec.ZERO};
    }}});
    const omega=2*Math.PI/p.period;
    g.define({id:fixedFrame(p.id),parent:bodyFrame(p.id),kind:'surface',anchor:{kind:'dynamic',evaluate:t=>({
      position:Vec.ZERO,velocity:Vec.ZERO,orientation:Q.fromAxisAngle(Vec.UNIT_Y,omega*t),angularVelocity:vec3(0,omega,0)
    })}});
  }
  for(const s of SITES){
    const p=PLANETS.find(p=>p.id===s.planet)!;
    const up=vec3(Math.cos(s.lat)*Math.cos(s.lon),Math.sin(s.lat),Math.cos(s.lat)*Math.sin(s.lon));
    const east=vec3(Math.sin(s.lon),0,-Math.cos(s.lon));
    const south=Vec.cross(east,up);
    const pos=Vec.scale(up,p.radius);
    const orientation=Q.fromBasis(east,up,south);
    g.define({id:siteFrame(s.id),parent:fixedFrame(s.planet),kind:'surface',anchor:{kind:'dynamic',evaluate:()=>({position:pos,orientation,velocity:Vec.ZERO,angularVelocity:Vec.ZERO})}});
  }
  // Dock is a separate orbital reference, not a relocated existing station.
  g.define({id:DOCK,parent:SYSTEM,kind:'surface',anchor:{kind:'dynamic',evaluate:t=>({
    ...stateVectorAt(elements(35000,0.65),STAR_MU,t),orientation:Q.IDENTITY,angularVelocity:Vec.ZERO
  })}});
  return g;
}
export function siteWorld(g:FrameGraph,id:string,point:ENH,t:number):UniverseVector {
  getSite(id);
  return localToUniverse(g.pose(siteFrame(id),t),enhToLocal(point));
}
export function worldToSite(g:FrameGraph,id:string,point:UniverseVector,t:number):ENH {
  getSite(id);
  return localToENH(universeToLocal(g.pose(siteFrame(id),t),point));
}
export function starMap(g:FrameGraph,t:number){
  if(!Number.isFinite(t)) throw new Error('invalid time');
  return PLANETS.map(p=>({
    id:p.id,radius:p.radius,
    position:universeToLocal(g.pose(SYSTEM,t),g.pose(bodyFrame(p.id),t).position),
    velocity:g.pose(bodyFrame(p.id),t).velocity,
    soi:sphereOfInfluence(p.orbit,p.mu,STAR_MU),
    assetId:'uw.alien.orbital-proxies-r3.'+p.id,
    seed:deriveSeed(base,p.id),
  }));
}
// One shared exterior snapshot; windows consume it rather than owning cameras.
export function exteriorSnapshot(g:FrameGraph,camera:UniverseVector,t:number){
  const origin=createRenderOrigin(camera);
  return {time:t,origin,star:toRenderSpace(origin,g.pose(SYSTEM,t).position),
    bodies:PLANETS.map(p=>({id:p.id,radius:p.radius,position:toRenderSpace(origin,g.pose(bodyFrame(p.id),t).position)}))};
}
export function siteRegion(g:FrameGraph,id:string,t:number,level:number){
  const s=getSite(id);
  const pos=universeToLocal(g.pose(fixedFrame(s.planet),t),g.pose(siteFrame(id),t).position);
  return regionForDirection(Vec.normalize(pos),level);
}
