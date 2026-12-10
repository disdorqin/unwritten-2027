import { Group, type Object3D } from 'three';
import {skyDreamVisitAt} from './sky-dream-visit';
import type { AircraftPoint, AircraftWorld, createAircraftFlight } from '../../../src/shared/aircraft-flight';
import { createSkyCityLanding } from './sky-city-approach';
import type { SkyCitySite } from './sky-city-site';
import { mountSkyCity, skyCityTier, skyCityPrewarmMetres } from './sky-city';
import type {GardenArtKit} from './goal-b-garden-art-kit';

type SkyCityHostView =
  | { kind: 'ground' | 'summit' | 'city' }
  | { kind: 'aircraft'; feet: AircraftPoint };
type Aircraft = ReturnType<typeof createAircraftFlight>;
type AircraftLanding = Pick<NonNullable<ReturnType<Aircraft['snapshot']>>,
  'point' | 'phase' | 'recovery' | 'touchdown'>;

/** The public viewer supplies the surveyed site and the current player domain. */
export function mountSkyCityHost(scene: Object3D, site: SkyCitySite, gardenArtKit?:GardenArtKit) {
  const frame = new Group();
  frame.name = 'sky-city-site';
  site.place(frame);
  const canonicalLayer = new Group();
  canonicalLayer.name = 'sky-city-canonical-layer';
  frame.add(canonicalLayer);
  const city = mountSkyCity(canonicalLayer,true,true,gardenArtKit);
  type LateArt = {layer:Group; model:ReturnType<typeof mountSkyCity>; failed?:(error:unknown)=>void};
  let staged:LateArt|undefined,visual:LateArt|undefined,disposed=false;

  /** Caller still owns the borrowed kit. Staging never mounts or replaces support. */
  function stageArt(kit:GardenArtKit,failed?:(error:unknown)=>void) {
    if(disposed||visual||staged||kit===gardenArtKit)return false;
    const layer=new Group();layer.name='sky-city-late-art-layer';
    staged={layer,model:mountSkyCity(layer,true,true,kit),failed};
    return true;
  }

  function advanceArt() {
    const candidate=staged;
    if(!candidate)return;
    try {
      if(!candidate.model.prepare())return; // One existing generator stage per visible tick.
      candidate.model.show('full'); // Already complete: no synchronous drain here.
      canonicalLayer.removeFromParent();
      frame.add(candidate.layer);
      visual=candidate;staged=undefined;
    } catch(error) {
      staged=undefined;candidate.layer.removeFromParent();candidate.model.dispose();
      if(canonicalLayer.parent!==frame)frame.add(canonicalLayer);
      try{candidate.failed?.(error);}catch{/* Art fallback never controls gameplay. */}
    }
  }

  function attach(parent:Object3D=scene) {
    if(disposed||frame.parent===parent)return;
    parent.add(frame);
  }
  const landing = createSkyCityLanding(site, {
    islandFloorAt: (x, z) => city.footModel()?.floorAt(x, z),
    islandBlocked: (x, z, y, radius) => city.footModel()?.obstructs(x, z, y, radius) ?? false,
  });
  let kind: SkyCityHostView['kind'] = 'ground';

  function update(view: SkyCityHostView, seconds: number) {
    if(disposed)return;
    kind = view.kind;
    const distance = view.kind === 'aircraft'
      ? Math.hypot(view.feet.east - site.origin.east, view.feet.north - site.origin.north)
      : Infinity;
    const tier = skyCityTier(view.kind, distance);
    if(view.kind==='aircraft'&&distance<=skyCityPrewarmMetres&&tier==='silhouette')city.prepare();
    city.show(tier);
    if (tier === 'hidden') frame.removeFromParent();
    else if (!frame.parent) attach();
    if(view.kind==='city')advanceArt();
    if(visual){visual.model.show(tier);visual.model.update(seconds);}
    else city.update(seconds);
  }

  // Planar ground/runway probes don't have enough information to select a stacked island surface.
  const surfaceAt: AircraftWorld['surfaceAt'] = (east, north, _heading, previousHeight) =>
    previousHeight === undefined ? undefined : landing.surfaceAt(east, north, previousHeight);

  function disembark(flight: AircraftLanding) {
    if (kind !== 'aircraft' || flight.phase !== 'landed' || flight.recovery || flight.touchdown !== 'roof') return;
    if (landing.canDisembark(flight.point)) return { ...flight.point };
  }

  function step(feet: AircraftPoint, east: number, north: number) {
    const model = city.footModel();
    if (kind !== 'city' || !model) return;
    const from = site.toLocal(feet);
    const to = site.toLocal({ east, north, height: feet.height });
    const valid = model.step(from, to.x, to.z);
    if (valid) return site.toWorld(valid);
  }

  // The authored final stair-route foot is 2.10m in front of the
  // locked ring. Never use the solid gate slab as a landing.
  function orbitalApproach(){
    const model=city.footModel(),p=model?.towerRoute.at(-1);
    if(!p||!model)return;
    const f={x:p[0],y:p[1],z:p[2]},safe=model.step(f,f.x,f.z);
    return safe?site.toWorld(safe):undefined;
  }
  function atOrbitalApproach(feet:AircraftPoint){
    const approach=orbitalApproach(),supported=step(feet,feet.east,feet.north);
    return !!approach&&!!supported&&Math.hypot(feet.east-approach.east,feet.north-approach.north,feet.height-approach.height)<=1.2&&Math.abs(feet.height-supported.height)<=.025;
  }
  return { dreamVisit(f:AircraftPoint){const m=city.footModel();return kind==='city'&&m?skyDreamVisitAt(m,site.toLocal(f)):0;}, dreamPresentation(active:boolean){city.footModel()?.dreamPresentation(active);}, frame, attach, stageArt, artReady:()=>!!visual, update, surfaceAt, blocked: landing.blocked, disembark, step, orbitalApproach,atOrbitalApproach,tier: city.current,
    dispose() {
      if(disposed)return;
      disposed=true;
      staged?.model.dispose();visual?.model.dispose();
      staged?.layer.removeFromParent();visual?.layer.removeFromParent();
      staged=visual=undefined;
      city.dispose();canonicalLayer.removeFromParent();
      frame.removeFromParent();
      kind = 'ground';
    },
  };
}
