import {Mesh,type Group,type Material} from 'three';
import type { GLTFLoader as LoaderType } from 'three/addons/loaders/GLTFLoader.js';

const artUrl=new URL('../../../assets-source/goal-world/underground/u36-first-mine-dressing.glb',import.meta.url).href;
const routeNotices='U36_return_route_notices';

/** Decoration only: attach to the real mounted mine root, never to collision,
 * transit, selection raycasts, or the headless authority. No lights/shadows. */
export function mountU36FirstMineDressing(mine:Group,returnReady:boolean){
 let alive=true,root:Group|undefined;
 const dispose=(g:Group)=>{
  const geometry=new Set<Mesh['geometry']>(),materials=new Set<Material>();
  g.traverse(o=>{
   if(!(o instanceof Mesh))return;
   geometry.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);
  });
  g.removeFromParent();geometry.forEach(x=>x.dispose());materials.forEach(x=>x.dispose());
 };
 /* The art candidate stays out of the release and its performance baseline until reviewed in game. */
 if(typeof window!=='undefined'&&['localhost','127.0.0.1'].includes(window.location.hostname)&&new URLSearchParams(window.location.search).get('u36MineArt')==='on'){
  void import('three/addons/loaders/GLTFLoader.js').then(async ({GLTFLoader})=>{
   if(!alive)return;
   const loader:LoaderType=new GLTFLoader();
   const {scene}=await loader.loadAsync(artUrl);
   if(!alive){dispose(scene);return;}
   scene.name='U36-first-mine-decoration';
   scene.traverse(o=>{
    const notice=o.name===routeNotices;
    if(notice&&!returnReady)o.visible=false;
    if(!(o instanceof Mesh))return;
    o.raycast=()=>{};
    o.castShadow=false;o.receiveShadow=false;
    o.updateMatrix();
    o.matrixAutoUpdate=false;
   });
   root=scene;mine.add(scene);
  }).catch(()=>undefined); // Optional presentation asset: no impact on gameplay readiness.
 }
 return ()=>{alive=false;if(root){dispose(root);root=undefined;}};
}
