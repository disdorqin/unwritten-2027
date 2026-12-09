/** Capture actual old-side geometry for the three fixed source apertures.
 * No live scene mutation. The existing reviewed new-side jamb owns the
 * fragments of the removed instances. Output is a scoped review, not a grant. */
import {Group,Mesh,InstancedMesh,Matrix4,Vector3,Box3,BufferGeometry,Float32BufferAttribute,Material,Color} from 'three';
import {GLTFExporter} from 'three/addons/exporters/GLTFExporter.js';
import {createSecondMineScene} from '../../voxel-tavern/town-blockout/underground-second-mine';
import {createTownC2R30DeepBridge} from '../../voxel-tavern/town-blockout/town-c2-r30-deep-bridge';
import {r30DeepFrames} from '../../voxel-tavern/town-blockout/town-c-r30-deep-layer-contract';
type P=[number,number,number];type Bounds={min:P;max:P};type Selector={meshName:string;meshIndex:number;instanceId:number|null;matrix:number[];triangleSha256:string;sourceId:string|null};
type Job={id:'river'|'city'|'palace';region:Bounds;frame:{rotation:number[][];translation:P};selectors:Selector[];solidIds:string[]};
const sha=async(s:string)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))),x=>x.toString(16).padStart(2,'0')).join('');
const check=(q:unknown,m:string)=>{if(!q)throw Error(m)};
const overlap=(b:Bounds,r:Bounds)=>b.min.every((v,i)=>v<=r.max[i]+1e-6&&b.max[i]>=r.min[i]-1e-6);
async function captureDeepAperture(job:Job){
 const mine=job.id==='river'||job.id==='city'?createSecondMineScene():undefined;
 const bridge=job.id==='river'?undefined:createTownC2R30DeepBridge({secondMine:mine,readVaultOpen:()=>false});
 const scene=job.id==='river'?mine!:bridge!.mountLayer(job.id==='city'?'minus165':'minus190',job.id==='city'?r30DeepFrames.minus165:r30DeepFrames.minus190)!;
 const {rotation:r,translation:o}=job.frame;
 const frame=new Matrix4().set(r[0][0],0,-r[0][1],o[0],0,1,0,o[2],-r[1][0],0,r[1][1],-o[1],0,0,0,1);
 const toWorld=([e,n,h]:P):P=>[r[0][0]*e+r[0][1]*n+o[0],r[1][0]*e+r[1][1]*n+o[1],h+o[2]];
 const rootClosed=new Group(),rootOpen=new Group();rootClosed.name='old-'+job.id+'-closed-review';rootOpen.name='old-'+job.id+'-open-review';
 const floor={vertices:[] as P[],triangles:[] as P[]},closedWall={vertices:[] as P[],triangles:[] as P[]},openWall={vertices:[] as P[],triangles:[] as P[]};
 const add=(mesh:typeof floor,tri:P[])=>{const i=mesh.vertices.length;mesh.vertices.push(...tri.map(toWorld));mesh.triangles.push([i,i+1,i+2])};
 const materials=new Set<Material>(),geometries=new Set<BufferGeometry>(),match:Selector[]=[];
 const targets=new Map(job.selectors.map(s=>[s.meshIndex+':'+s.instanceId,s]));
 let meshIndex=0,kept=0,retainedTriangles=0,removedTriangles=0;
 const probes=job.id==='river'?[[54,140],[54.4,140],[54.7,140],[55,140]]:job.id==='city'?[[76.5,29.35],[76.5,29.8],[76.5,30.1]]:[[13.65,87]];
 const probeHits=probes.map(p=>({p,hits:[] as unknown[]}));
 try{
  scene.group.updateMatrixWorld(true);const meshes:Mesh[]=[];scene.group.traverseVisible(o=>{if((o as Mesh).isMesh)meshes.push(o as Mesh)});
  for(const mesh of meshes){
   const mi=meshIndex++,pos=mesh.geometry.getAttribute('position'),idx=mesh.geometry.index;if(!pos)continue;
   const inst=mesh as InstancedMesh,count=inst.isInstancedMesh?inst.count:1;
   if(!mesh.geometry.boundingBox)mesh.geometry.computeBoundingBox();
   for(let i=0;i<count;i++){
    const m=mesh.matrixWorld.clone();if(inst.isInstancedMesh){const a=new Matrix4();inst.getMatrixAt(i,a);m.multiply(a)}
    const b=mesh.geometry.boundingBox!.clone().applyMatrix4(m),bounds:Bounds={min:[b.min.x,-b.max.z,b.min.y],max:[b.max.x,-b.min.z,b.max.y]};
    const selected=targets.get(mi+':'+(inst.isInstancedMesh?i:null));if(!selected&&!overlap(bounds,job.region))continue;
    const pts:P[]=[];for(let k=0;k<pos.count;k++){const p=new Vector3().fromBufferAttribute(pos,k).applyMatrix4(m);pts.push([p.x,-p.z,p.y])}
    const tris:P[][]=[],inds:number[]=[];
    for(let k=0;k<(idx?.count??pos.count);k+=3){
     const ids=[0,1,2].map(j=>idx?idx.getX(k+j):k+j),ps=ids.map(j=>pts[j]);
     const bb:Bounds={min:[0,1,2].map(j=>Math.min(...ps.map(p=>p[j]))) as P,max:[0,1,2].map(j=>Math.max(...ps.map(p=>p[j]))) as P};
     if(selected||overlap(bb,job.region)){tris.push(ps);inds.push(...ids)}
    }
    if(selected){check(mesh.name===selected.meshName&&m.toArray().every((v,k)=>v===selected.matrix[k])&&tris.length===12,'source selector matrix mismatch '+selected.sourceId);check(await sha(JSON.stringify(tris))===selected.triangleSha256,'source triangle hash mismatch '+selected.sourceId);match.push(selected);if(selected.sourceId!==null)removedTriangles+=tris.length}
    if(!inds.length)continue;
    const g=new BufferGeometry();
    for(const name of Object.keys(mesh.geometry.attributes)){
     const a=mesh.geometry.getAttribute(name);if(name==='skinIndex'||name==='skinWeight')throw Error('unsupported old animated mesh');
     const data:number[]=[];for(const k of inds)for(let j=0;j<a.itemSize;j++)data.push(a.getComponent(k,j));g.setAttribute(name,new Float32BufferAttribute(data,a.itemSize));
    }
    geometries.add(g);
    const orig=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    check(!Array.isArray(mesh.material)||mesh.material.length===1,'multi-material old mesh unsupported '+mesh.name);
    const mat=orig.clone();materials.add(mat);
    if(inst.isInstancedMesh&&inst.instanceColor&&'color' in mat){const color=new Color();inst.getColorAt(i,color);(mat as Material&{color:Color}).color.multiply(color)}
    const node=new Mesh(g,mat);node.name='old-'+mi+'-'+i;node.matrixAutoUpdate=false;node.matrix.copy(frame).multiply(m);rootClosed.add(node);const removed=!!selected&&selected.sourceId!==null;if(!removed){rootOpen.add(node.clone());kept++;retainedTriangles+=tris.length}
    const level=job.id==='palace'?-2.4:0;
    for(const ps of tris){
     for(const hit of probeHits){
      const [e,n]=hit.p,[a,b,c]=ps,d=(b[1]-c[1])*(a[0]-c[0])+(c[0]-b[0])*(a[1]-c[1]);
      if(Math.abs(d)<1e-9)continue;
      const u=((b[1]-c[1])*(e-c[0])+(c[0]-b[0])*(n-c[1]))/d,v=((c[1]-a[1])*(e-c[0])+(a[0]-c[0])*(n-c[1]))/d,w=1-u-v;
      if(Math.min(u,v,w)>=-1e-6)hit.hits.push({mesh:mesh.name,mi,i,h:u*a[2]+v*b[2]+w*c[2],selected:!!selected});
     }
     const lo=Math.min(...ps.map(p=>p[2])),hi=Math.max(...ps.map(p=>p[2]));
     // The city null-source selector is the original entire base slab,
     // not one of the six approved wall owners. Keep it in both variants.
     const riverDeck=job.id==='river'&&mesh.name==='town-c2-r30-enclosure/single-static-batch'&&Math.abs(bounds.max[2]+.02)<1e-6&&Math.abs(bounds.min[2]+.32)<1e-6;
     const riverGravel=job.id==='river'&&mi===41&&Math.abs(bounds.min[2])<1e-6&&Math.abs(bounds.max[2]-.044)<1e-6&&Math.abs(bounds.max[0]-bounds.min[0]-5.8)<1e-5&&Math.abs(bounds.max[1]-bounds.min[1]-1.45)<1e-5;
     const floorLevel=riverDeck?-.02:level;
     if(!removed&&!riverGravel&&Math.abs(lo-floorLevel)<.002&&Math.abs(hi-floorLevel)<.002){add(floor,ps);continue}
     // Original gravel boxes are non-solid visual dressing (source box
     // call has no solid flag). Retain V, not invented capsule obstacles.
     if(riverGravel||removed&&!job.solidIds.includes(selected!.sourceId!))continue;
     if(hi>level+.025&&lo<level+1.775){add(closedWall,ps);if(!removed)add(openWall,ps)}
    }
   }
  }
  check(match.length===job.selectors.length&&floor.triangles.length&&openWall.triangles.length,'incomplete original local closure '+JSON.stringify({match:match.length,floor:floor.triangles.length,wall:openWall.triangles.length}));
  const outputs=[];
  for(const [mode,root] of [['closed',rootClosed],['open',rootOpen]] as const){
   root.updateMatrixWorld(true);const glb=await new GLTFExporter().parseAsync(root,{binary:true,onlyVisible:false}) as ArrayBuffer;
   const bytes=new Uint8Array(glb);let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
   outputs.push({mode,base64:btoa(binary),nodes:root.children.length});
  }
  return {outputs,floor,closedWall,openWall,matched:match.map(s=>s.sourceId).sort(),kept,retainedTriangles,removedTriangles,probeHits};
 }finally{for(const m of materials)m.dispose();for(const g of geometries)g.dispose();bridge?.dispose();mine?.dispose()}
}
Object.assign(window,{captureDeepAperture});
