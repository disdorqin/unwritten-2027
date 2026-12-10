import {BufferAttribute,Mesh,type Raycaster,type Intersection} from 'three';
/** Run the unmodified donor's synchronous winch check. Only its five identical
 * downward rock rays may reuse hits. Body, terrain, handle, night and identity
 * checks still run every time; other raycasts always go through the original. */
export function cacheMountedWinchRays<T>(surface:unknown,check:(f:T)=>boolean):(f:T)=>boolean{
 if(!(surface instanceof Mesh)||'isSkinnedMesh' in surface||'isInstancedMesh' in surface)return check;
 const mesh=surface,src=mesh.raycast;if(src!==Mesh.prototype.raycast)return check;
 let signature:unknown[]=[],hits=new Map<string,Intersection[]>(),active=false;
 function cast(ray:Raycaster,out:Intersection[]){
  const o=ray.ray.origin,v=ray.ray.direction;
  if(v.x!==0||v.y!==-1||v.z!==0||ray.near!==0||ray.far!==2)return src.call(mesh,ray,out);
  const key=o.x+','+o.y+','+o.z;let row=hits.get(key);
  if(!row){row=[];src.call(mesh,ray,row);if(hits.size>=10)hits.delete(hits.keys().next().value!);hits.set(key,row);}
  // Reused solely inside this original caller, which only reads point.y.
  for(const hit of row)out.push(hit);
 }
 return f=>{
  const g=mesh.geometry,p=g.getAttribute('position'),i=g.getIndex(),m=mesh.material;
  if(active||mesh.raycast!==src||Array.isArray(m)||!(p instanceof BufferAttribute)||g.morphAttributes.position?.length)return check(f);
  const next=[g,p,p.version,i,i?.version,m,m.side,g.drawRange.start,g.drawRange.count,...mesh.matrixWorld.elements];
  if(next.some((v,k)=>v!==signature[k])){signature=next;hits.clear();}
  const own=Object.hasOwn(mesh,'raycast');active=true;mesh.raycast=cast;
  try{return check(f)}finally{if(own)mesh.raycast=src;else delete (mesh as Partial<Mesh>).raycast;active=false;}
 };
}
