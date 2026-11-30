import {BufferGeometry,Color,Float32BufferAttribute,Group,Mesh,MeshStandardMaterial,DoubleSide,Vector3} from 'three';

/** A small content-side botanical mesh, not a terrain/foliage engine.
 * Curved broad leaf blades have a raised midrib, tapered outline, lobes and
 * distinct upper/lower folded surfaces. The canopy fits the existing bed.
 * Source: original procedural geometry, inspired by the surveyed sky-27
 * broadleaf silhouettes; no copied external mesh or texture. */
export function buildGardenLeafCanopy(centerX:number,centerZ:number,side:-1|1){
 const positions:number[]=[],colors:number[]=[],indices:number[]=[];
 const palette=['#3c6456','#588477','#72978a','#476e65','#789988'].map(c=>new Color(c));
 const vein=new Color('#8aab8a');
 function vertex(x:number,y:number,z:number,c:Color){positions.push(x,y,z);colors.push(c.r,c.g,c.b);return positions.length/3-1;}
 const leaves=9,segments=10;
 for(let i=0;i<6;i++){
  // Two irregular interleaved rosettes per metre: tall broad foliage behind,
  // lower cupped juvenile foliage in front of the original food crops.
  const baseX=centerX+side*.12,baseZ=centerZ-2.32+i*.88;
  const seed=i*2.399963+side*.69;
  for(let j=0;j<leaves;j++){
   const angle=seed+j*2.399963,ux=Math.cos(angle),uz=Math.sin(angle),vx=-uz,vz=ux;
   const tall=j%3===0,reach=tall?.35:.45+(j%3)*.018,rise=tall?.96:.46+(j%4)*.08;
   const width=tall?.13:.19+(j%3)*.014;
   const tint=palette[(i+j+(side===1?1:0))%palette.length]!;
   const first=positions.length/3;
   for(let k=0;k<=segments;k++){
    const t=k/segments,radial=reach*(.08+.92*t),cy=.74+rise*(Math.sin(t*Math.PI*.76)*.78+t*.22);
    const shape=Math.pow(Math.max(0,Math.sin(Math.PI*t)),.72);
    const lobe=1+.12*Math.sin(k*Math.PI*.84+j*.4);
    const w=width*shape*lobe;
    // Petiole begins at the substrate and the leaf blade widens after t=.1.
    for(let lane=-1;lane<=1;lane++){
     const edge=lane!==0,offset=lane*w;
     const x=baseX+ux*radial+vx*offset,z=baseZ+uz*radial+vz*offset;
     const y=cy-(edge?.052*shape:0);
     vertex(x,y,z,edge?tint.clone().multiplyScalar(.85+(k%3)*.045):tint.clone().lerp(vein,.28*shape));
    }
    if(k<segments){
     const a=first+k*3,b=a+3;
     indices.push(a,b,a+1,a+1,b,b+1,a+1,b+1,a+2,a+2,b+1,b+2);
    }
   }
  }
 }
 const geometry=new BufferGeometry();geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
 geometry.setAttribute('color',new Float32BufferAttribute(colors,3));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingBox();
 const material=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.91,metalness:0});
 const mesh=new Mesh(geometry,material);mesh.name='garden-broadleaf-canopy';mesh.userData={visualOnly:true,collisionOwner:'raised bed',source:'original botanical blade geometry'};
 const group=new Group();group.name='garden-broadleaf-canopy-'+side;group.add(mesh);
 return {group,mesh,leafCount:6*leaves,dispose(){group.removeFromParent();geometry.dispose();material.dispose();group.clear();}};
}
