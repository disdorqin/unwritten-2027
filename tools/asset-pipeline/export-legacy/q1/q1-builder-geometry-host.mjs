// Browser-only native visual hosts. Exports stay in the Q1 candidate package.
import { Group } from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { ridgeCloudHandoff } from '../../../voxel-tavern/town-blockout/town-d-r30-cloud-terrace.ts';
import { mountStarportAssemblySite } from '../../../voxel-tavern/town-blockout/starport-assembly-site.ts';
import { starportAssemblyParts } from '../../../../src/shared/starport-assembly.ts';
import { createTerrainGrid, worldBounds } from '../../../voxel-tavern/town-blockout/terrain.ts';
import { mountWestCraterRoad } from '../../../voxel-tavern/town-blockout/town-za22-crater-road.ts';
import { mountUndergroundDomainHost } from '../../../voxel-tavern/town-blockout/underground-domain-host.ts';

export async function exportNode(root) {
  console.log('Q1 geometry: exporting '+root.name);
  root.updateWorldMatrix(true,true);
  const chain=[];
  for(let n=root;n;n=n.parent) chain.unshift(n.name||n.type);
  const parentMatrix=root.parent.matrixWorld.toArray();
  let meshes=0, hasTexture=false;
  root.traverse(n=>{
    if(!n.isMesh)return;
    meshes++;
    const materials=Array.isArray(n.material)?n.material:[n.material];
    hasTexture ||= materials.some(m=>m.map);
  });
  if(!meshes)throw Error('Missing authored mesh in '+chain.join('/'));
  // Keep the real local node transform in the GLB. Apply parentMatrix once at consumption.
  // Only geometries and materials are exported, never gameplay objects in userData.
  const visual=root.clone(true);
  visual.traverse(n=>{n.userData={};});
  const exporter=new GLTFExporter();
  const bytes=await exporter.parseAsync(visual,{binary:true,onlyVisible:true});
  const data=new Uint8Array(bytes);
  let binary='';
  for(let i=0;i<data.length;i+=24576)binary+=String.fromCharCode(...data.subarray(i,i+24576));
  return {data:btoa(binary),chain,parentMatrix,rootMatrix:root.matrix.toArray(),meshes,hasTexture};
}

export async function captureBuilders() {
  const parent=new Group();
  parent.name='world-aligned-starport-candidate';
  const site=mountStarportAssemblySite(parent,ridgeCloudHandoff.assembly);
  const captures={};
  try {
    // The native browser-only sign is an actual Chinese canvas texture.
    if(!site.staging.group.getObjectByName('starport-cooperation-sign-text')?.material.map)throw Error('Missing staging sign');
    site.show({installed:[],ignited:false});
    captures['starport-staging']=await exportNode(site.staging.group);
    captures['starport-rack-empty']=await exportNode(site.group);
    site.show({installed:starportAssemblyParts,ignited:true});
    captures['starport-rack-fitted']=await exportNode(site.group);
  } finally {site.dispose();}

  const grid=createTerrainGrid();
  const road=mountWestCraterRoad(worldBounds.depth,north=>grid.groundHeightAt(0,north));
  const mineParent=new Group();mineParent.name='underground-domain-host';
  const host=mountUndergroundDomainHost({parent:mineParent,road});
  if(host.kind!=='ready')throw Error('Mine registration: '+host.kind);
  try {
    const wreck=mineParent.getObjectByName('r30-fallen-cage-wreck');
    if(!wreck)throw Error('Canonical pool wreck not mounted');
    captures['mine-pool-wreck']=await exportNode(wreck);
  } finally {host.mounted.dispose();}
  return captures;
}
