import {
  Box3, BoxGeometry, BufferGeometry, CatmullRomCurve3, Color, CylinderGeometry,
  DataTexture, ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Path, PlaneGeometry, RGBAFormat, Shape, SRGBColorSpace, TorusGeometry, TubeGeometry,
  Vector3, type Material, type Object3D, type Texture,
} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';

export const weiyangArtModelNames = ['Props_Computer','Props_ComputerSmall','Props_Vessel_Tall',
  'Details_Pipes_Long','Wall_3','RoofTile_Pipes1','FloorTile_Basic2','Chair_3'] as const;
export type WeiyangArtModelName=typeof weiyangArtModelNames[number];
export type WeiyangArtKit=Readonly<{
  models:ReadonlyMap<WeiyangArtModelName,Group>;
  dispose:()=>void;
}>;
export type ArtBlocker=Readonly<{minX:number;maxX:number;minNorth:number;maxNorth:number}>;

function releaseModels(models:Iterable<Object3D>){
  const geometries=new Set<BufferGeometry>(),materials=new Set<Material>(),textures=new Set<Texture>();
  for(const model of models)model.traverse(object=>{
    const mesh=object as Mesh;if(!mesh.isMesh)return;
    geometries.add(mesh.geometry);
    for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      materials.add(material);
      for(const v of Object.values(material))if(v&&typeof v==='object'&&'isTexture' in v&&v.isTexture)textures.add(v as Texture);
    }
  });
  geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());
}

/** Original GLB bytes are losslessly stored as base64, not approximated with boxes.
 * One source/runtime file per model; no external network dependency in the game.
 * The caller owns the kit and disposes it after all room instances are removed. */
export async function loadWeiyangArtKit(base='/models/goal-world/B/weiyang/quaternius/',loader=new GLTFLoader(),readEncoded=async(url:string)=>{const response=await fetch(url);if(!response.ok)throw Error('Cannot load '+url);return response.text();}):Promise<WeiyangArtKit>{
  const models=new Map<WeiyangArtModelName,Group>();
  try{
    for(const name of weiyangArtModelNames){
      const encoded=(await readEncoded(base+name+'.glb.b64')).replace(/\s/g,'');
      const raw=atob(encoded),bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
      if(raw.slice(0,4)!=='glTF')throw new Error('Invalid GLB '+name);
      const gltf=await loader.parseAsync(bytes.buffer,'');
      const bounds=new Box3().setFromObject(gltf.scene);
      if(bounds.isEmpty())throw new Error('Empty art GLB '+name);
      models.set(name,gltf.scene);
    }
  }catch(error){releaseModels(models.values());throw error;}
  let disposed=false;
  return {models,dispose(){if(disposed)return;disposed=true;releaseModels(models.values());models.clear();}};
}

/** Fit the actual mesh AABB into a named room-local design envelope.
 * Mesh/UV/material relationships survive. Rotation is applied before fitting,
 * so the visible bounds and the optional collision proxy agree. */
export function placeWeiyangArtModel(kit:WeiyangArtKit,name:WeiyangArtModelName,target:Group,
  label:string,center:readonly [number,number,number],size:readonly [number,number,number],yaw=0){
  const original=kit.models.get(name);if(!original)throw new Error('Missing art model '+name);
  const anchor=new Group(),fit=new Group(),model=original.clone(true);
  anchor.name=label;anchor.userData={source:'quaternius-cc0',model:name,artCandidate:true};
  fit.rotation.y=yaw;fit.add(model);fit.updateMatrixWorld(true);
  const b=new Box3().setFromObject(fit),s=b.getSize(new Vector3()),c=b.getCenter(new Vector3());
  const scaled=new Group();
  scaled.scale.set(size[0]/Math.max(s.x,.0001),size[1]/Math.max(s.y,.0001),size[2]/Math.max(s.z,.0001));
  fit.position.copy(c).multiplyScalar(-1);scaled.add(fit);anchor.add(scaled);
  anchor.position.set(...center);target.add(anchor);return anchor;
}

function clippedRect(shape:Shape|Path,w:number,h:number,r:number){
  shape.moveTo(-w/2+r,-h/2);shape.lineTo(w/2-r,-h/2);
  shape.lineTo(w/2,-h/2+r);shape.lineTo(w/2,h/2-r);
  shape.lineTo(w/2-r,h/2);shape.lineTo(-w/2+r,h/2);
  shape.lineTo(-w/2,h/2-r);shape.lineTo(-w/2,-h/2+r);shape.closePath();
}

/** Original fictional home-world illustration; generated pixels, not an Earth map.
 * Transparent edge preserves the licensed star panorama under it. */
function homeworldTexture(){
  const n=256,data=new Uint8Array(n*n*4);
  // Smooth, seeded 3D value noise on the sphere: unlike planar sine bands,
  // coastlines and cloud patches do not repeat across the visible hemisphere.
  const hash=(x:number,y:number,z:number)=>{
    let h=Math.imul(x,374761393)^Math.imul(y,668265263)^Math.imul(z,1274126177);
    h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295;
  };
  const smooth=(t:number)=>t*t*(3-2*t);
  const value=(x:number,y:number,z:number)=>{
    const i=Math.floor(x),j=Math.floor(y),k=Math.floor(z);
    const a=smooth(x-i),b=smooth(y-j),c=smooth(z-k);
    let v=0;
    for(let dx=0;dx<2;dx++)for(let dy=0;dy<2;dy++)for(let dz=0;dz<2;dz++)
      v+=hash(i+dx,j+dy,k+dz)*(dx?a:1-a)*(dy?b:1-b)*(dz?c:1-c);
    return v-.5;
  };
  const noise=(x:number,y:number,z:number)=>value(x*3,y*3,z*3)*.9+
    value(x*7+19,y*7,z*7)*.46+value(x*15,y*15+37,z*15)*.22+
    value(x*36,y*36,z*36+11)*.1;
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const u=(x+.5-n/2)/(n*.455),v=(y+.5-n/2)/(n*.455),r=Math.hypot(u,v),i=(y*n+x)*4;
    if(r>1.037)continue;
    if(r>1){data.set([100,171,212,Math.round(140*(1-(r-1)/.037))],i);continue;}
    const z=Math.sqrt(1-r*r),light=Math.max(.16,.25+.75*(z*.66-u*.58-v*.40));
    const field=noise(u+.13,v-.27,z);
    const land=field>.008,ice=Math.abs(v)>.87+noise(u*2,v*2,z)*.19;
    const cloud=Math.max(0,Math.min(.76,(noise(u*2.1+2,v*2.3+5,z*2.0)+.035)*2.7));
    const color=ice?[203,219,218]:land?[89+field*58,121+field*37,106+field*28]:[34,92,131];
    const limb=Math.pow(1-z,3)*.23;
    for(let k=0;k<3;k++)data[i+k]=Math.min(255,Math.round((color[k]!*(1-cloud)+[215,226,228][k]!*cloud)*light+[60,120,172][k]!*limb));
    data[i+3]=255;
  }
  const texture=new DataTexture(data,n,n,RGBAFormat);texture.colorSpace=SRGBColorSpace;texture.needsUpdate=true;texture.name='weiyang-fictional-homeworld';return texture;
}

/** Two art samples inside frozen cabin dimensions. Only new floor-level
 * equipment gets conservative AABB blockers. Old physical support, original
 * blockers, activity pivots, door apertures and permission checks stay intact. */
export function mountWeiyangCabinArt(kit:WeiyangArtKit,bridge:Group,reactor:Group,windowSky?:Texture){
  const geometries=new Set<BufferGeometry>(),materials=new Set<Material>(),textures=new Set<Texture>();
  const hidden:Object3D[]=[];
  const hide=(root:Group,predicate:(object:Object3D)=>boolean)=>root.traverse(o=>{if(o.visible&&predicate(o)){hidden.push(o);o.visible=false;}});
  const bridgeArt=new Group(),reactorArt=new Group();bridgeArt.name='weiyang-bridge-art-sample';reactorArt.name='weiyang-reactor-art-sample';
  bridge.add(bridgeArt);reactor.add(reactorArt);
  const blockers={bridge:[] as ArtBlocker[],reactor:[] as ArtBlocker[]};
  const steel=new MeshStandardMaterial({color:'#39464b',roughness:.82,metalness:.36,emissive:'#182326',emissiveIntensity:.12});
  const iron=new MeshStandardMaterial({color:'#283539',roughness:.79,metalness:.35});
  const brass=new MeshStandardMaterial({color:'#9f8050',roughness:.65,metalness:.56});
  const ceramic=new MeshStandardMaterial({color:'#a6aaa1',roughness:.84,metalness:.25});
  const amber=new MeshBasicMaterial({color:'#e1ac62'});
  const teal=new MeshStandardMaterial({color:'#397d83',emissive:'#3e9e9e',emissiveIntensity:.6,roughness:.43,metalness:.4});
  [steel,iron,brass,ceramic,amber,teal].forEach(m=>materials.add(m));
  const unit=new BoxGeometry();geometries.add(unit);
  const box=(root:Group,name:string,x:number,y:number,n:number,w:number,h:number,d:number,m:Material)=>{
    const mesh=new Mesh(unit,m);mesh.name=name;mesh.position.set(x,y,-n);mesh.scale.set(w,h,d);root.add(mesh);return mesh;
  };
  const mesh=(root:Group,name:string,g:BufferGeometry,m:Material,x:number,y:number,n:number)=>{
    geometries.add(g);const part=new Mesh(g,m);part.name=name;part.position.set(x,y,-n);root.add(part);return part;
  };
  // Shared finish variants. Keep the imported meshes, original material slots
  // and proportions; only the ship's aged colour/roughness palette is adapted.
  const finishes=new Map<string,Material>();
  const recolor=(model:Group,name:WeiyangArtModelName)=>{
    model.traverse(o=>{
      const p=o as Mesh;if(!p.isMesh)return;
      const finish=(m:Material)=>{
        // Structural flag also works if the loader is bundled from another
        // Three entrypoint; the original imported resource is never mutated.
        if(!(m as MeshStandardMaterial).isMeshStandardMaterial)return m;
        const key=name+':'+m.uuid;
        let variant=finishes.get(key);if(variant)return variant;
        const v=(m as MeshStandardMaterial).clone();
        const colors:Record<string,string>={Main:'#49565c',DarkGrey:'#2c373a',Accent:'#a1814d',DarkAccent:'#5a4935',Black:'#152326',Light:'#c6bc9a',Wood_Dark:'#302b25',Cushin:'#655e50'};
        v.color.set(colors[m.name]??'#64706b');v.roughness=.83;v.metalness=m.name==='Cushin'||m.name==='Wood_Dark'?.08:.38;
        if(name.startsWith('Props_Computer')&&m.name==='Black'){v.emissive.set('#2c6161');v.emissiveIntensity=.25;}
        if(m.name==='Light'){v.emissive.set('#bda777');v.emissiveIntensity=.16;}
        materials.add(v);finishes.set(key,v);return v;
      };
      p.material=Array.isArray(p.material)?p.material.map(finish):finish(p.material);
    });
  };
  const add=(id:'bridge'|'reactor',name:WeiyangArtModelName,label:string,x:number,y:number,n:number,w:number,h:number,d:number,yaw=0,solid=false)=>{
    const root=id==='bridge'?bridgeArt:reactorArt;
    const model=placeWeiyangArtModel(kit,name,root,label,[x,y,-n],[w,h,d],yaw);
    recolor(model,name);
    if(solid)blockers[id].push({minX:x-w/2,maxX:x+w/2,minNorth:n-d/2,maxNorth:n+d/2});
    return model;
  };
  const pipe=(root:Group,name:string,points:readonly (readonly [number,number,number])[],r:number,mat=brass)=>{
    const curve=new CatmullRomCurve3(points.map(([x,y,n])=>new Vector3(x,y,-n)),false,'centripetal');
    return mesh(root,name,new TubeGeometry(curve,Math.max(16,points.length*6),r,8,false),mat,0,0,0);
  };

  // The window-facing bench used to be the observation room's main prop. Keep
  // its original reserved collision strip, replace it with actual consoles.
  hide(bridge,o=>o.name==='observation-north-wall'||o.name==='observation-single-long-bench'||
    o.name==='observation-bench-foot'||o.name==='observation-red-cord-binoculars');
  const skyMaterial=new MeshBasicMaterial({color:windowSky?0xffffff:0x162b43,map:windowSky??null});
  materials.add(skyMaterial);
  const viewport=mesh(bridgeArt,'bridge-forward-starfield',new PlaneGeometry(9.15,2.3),skyMaterial,0,1.575,6.87);
  viewport.userData={visualOnly:true,physicalWindow:'original north bulkhead collision retained'};
  const planetMap=homeworldTexture();textures.add(planetMap);
  const planetMaterial=new MeshBasicMaterial({map:planetMap,transparent:true,depthWrite:false});materials.add(planetMaterial);
  mesh(bridgeArt,'bridge-homeworld-disc',new PlaneGeometry(2.30,2.30),planetMaterial,.35,1.54,6.855);
  const surround=new Shape();clippedRect(surround,10.8,3.15,.05);
  const cutout=new Path();clippedRect(cutout,8.86,2.08,.34);surround.holes.push(cutout);
  const frameGeo=new ExtrudeGeometry(surround,{depth:.14,bevelEnabled:true,bevelThickness:.025,bevelSize:.025,bevelSegments:1,steps:1});
  const frame=mesh(bridgeArt,'bridge-forward-pressure-window-frame',frameGeo,steel,0,1.575,6.79);frame.rotation.y=Math.PI;
  // Narrow secondary brass bezel and bolted sill are modeled, not painted.
  const rim=new Shape();clippedRect(rim,9.1,2.30,.38);const hole=new Path();clippedRect(hole,8.86,2.08,.34);rim.holes.push(hole);
  mesh(bridgeArt,'bridge-window-oxidized-brass-bezel',new ExtrudeGeometry(rim,{depth:.045,bevelEnabled:false}),brass,0,1.575,6.63);
  box(bridgeArt,'bridge-window-instrument-sill',0,.48,6.59,9.55,.16,.29,iron);
  for(const x of [-3.7,-2.25,2.25,3.7]){
    add('bridge','Props_ComputerSmall','bridge-forward-console-'+x,x,.66,6.15,1.17,1.32,.70,0,true);
    add('bridge','Chair_3','bridge-pilot-seat-'+x,x,.56,4.96,.67,1.12,.69,Math.PI,true);
    // Full console stations share a low control bench and seat base; the
    // original GLB monitor/pedestal remains the visual center of each station.
    box(bridgeArt,'bridge-console-side-controls-'+x,x,.69,5.95,1.19,.10,.36,iron);
    for(let k=0;k<3;k++)box(bridgeArt,'bridge-console-indicator-'+x+'-'+k,x-.35+k*.11,.747,5.80,.045,.018,.032,k===0?teal:amber);
  }
  for(const n of [1.8,3.4,5.0]){
    add('bridge','Props_ComputerSmall','bridge-starboard-helm-'+n,4.49,.66,n,.64,1.32,1.21,-Math.PI/2);
  }
  // Keep the true navigation console and its table unobstructed; aft-west
  // equipment is behind the chart operator instead of on the activity anchor.
  add('bridge','Props_Computer','bridge-auxiliary-computer',-4.82,.98,5.64,.70,1.96,.68,Math.PI/2,true);
  for(const n of [1.1,3.3,5.5])add('bridge','Wall_3','bridge-port-wall-panel-'+n,-5.42,1.57,n,.13,3.10,2.12,Math.PI/2);
  for(const x of [-4,-2,0,2,4])for(const n of [1,3,5]){
    add('bridge','FloorTile_Basic2','bridge-deck-panel-'+x+'-'+n,x,-.020,n,1.99,.088,1.99);
    add('bridge','RoofTile_Pipes1','bridge-ceiling-module-'+x+'-'+n,x,3.08,n,1.99,.13,1.99);
  }
  for(const side of [-1,1])pipe(bridgeArt,'bridge-ceiling-service-trunk-'+side,[[side*3.4,2.98,.25],[side*3.4,2.98,2.2],[side*3.4,2.98,4.8],[side*3.4,2.98,6.4]],.065,brass);
  for(const x of [-3.4,3.4])box(bridgeArt,'bridge-ceiling-warm-strip',x,2.985,3.40,.055,.025,4.6,amber);

  // Remove only obsolete rendered boxes/ribs. The legacy core collider remains
  // the conservative physical envelope, including the old central aisle stop.
  hide(reactor,o=>o.name==='reactor-core-shell'||o.name==='reactor-disabled-core'||
    o.name.startsWith('reactor-core-face-')||o.name.startsWith('reactor-core-service-groove')||
    o.name.startsWith('reactor-core-status-lens')||o.name.startsWith('reactor-detail-weld-')||
    o.name.startsWith('reactor-maintenance-post-')||o.name.startsWith('reactor-repair-pipe-'));
  const coreN=6.72;
  add('reactor','Props_Vessel_Tall','reactor-main-pressure-vessel',0,1.69,coreN,1.32,2.54,1.32);
  // Real machined flange stack, flared cap, radial ribs and cooling jackets.
  // Keep the entire central system inside the existing 1.8 x 1.8 m blocker.
  for(const [index,y,rt,rb,h] of [[0,.43,.80,.85,.28],[1,.77,.77,.77,.17],[2,1.22,.74,.74,.16],[3,1.85,.74,.74,.16],[4,2.36,.78,.78,.18],[5,2.75,.65,.79,.25]] as const){
    mesh(reactorArt,'reactor-machined-flange-'+index,new CylinderGeometry(rt,rb,h,16),index%2?steel:iron,0,y,coreN);
  }
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4,x=Math.cos(a),n=Math.sin(a);
    pipe(reactorArt,'reactor-cooling-loop-'+i,[[x*.57,.82,coreN+n*.57],[x*.78,1.02,coreN+n*.78],[x*.78,2.10,coreN+n*.78],[x*.57,2.31,coreN+n*.57]],.065,i%2?brass:steel);
    const port=mesh(reactorArt,'reactor-service-socket-'+i,new CylinderGeometry(.095,.095,.09,10),teal,x*.74,1.53,coreN+n*.74);
    port.rotation.z=Math.PI/2;port.rotation.y=a;
  }
  for(const side of [-1,1])for(const n of [5.16,8.28]){
    add('reactor','Props_Vessel_Tall','reactor-auxiliary-accumulator-'+side+'-'+n,side*1.42,.84,n,.34,1.62,.34,0,true);
    pipe(reactorArt,'reactor-overhead-feed-'+side+'-'+n,[[side*1.42,1.65,n],[side*1.42,2.63,n],[side*1.22,2.97,n],[side*.67,2.96,n],[side*.36,2.92,coreN]],.075,brass);
  }
  for(const side of [-1,1]){
    for(const n of [1.3,3.5,5.7,7.9,10.1]){
      add('reactor','Wall_3','reactor-machinery-wall-'+side+'-'+n,side*2.58,1.70,n,.14,3.34,2.19,side*-Math.PI/2);
      if(n===3.5||n===7.9)add('reactor','Details_Pipes_Long','reactor-wall-conduits-'+side+'-'+n,side*2.45,2.12,n,.12,1.80,1.14,side*-Math.PI/2);
    }
    pipe(reactorArt,'reactor-hull-copper-bus-'+side,[[side*2.42,2.68,.2],[side*2.42,2.68,4],[side*2.42,2.68,8],[side*2.42,2.68,11.6]],.081);
    pipe(reactorArt,'reactor-hull-return-bus-'+side,[[side*2.40,2.88,.2],[side*2.40,2.88,4],[side*2.40,2.88,8],[side*2.40,2.88,11.6]],.062,steel);
    box(reactorArt,'reactor-aisle-guidance-'+side,side*1.96,.014,6.0,.045,.025,10.9,amber);
  }
  for(const x of [-1.72,0,1.72])for(const n of [1,3,5,7,9,11]){
    add('reactor','FloorTile_Basic2','reactor-grated-deck-'+x+'-'+n,x,-.020,n,1.70,.088,1.99);
    add('reactor','RoofTile_Pipes1','reactor-roof-assembly-'+x+'-'+n,x,3.32,n,1.70,.15,1.99);
  }
  // Flanged, individually fitted service joints and a welded repair sleeve
  // read as functional machinery rather than a decorated rectangular core.
  for(const y of [.77,1.85,2.36]){
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4;
      mesh(reactorArt,'reactor-flange-fastener-'+y+'-'+i,new CylinderGeometry(.043,.043,.055,6),brass,Math.cos(a)*.67,y+.10,coreN+Math.sin(a)*.67);
    }
  }
  const sleeve=mesh(reactorArt,'reactor-weld-repair-sleeve',new CylinderGeometry(.715,.715,.33,12,1,true,Math.PI*.28,Math.PI*.9),steel,0,1.54,coreN);
  sleeve.userData={visualOnly:true,repairState:'old-weld',collision:'original core envelope'};
  for(const x of [-1.64,1.64])add('reactor','Props_Computer','reactor-rear-diagnostics-'+x,x,1.03,11.48,.72,2.06,.77,0,true);
  // Existing support and collision remain owned by the cabin. Only these
  // explicitly documented extra equipment footprints participate in walking.
  let disposed=false;
  return {blockers,dispose(){if(disposed)return;disposed=true;bridgeArt.removeFromParent();reactorArt.removeFromParent();
    hidden.forEach(o=>o.visible=true);geometries.forEach(g=>g.dispose());materials.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());}};
}
