import {IcosahedronGeometry,Matrix4,Vector3,Quaternion} from 'three';
import {createGoalBCloudSeaBody} from './goal-b-cloudsea-body';
/** Reuse the existing three-dimensional cloud sea prototypes in island-local
 * coordinates. This is a visual adaptation, not another weather authority.
 * All cloud tops stay below the walkable island, and no raycast, support or
 * collision is supplied. The full-city model owns and disposes the meshes. */
export function buildSkyCityCloudscape(){
 const body=createGoalBCloudSeaBody({seed:20270102,cellSize:88});
 const group=body.group;
 group.name='sky-city-shared-cloudscape';
 group.userData={visualOnly:true,support:false,collision:false,raycast:false,source:'goal-b-cloudsea-body',authority:false};
 // Canonical cloud sea is 380..560m. Here three strata sit approximately
 // 149..67m below the Y750 island, avoiding the root vault and landing lane.
 group.scale.set(.60,.45,.60);
 group.position.y=-319;
 // The distant southern saddle cascade belongs to its original mountain
 // domain, not this island. Keep it invisible and owned for disposal.
 body.cascade.visible=false;
 // Reuse cluster transforms and round out the local prototype.
 const old=body.cascade.geometry,geometry=new IcosahedronGeometry(1,1);
 const matrix=new Matrix4(),position=new Vector3(),rotation=new Quaternion(),scale=new Vector3();
 body.cascade.geometry=geometry as typeof old;
 for(const {mesh,id} of body.strata){
  mesh.geometry=geometry as typeof old;mesh.material.flatShading=false;
  for(let i=0;i<mesh.count;i++){
   mesh.getMatrixAt(i,matrix);matrix.decompose(position,rotation,scale);
   scale.x*=1.40;scale.z*=1.40;
   // Deeper cumulus lobes, with a hard upper visual envelope below Y-38.
   scale.y=Math.min(scale.y*4.3,(-38-group.position.y)/group.scale.y-position.y);
   mesh.setMatrixAt(i,matrix.compose(position,rotation,scale));
  }
  mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere();
  mesh.name='sky-city-cloud-'+id;
  mesh.material.emissive.set('#93a7b3');
  mesh.material.emissiveIntensity=.24;
  mesh.material.opacity=id==='sea'?.97:id==='surge'?.93:.88;
 }
 old.dispose();
 return {group,puffCount:body.strata.reduce((n,l)=>n+l.puffCount,0)};
}
