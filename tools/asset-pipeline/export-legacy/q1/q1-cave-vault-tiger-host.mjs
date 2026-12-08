import { Group, Mesh } from 'three';
import { exportNode } from './q1-builder-geometry-host.mjs';
import { createTerrainGrid,worldBounds } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { mountWestCraterRoad } from '../../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import { mountUndergroundDomainHost } from '../../../voxel-tavern/town-blockout/underground-domain-host.ts';
import { r30DeepWorldFeet } from '../../../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract.ts';
import { createTownAR30DeepRoomPort } from '../../../voxel-tavern/town-blockout/town-a-r30-deep-room-port.ts';
import { defaultPresenceWorldDomains,validatePresenceWorldDomains } from '../../../../src/presence/world-domain-registry.ts';
import { createUndergroundWaterState } from '../../../../src/presence/underground-water-state.ts';
import { isMirrorLakeIce } from '../../../../src/shared/mirror-lake.ts';
import { createMirrorLakeSculptureIsland,mirrorTigerCircle,mirrorTigerStand } from '../../../voxel-tavern/town-blockout/mirror-lake-sculpture-island.ts';

async function wallTemplates(underground,root) {
  let status=underground.caveDetails();
  const deadline=performance.now()+10000;
  while(status.mountedLayers.length !== status.registeredLayers.length || !status.mountedLayers.length){
    if(performance.now()>deadline)throw Error('Cave assets did not mount: '+JSON.stringify(status));
    await new Promise(resolve=>setTimeout(resolve,25));status=underground.caveDetails();
  }
  const patches=[];
  root.traverse(n=>{if(n.userData.resourceOwner==='goal-a-cave-detail-host' && n.userData.supportId==='surveyed-wall-face')patches.push(n);});
  if(!patches.length)throw Error('No actual surveyed wall reliefs');
  const assets={},placements=[];
  for(const patch of patches) {
    if(patch.userData.collision!==false || patch.userData.interaction!==false)throw Error('Wall relief semantics changed');
    patch.updateWorldMatrix(true,true);
    const template=patch.clone(true);
    template.name='q1-surveyed-wall-relief';
    template.position.set(0,0,0);template.rotation.set(0,0,0);template.scale.set(1,1,1);
    const local=new Group();local.add(template);
    const exported=await exportNode(template);
    let prototype=Object.keys(assets).find(id=>assets[id].data===exported.data);
    if(!prototype){
      prototype='cave-wall-relief-'+(Object.keys(assets).length+1);
      assets[prototype]=exported;
    }
    placements.push({prototype,domainId:patch.userData.domainId,spaceId:patch.userData.spaceId,
      nodeName:patch.name,parentName:patch.parent.name,localMatrix:patch.matrix.toArray(),worldMatrix:patch.matrixWorld.toArray()});
  }
  return {assets,placements,status};
}

export async function caveVaultTiger() {
  const grid=createTerrainGrid();
  const road=mountWestCraterRoad(worldBounds.depth,n=>grid.groundHeightAt(0,n));
  const parent=new Group();parent.name='underground-domain-host';
  const domains=validatePresenceWorldDomains(defaultPresenceWorldDomains);
  const water=createUndergroundWaterState({dawnEpoch:0,now:()=>0});
  let open=false, sampledFoot;
  const host=mountUndergroundDomainHost({parent,road,readAcceptedDomainFoot:()=>sampledFoot,waterBridge:{readWaterSnapshot:water.tonight},
    deepRooms:{...createTownAR30DeepRoomPort(),readVaultOpen:()=>open},
    crystalBridge:{acceptsFrame(frame,room){
      const d=domains.get(frame.domainId);
      return frame.domainId==='underground/crystal' && d?.origin && Math.hypot(d.origin.east-room.origin.east,
        d.origin.north-room.origin.north,d.origin.height-room.origin.height)<.001 &&
        d.width===room.bounds.width && d.depth===room.bounds.depth && d.height===room.bounds.height;},
      readGateStage:()=> 'closed'}});
  if(host.kind!=='ready')throw Error('Mine registration: '+host.kind);
  try {
    host.mounted.sync();
    const {assets,placements,status}=await wallTemplates(host,parent);
    const entry=r30DeepWorldFeet.minus190.entry;
    if(!host.deepAssembly.supportsArrival('underground/palace',entry))throw Error('Palace entry failed terrain preflight');
    sampledFoot={domainId:'underground/palace',...entry};
    host.mounted.sync();
    if(host.deepAssembly.activeDomain()!=='underground/palace')throw Error('Palace preview did not select supported room');
    const palace=host.deepAssembly.mountedLayerRoot('minus190');
    if(!palace)throw Error('Palace did not register its original room');
    const blind=palace.getObjectByName('palace-vault-blind-backing');
    const vault=palace.getObjectByName('r30-vault-interior');
    if(!blind || !vault)throw Error('Vault source missed its closed or open presentation');
    function readVault(){return {blindVisible:blind.visible,interiorVisible:vault.visible,socket:host.deepAssembly.navigationCoreSocket()??null};}
    const closed=readVault();
    if(!closed.blindVisible || closed.interiorVisible || closed.socket)throw Error('Closed portal leaked its interior');
    assets['vault-blind-closed']=await exportNode(blind);
    open=true;host.mounted.sync();
    const opened=readVault();
    if(opened.blindVisible || !opened.interiorVisible || !opened.socket)throw Error('Open chamber output: '+JSON.stringify(opened));
    assets['vault-interior-open']=await exportNode(vault);
    open=false;host.mounted.sync();
    const reclosed=readVault();
    if(!reclosed.blindVisible || reclosed.interiorVisible || reclosed.socket)throw Error('Vault failed to reclose');

    const island=createMirrorLakeSculptureIsland((e,n)=>isMirrorLakeIce(e,n)?grid.heightAt(e,n):undefined);
    if(!island)throw Error('Sculpture island failed strict ice-height check');
    try {
      const standSupported=island.onWalkingSurface(mirrorTigerStand.east,mirrorTigerStand.north,mirrorTigerStand.height);
      if(!standSupported)throw Error('Tiger stand has no authored ice floor');
      const name='mirror-tiger-visual-cue';
      const floorCount=island.group.userData.floors.length,colliderCount=island.group.userData.colliders.length;
      if(island.group.getObjectByName(name))throw Error('Idle tiger cue allocated unexpectedly');
      island.updateTigerCue('ring-glow',0);
      const cue=island.group.getObjectByName(name);
      if(!cue?.isInstancedMesh || cue.count!==2)throw Error('Missing tiger cue prototype');
      const template=new Mesh(cue.geometry,cue.material);template.name='mirror-tiger-cue-instance';
      const local=new Group();local.add(template);
      assets['mirror-tiger-cue-instance']=await exportNode(template);
      island.updateTigerCue('none',0);
      if(cue.visible || floorCount!==island.group.userData.floors.length || colliderCount!==island.group.userData.colliders.length)throw Error('Cue changed physical island');
      return {assets,cave:{status,placements},vault:{isolatedPreflightFoot:sampledFoot,closed,opened,reclosed},tiger:{circle:mirrorTigerCircle,stand:mirrorTigerStand,standSupported,
        root:island.group.name,existingFloorCount:floorCount,existingColliderCount:colliderCount,initialInstances:0,shownInstances:2}};
    }finally{island.dispose();}
  }finally{host.mounted.dispose();}
}
