import * as THREE from 'three';
import screen from '../../../../../assets-source/goal-world/alien-world/kenney-space-station/computer-screen.json';
import wide from '../../../../../assets-source/goal-world/alien-world/kenney-space-station/computer-wide.json';
import system from '../../../../../assets-source/goal-world/alien-world/kenney-space-station/computer-system.json';
import container from '../../../../../assets-source/goal-world/alien-world/kenney-space-station/container.json';
import atlas from '../../../../../assets-source/goal-world/alien-world/kenney-space-station/atlas.json';

const sources={screen,wide,system,container};
type Kind=keyof typeof sources;
type Source={
 accessors:readonly {bufferView:number;componentType:number;count:number;byteOffset?:number}[];
 bufferViews:readonly {byteOffset?:number;byteStride?:number}[];
 primitive:{attributes:{POSITION:number;NORMAL:number;TEXCOORD_0:number};indices:number};
 bin:string;
};
const unpack=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
function buildGeometry(source:Source){
 const bytes=unpack(source.bin),g=new THREE.BufferGeometry();
 function attribute(i:number,size:number){
  const a=source.accessors[i]!,b=source.bufferViews[a.bufferView]!;
  if(a.componentType!==5126||(b.byteStride??size*4)!==size*4)throw Error('unsupported Kenney accessor');
  return new THREE.BufferAttribute(new Float32Array(bytes.buffer,(b.byteOffset??0)+(a.byteOffset??0),a.count*size).slice(),size);
 }
 const p=source.primitive;
 g.setAttribute('position',attribute(p.attributes.POSITION,3));g.setAttribute('normal',attribute(p.attributes.NORMAL,3));g.setAttribute('uv',attribute(p.attributes.TEXCOORD_0,2));
 const a=source.accessors[p.indices]!,b=source.bufferViews[a.bufferView]!,at=(b.byteOffset??0)+(a.byteOffset??0);
 if(![5121,5123,5125].includes(a.componentType))throw Error('unsupported Kenney index');
 const idx=a.componentType===5125?new Uint32Array(bytes.buffer,at,a.count):a.componentType===5123?new Uint16Array(bytes.buffer,at,a.count):new Uint8Array(bytes.buffer,at,a.count);
 g.setIndex(new THREE.BufferAttribute(idx.slice(),1));g.computeBoundingBox();
 const bounds=g.boundingBox!,centre=bounds.getCenter(new THREE.Vector3());
 g.translate(-centre.x,-bounds.min.y,-centre.z);g.computeBoundingBox();g.computeBoundingSphere();
 return g;
}
function texture(){
 const data=unpack(atlas.rle),view=new DataView(data.buffer),pixels=new Uint8Array(atlas.size*atlas.size*4);
 let at=0;for(let i=0;i<data.length;i+=6){const count=view.getUint16(i,true);for(let j=0;j<count;j++){pixels.set(data.subarray(i+2,i+6),at);at+=4}}
 if(at!==pixels.length)throw Error('invalid Kenney station atlas');
 const t=new THREE.DataTexture(pixels,atlas.size,atlas.size,THREE.RGBAFormat);t.name='Kenney Space Station Kit 1.0 original atlas';t.colorSpace=THREE.SRGBColorSpace;t.magFilter=t.minFilter=THREE.NearestFilter;t.flipY=false;t.needsUpdate=true;return t;
}
/** POI-local ownership. All geometries, original atlas and materials are
 * disposed by the owning POI's deduplicated resource lifecycle.
 * Never change the frozen support, task or collision owner. */
export function createKenneyStationKit(parent:THREE.Group,domainId:string,tint=0xe2d9ce){
 const map=texture(),material=new THREE.MeshStandardMaterial({map,color:tint,roughness:.82,metalness:.1});
 const cache=new Map<Kind,THREE.BufferGeometry>();
 function place(kind:Kind,name:string,position:readonly [number,number,number],max:readonly [number,number,number],yaw=0){
  let g=cache.get(kind);if(!g){g=buildGeometry(sources[kind]);cache.set(kind,g)}
  const dim=g.boundingBox!.getSize(new THREE.Vector3()),factor=Math.min(max[0]/dim.x,max[1]/dim.y,max[2]/dim.z);
  const mesh=new THREE.Mesh(g,material);mesh.name=name;mesh.position.set(...position);mesh.scale.setScalar(factor);mesh.rotation.y=yaw;mesh.castShadow=true;mesh.receiveShadow=true;
  mesh.userData={owner:'goal-a',assetId:'goal-a/'+domainId+'/'+name,partId:name,domainId,spaceId:parent.name,prototypeId:'kenney-space-station-1.0/'+kind,geometryRev:'original-gltf-1.0',materialRev:'original-atlas-512',transformRev:'uniform-fit-r1',renderClass:'S1',sourceResource:'https://kenney.nl/assets/space-station-kit',sourceLicense:'CC0',resourceOwner:parent.name,supportOwner:'existing-solid-table',collisionOwner:'existing-POI',coverageRequired:true};
  parent.add(mesh);const b=new THREE.Box3().setFromObject(mesh);mesh.userData.bounds={min:b.min.toArray(),max:b.max.toArray()};return mesh;
 }
 return {place};
}
