import {Group,InstancedMesh,Matrix4,Vector3,Color,MeshStandardMaterial,MeshLambertMaterial} from 'three';
import {createStaticFootIndex} from './town-c-static-foot-index.js';
import {createWarriorCityShell} from './underground-warrior-city-shell.js';
import {mountWarriorStoneDistrict} from './underground-warrior-stone-district.js';
import {createWarriorForgeHall,warriorForgeHallSite} from './underground-warrior-forge-hall.js';
import {createWarriorSquare} from './underground-warrior-square.js';
import {mountWarriorCa01ArchSample} from './underground-warrior-ca01-arch-sample.js';
import {mountWarriorCa02MarketProps} from './underground-warrior-ca02-market-props.js';
import {createWarriorForgePractice} from './town-c-r30-forge-practice.js';
/** Offline candidate assembly, not a production registration or authority port.
 * Reuses existing canonical assets, at their actual relative ENY positions. */
export function createWarriorCityCandidate(){
 const group=new Group();group.name='u10-local-full-city-review';
 const shell=createWarriorCityShell();group.add(shell.group);
 const district=mountWarriorStoneDistrict({
   parent:group,site:{domainId:'review-only/u10-full-city',east:0,north:0,height:0,yaw:0},
   supportsDistrict:()=>true,supportsFoot:()=>true,acceptsSolidWorldBox:()=>true,
   readViewer:()=>undefined,canUse:()=>false,readActionRevision:()=>undefined,nextActionRequestId:()=>undefined,
   dispatch:()=>{},readLightBudget:()=>0,
 });
 if(district.kind!=='ready'){shell.dispose();throw Error('existing city district '+district.kind)}
 const forge=createWarriorForgeHall({...warriorForgeHallSite,height:0});group.add(forge.group);
 const forgePractice=createWarriorForgePractice(forge.group);
 const square=createWarriorSquare();square.group.position.y+=165;group.add(square.group);
 const squareBoxes=square.colliders.map(b=>({min:[b.min[0],b.min[1]+165,b.min[2]],max:[b.max[0],b.max[1]+165,b.max[2]]}));
 const existing=[...district.colliders,...forge.colliders,...squareBoxes],baseIndex=createStaticFootIndex(existing);
 // Actual empty, supported street cells only. Existing city floor and
 // C2 doorway/house footprints remain the authority; new arch masonry
 // enters the same collision index as all existing static props.
 const ca01Arch=mountWarriorCa01ArchSample(group,(e,n,h)=>{
   const q=shell.passageLocal(e,n,.045,h);
   return !!q&&Math.abs(q.floor)<.001&&!baseIndex.blocks(e,n,q.floor,.045,h);
 });
 const ca01Index=createStaticFootIndex([...existing,...ca01Arch.colliders]);
 const ca02MarketProps=mountWarriorCa02MarketProps(group,(e,n,r)=>{
   return shell.canStand(e,n,0,r)&&!ca01Index.blocks(e,n,0,r);
 });
 const colliders=[...existing,...ca01Arch.colliders,...(ca02MarketProps.kind==='ready'?ca02MarketProps.colliders:[])];
 const collisionIndex=createStaticFootIndex(colliders);
 function canStand(e:number,n:number,y=0,r=.27){
   if(!shell.canStand(e,n,y,r))return false;
   return !collisionIndex.blocks(e,n,y,r);
 }
 // Split legacy all-city material batches without altering the canonical
 // district builder, station authority, matrices, material or colliders.
 const spatialChunks:InstancedMesh[]=[];
 const simpleMaterials=new Map<MeshStandardMaterial,MeshLambertMaterial>();
 // Only static diffuse high-roughness stone/wood batches use the cheaper
 // diffuse lighting. Preserve source texture, color, emissive and colliders.
 // Actual metallic and transparent batches keep their original shader.
 function cheapMaterial(m:MeshStandardMaterial){
   if(m.metalness>0||m.transparent||m.roughness<.8)return m;
   let cheap=simpleMaterials.get(m);
   if(!cheap){cheap=new MeshLambertMaterial({color:m.color,map:m.map,emissive:m.emissive,
     emissiveIntensity:m.emissiveIntensity,emissiveMap:m.emissiveMap,side:m.side,
     vertexColors:m.vertexColors,flatShading:m.flatShading});simpleMaterials.set(m,cheap);}
   return cheap;
 }
 const transform=new Matrix4(),position=new Vector3(),color=new Color();
 for(const child of [...district.group.children]){
   if(!(child instanceof InstancedMesh))continue;
   const buckets=new Map<number,number[]>();
   for(let i=0;i<child.count;i++){
     child.getMatrixAt(i,transform);position.setFromMatrixPosition(transform);
     const key=Math.floor(position.x/24);const list=buckets.get(key)??[];list.push(i);buckets.set(key,list);
   }
   for(const [key,indices] of buckets){
     const material=child.material instanceof MeshStandardMaterial?cheapMaterial(child.material):child.material;
     const chunk=new InstancedMesh(child.geometry,material,indices.length);
     chunk.name=child.name+'/sector-'+key;
     for(const [i,j] of indices.entries()){
       child.getMatrixAt(j,transform);chunk.setMatrixAt(i,transform);
       if(child.instanceColor){child.getColorAt(j,color);chunk.setColorAt(i,color);}
     }
     chunk.computeBoundingSphere();district.group.add(chunk);spatialChunks.push(chunk);
   }
   child.visible=false;
 }
 let instancedPieces=0;group.traverse(o=>{if(o instanceof InstancedMesh&&o.visible)instancedPieces+=o.count});
 return {group,shell,district,forge,forgePractice,square,ca01Arch,ca02MarketProps,canStand,colliders,instancedPieces,spatialChunks,
   dispose(){group.removeFromParent();for(const chunk of spatialChunks){chunk.removeFromParent();chunk.dispose();}
     for(const material of simpleMaterials.values())material.dispose();
     forgePractice.dispose();if(ca02MarketProps.kind==='ready')ca02MarketProps.dispose();ca01Arch.dispose();square.dispose();forge.dispose();district.dispose();shell.dispose();group.clear();}};
}
