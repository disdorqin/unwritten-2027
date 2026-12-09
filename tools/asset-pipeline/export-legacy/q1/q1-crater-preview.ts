import {AmbientLight, Color, DirectionalLight, Float32BufferAttribute, Group, PerspectiveCamera, Scene, WebGLRenderer} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

type Manifest = {
  frame: { sourceWorldAnchor: { east: number; north: number; rimHeight: number; yaw: number } };
  chunks: { chunkId: string; lods: { level: number; uri: string }[] }[];
  lip: { east: number; north: number; height: number };
  dynamics: { workstations: { id: string; center: { east: number; north: number; height: number } }[] };
};
/** Detached render of the packaged GLBs themselves (not the source host).
 * Proves the delivered first piece is complete and correctly framed. */
export async function prepareCraterPreview(manifest: Manifest) {
  const scene = new Scene();
  scene.background = new Color('#b1c5dc');
  const ambient = new AmbientLight('#dce8f4', 1.6), sun = new DirectionalLight('#fff0d8', 2.1);
  sun.position.set(-800, 1400, 400); scene.add(ambient, sun);
  const root = new Group();
  const anchor = manifest.frame.sourceWorldAnchor;
  root.position.set(anchor.east, anchor.rimHeight, -anchor.north);
  root.rotation.y = -anchor.yaw;
  scene.add(root);
  const renderer = new WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(1280, 720); renderer.setPixelRatio(1);
  document.body.style.margin = '0'; document.body.append(renderer.domElement);
  const camera = new PerspectiveCamera(55, 1280 / 720, .4, 20000);
  const loader = new GLTFLoader();
  let loaded = 0, triangles = 0, meshes = 0;
  for (const chunk of manifest.chunks) {
    const lod = chunk.lods.find((l) => l.level === 0);
    if (!lod) continue;
    const response = await fetch(lod.uri);
    if (!response.ok) throw Error('crater GLB fetch failed ' + lod.uri);
    const buffer = await response.arrayBuffer();
    const gltf = await loader.parseAsync(buffer, '');
    gltf.scene.traverse((node) => {
      if (!node.isMesh) return;
      const geometry = node.geometry, p = geometry.getAttribute('position'), n = geometry.getAttribute('normal');
      // authored ENH (E,N,H) -> Three (X,Y,Z) = (E,H,-N)
      const positions = new Float32Array(p.count * 3), normals = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) {
        positions.set([p.getX(i), p.getZ(i), -p.getY(i)], i * 3);
        normals.set([n.getX(i), n.getZ(i), -n.getY(i)], i * 3);
      }
      geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
      geometry.setAttribute('normal', new Float32BufferAttribute(normals, 3));
      geometry.computeBoundingSphere();
      root.add(node);
      meshes++;
      triangles += (geometry.index?.count ?? p.count) / 3;
    });
    loaded++;
  }
  function render(position: number[], target: number[], night = false) {
    ambient.intensity = night ? .8 : 1.6; sun.intensity = night ? .5 : 2.1;
    scene.background = new Color(night ? '#17263e' : '#b1c5dc');
    camera.position.set(position[0], position[2], -position[1]);
    camera.lookAt(target[0], target[2], -target[1]);
    camera.updateMatrixWorld();
    renderer.render(scene, camera);
    return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, loaded, meshes, trianglesLoaded: Math.round(triangles), night };
  }
  return { render, dispose() { renderer.dispose(); renderer.domElement.remove(); } };
}
