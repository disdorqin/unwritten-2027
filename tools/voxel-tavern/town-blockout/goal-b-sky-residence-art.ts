import {Box3,BoxGeometry,Group,Mesh,MeshStandardMaterial,Vector3} from 'three';
import {createSkyCitySurfaceGrain} from './sky-city-surface-grain';
import type {GardenArtKit,GardenArtName} from './goal-b-garden-art-kit';

/** Independent facade components for the existing closed East-1 residence.
 * Fit into the frozen wall/door envelope; no new doorway or collision owner.
 * The host may attach these parts only after the art sample is accepted. */
export function buildSkyResidenceArt(kit:GardenArtKit,x=30,z=27){
 const group=new Group();group.name='sky-residence-east1-art-sample';
 group.userData={authority:false,visualOnly:true,collisionOwner:'existing residence wall and closed door'};
 const roots:Group[]=[];
 const place=(name:GardenArtName,label:string,c:readonly [number,number,number],s:readonly [number,number,number],yaw=0,uniform=false)=>{
  const source=kit.models.get(name);if(!source)throw Error('Missing art component '+name);
  const pivot=new Group(),scaled=new Group(),rotated=new Group();
  rotated.rotation.y=yaw;rotated.add(source.clone(true));rotated.updateMatrixWorld(true);
  const b=new Box3().setFromObject(rotated),size=b.getSize(new Vector3()),center=b.getCenter(new Vector3());
  const scale=s.map((v,i)=>v/Math.max(size.getComponent(i),.0001));
  if(uniform)scaled.scale.setScalar(Math.min(...scale));else scaled.scale.set(scale[0]!,scale[1]!,scale[2]!);
  rotated.position.copy(center).negate();scaled.add(rotated);pivot.add(scaled);pivot.position.set(...c);pivot.name=label;
  pivot.userData={source:'quaternius-cc0',model:name,visualOnly:true};group.add(pivot);roots.push(pivot);
 };
 // The original door's solid closed plane remains. A shallow original stone
 // arch/wood panel assembly occupies only the existing threshold's facade.
 // Fill the original rectangular closed aperture behind the rounded arch.
 // Otherwise the visual corners would show sky through the still-solid door.
 const grain=createSkyCitySurfaceGrain();
 const backingGeometry=new BoxGeometry(2.02,2.65,.04);
 const backingMaterial=new MeshStandardMaterial({color:'#99917d',map:grain,roughness:.94});
 const backing=new Mesh(backingGeometry,backingMaterial);
 backing.name='east1-closed-aperture-stone-backing';backing.position.set(x,1.325,z+3.045);
 backing.userData={visualOnly:true,collisionOwner:'original closed door'};
 group.add(backing);
 place('Door_Round','east1-carved-arch-door',[x,1.37,z+3.17],[2.00,2.60,.20],0);
 // Windows sit flush on the existing opaque front wall, never open a hole.
 for(const s of [-1,1]){
  place('Window_4','east1-carved-window-'+s,[x+s*2.20,2.00,z+3.23],[1.18,1.14,.14]);
  // Existing wall skirting owns the footprint; irregular moss-rock surfaces
  // are fitted as shallow stone facing, not added ground obstacles.
  for(let k=0;k<3;k++)place('Rock_Moss_4','east1-foundation-moss-'+s+'-'+k,
   [x+s*(1.62+k*.65),.27,z+3.11],[.61,.47,.16],s*(k*.9+.4));
 }
 let disposed=false;
 return {group,roots,dispose(){if(disposed)return;disposed=true;backingGeometry.dispose();backingMaterial.dispose();grain.dispose();group.removeFromParent();group.clear();}};
}
