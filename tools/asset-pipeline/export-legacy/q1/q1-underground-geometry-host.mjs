import { Group, Mesh } from 'three';
import { exportNode } from './q1-builder-geometry-host.mjs';
import { createTerrainGrid, worldBounds } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { mountWestCraterRoad } from '../../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import { mountUndergroundDomainHost } from '../../../voxel-tavern/town-blockout/underground-domain-host.ts';
import { createTownD2R30SummitFacilities } from '../../../voxel-tavern/town-blockout/town-d2-r30-summit-facilities.ts';

import { createSnowWingFlight } from '../../../../src/shared/snow-wing.ts';
import { sampleTownD2R30Height } from '../../../voxel-tavern/town-blockout/town-d2-r30-domain.ts';

// Replay the facility builder's surveyed neutral launch; a missing terrain sample stays missing.
function traceD2Survey(windGround) {
  const ground=(e,n)=>sampleTownD2R30Height(e,n,347);
  const {east,north,height}=windGround, probeNorth=north-40;
  const probeHeight=ground(east,probeNorth);
  const launch={east,north,height,heading:Math.PI,speed:7.5,drop:height-probeHeight,pathClear:true,claimed:true};
  const flight=createSnowWingFlight(ground);
  const launched=Number.isFinite(probeHeight) && flight.launch(launch);
  let steps=0,state,firstOutside=null;
  if(launched){
    for(;steps<36000;){
      state=flight.advance(1/60);steps++;
      if(!firstOutside && ground(state.east,state.north)===undefined)firstOutside={step:steps,east:state.east,north:state.north};
      if(state.phase==='landed')break;
    }
  }
  return {probeNorth,probeHeight:probeHeight??null,launched,steps,firstOutside,finalPhase:state?.phase??null,
    touchdown:state?.phase==='landed'?{east:state.east,north:state.north,height:state.height}:null};
}

function ancestry(node){
  const names=[];
  for(let current=node;current;current=current.parent) names.unshift(current.name||current.type);
  return names;
}

async function prototype(instance) {
  if(!instance?.isInstancedMesh || instance.count!==0)throw Error('Expected original empty dynamic instance batch');
  const root=new Group();
  const mesh=new Mesh(instance.geometry,instance.material);
  mesh.name=instance.name;
  root.add(mesh);
  return {...await exportNode(mesh),mountedSource:ancestry(instance),initialCount:instance.count,capacity:instance.instanceMatrix.count};
}

export async function captureDynamicBuilders() {
  const terrain=createTerrainGrid();
  const road=mountWestCraterRoad(worldBounds.depth,n=>terrain.groundHeightAt(0,n));
  const parent=new Group();parent.name='underground-domain-host';
  const host=mountUndergroundDomainHost({parent,road});
  if(host.kind!=='ready')throw Error('Mine registration '+host.kind);
  const assets={};
  try{
    const mainline=host.mainline;
    if(mainline?.kind!=='ready' || !mainline.scene.r30Cargo || !host.encounterArt)throw Error('Missing original dynamic builders');
    if(mainline.accepted() || mainline.scene.acceptedSnapshot() || mainline.scene.cart.visible)throw Error('Unexpected cart approval');
    assets.ore=await prototype(mainline.scene.r30Cargo.mesh);
    assets.fragments=await prototype(host.encounterArt.fragments.mesh);
    // Extract the already mounted model in its own rail-head coordinates. The production cart
    // stays hidden. The cargo and brake effects are independent of this empty body template.
    const cart=mainline.scene.cart, local=new Group(), body=cart.clone(true);
    body.visible=true;
    const cargo=body.getObjectByName('r30-accepted-cart-cargo'), brake=body.getObjectByName('u19-authoritative-brake-sparks');
    if(!cargo || !brake)throw Error('Cart layout drift');
    cargo.removeFromParent();brake.removeFromParent();
    local.add(body);
    assets.cart={...await exportNode(body),mountedSource:ancestry(cart),initialVisible:cart.visible};
  }finally{host.mounted.dispose();}

  const facilities=createTownD2R30SummitFacilities({includeHut:false,includeRouteProps:false,includeGeology:false,includeFlight:true});
  try{
    const reports=facilities.reports();
    const target=facilities.group.getObjectByName('summit-glide-practice-landing-target');
    const receipt=reports.find(r=>r.id==='glide-target');
    if(!!receipt!==!!target)throw Error('Glide target/node mismatch');
    if(target)assets.glide={...await exportNode(target),mountedSource:ancestry(target)};
    return {assets,glideSurvey:{
      owner:'createTownD2R30SummitFacilities',nativeField:'sampleTownD2R30Height',arrivalHeight:347,
      windGround:reports.find(r=>r.id==='wind-ground')??null,neutralTrace:traceD2Survey(reports.find(r=>r.id==='wind-ground')),mounted:!!target,target:receipt??null,
      productionApproval:false,reason:target?'surveyed-practice-visual':'native facility returned no surveyed practice target'
    }};
  }finally{facilities.dispose();}
}
