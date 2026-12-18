import {Entity, Mesh, MeshInstance, PRIMITIVE_LINES, StandardMaterial, type Application} from 'playcanvas';
import {originalFrontRopeSegments} from './original-front-rope-data';

/** Visual-only owner for the two original surveyed lines; no support or transport state. */
export function createOriginalFrontRopes(app:Application) {
  const root=new Entity('original-front-survey-ropes');
  const mesh=new Mesh(app.graphicsDevice);
  const material=new StandardMaterial();
  try {
    const {positions,indices}=originalFrontRopeSegments();
    mesh.setPositions(positions);
    mesh.setIndices(indices);
    mesh.update(PRIMITIVE_LINES);
    material.name='original front cable unlit';
    material.useLighting=false;
    material.useSkybox=false;
    material.diffuse.set(0,0,0);
    material.emissive.set(0x41/255,0x4e/255,0x58/255);
    material.update();
    root.addComponent('render',{meshInstances:[new MeshInstance(mesh,material,root)],
      castShadows:false,receiveShadows:false});
    root.enabled=false;
    app.root.addChild(root);
  } catch (err) {
    root.destroy();mesh.destroy();material.destroy();
    throw err;
  }
  let disposed=false;
  return {
    setVisible(visible:boolean){if(!disposed)root.enabled=visible;},
    destroy(){if(disposed)return;disposed=true;root.destroy();mesh.destroy();material.destroy();},
  };
}
