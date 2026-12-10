import {beginTriangleSurfaceProvider,type SupportSurfaceProvider} from '../physics/support.ts';
import {originalTurnoutPins} from './original-crater-turnout.ts';

/** The actual rendered ballast top is the walkable bed, never its bounding box.
 * Advance once per host budget step; publish the returned provider only at completion.
 * Cancellation before completion cannot leak a partially walkable railway. */
export async function* prepareTurnoutBed(bytes:Uint8Array):AsyncGenerator<void,SupportSurfaceProvider>{
  if(bytes.byteLength!==1320556)throw Error('unexpected original turnout size');
  const buffer=bytes.slice().buffer;
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),n=>n.toString(16).padStart(2,'0')).join('');
  if(digest!==originalTurnoutPins.glb)throw Error('original turnout bytes mismatch');
  const view=new DataView(buffer), jsonLength=view.getUint32(12,true);
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,jsonLength)));
  const name='original-shared-turnout-ballast',node=doc.nodes.find((n:{name?:string})=>n.name===name);
  const prim=doc.meshes[node.mesh].primitives[0], access=doc.accessors[prim.attributes.POSITION],bv=doc.bufferViews[access.bufferView];
  if(node.matrix||node.rotation||node.translation||node.scale||prim.indices!==undefined||access.sparse||
      access.type!=='VEC3'||access.componentType!==5126||access.count!==5580||bv.buffer!==0)throw Error('original ballast format changed');
  const base=28+jsonLength+(bv.byteOffset??0)+(access.byteOffset??0),stride=bv.byteStride??12;
  type V=[number,number,number];const vertices:V[]=[],triangles:V[]=[];
  function vertex(i:number):V{const p=base+i*stride;return [view.getFloat32(p,true),-view.getFloat32(p+8,true),view.getFloat32(p+4,true)];}
  for(let i=0;i<access.count;i+=3){
    if(i%576===0)yield;
    const a=vertex(i),b=vertex(i+1),c=vertex(i+2);
    if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])<=1e-5)continue;
    const k=vertices.length;vertices.push(a,b,c);triangles.push([k,k+1,k+2]);
  }
  if(triangles.length!==464)throw Error('unexpected original turnout walkable faces');
  const build=beginTriangleSurfaceProvider({id:'original-turnout:ballast-top',domainId:'town',vertices,triangles});
  while(build.remaining){build.step(64);yield;}
  return build.finish();
}
