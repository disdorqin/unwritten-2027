import { BufferGeometry, Color, Float32BufferAttribute, Mesh, type Object3D } from 'three';
import { rearArtGroveAt } from './rear-art-forest-field';

const colors={
  // Same authored family as the accepted front ridge (town-d-r30-front-ridge.ts),
  // remapped to the rear massif's 150-800m range.
  moss:new Color('#59694b'),mossDeep:new Color('#3d4c38'),sandstone:new Color('#b09a7b'),
  rust:new Color('#88624a'),shale:new Color('#78838b'),gravel:new Color('#b5a58f'),
  frost:new Color('#c9d9e3'),snow:new Color('#e0e8ed'),ice:new Color('#8fb2c4'),
  shadow:new Color('#4d5854'),rockDark:new Color('#5b625d')};
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(a:number,b:number,v:number)=>{const t=clamp((v-a)/(b-a));return t*t*(3-2*t);};
const hash=(x:number,z:number)=>{const t=Math.sin(x*127.1+z*311.7+37.91)*43758.5453;return t-Math.floor(t);};
function noise(x:number,z:number){
  const ix=Math.floor(x),iz=Math.floor(z),tx=x-ix,tz=z-iz,sx=tx*tx*(3-2*tx),sz=tz*tz*(3-2*tz);
  const a=hash(ix,iz),b=hash(ix+1,iz),c=hash(ix,iz+1),d=hash(ix+1,iz+1);
  return (a+(b-a)*sx)*(1-sz)+(c+(d-c)*sx)*sz;
}
function fbm(e:number,n:number){return noise(e*.006,n*.006)*.58+noise(e*.014+31,n*.014-17)*.28+noise(e*.039-9,n*.039+21)*.14;}

/** Continuous, terrain-following front-ridge palette. Inputs are actual mesh
 * positions/normals; this function never supplies a second height field.
 * The forest-cover field is shared with the placement planner, so grove
 * floors, scree aprons, snowline patches and the summit crown all agree with
 * the decorations that actually land on them. */
export function rearTerrainColor(east:number,north:number,height:number,nx:number,ny:number,nz:number,target=new Color()){
  if(![east,north,height,nx,ny,nz].every(Number.isFinite))throw Error('Finite source terrain vertex required');
  const broad=fbm(east,north),micro=noise(east*.12,north*.12),fine=noise(east*.34+11,north*.34-7);
  const slope=1-clamp(ny),aspect=clamp(.5+nx*.36-nz*.25);
  const grove=rearArtGroveAt(east,north,height);
  const bare=smooth(.24,.62,slope),high=smooth(430,620,height);
  const patch=smooth(.15,.85,(Math.sin(east*.013+north*.011)+Math.cos(north*.017-east*.009)+.75)/2.5);
  // Grey-green alpine ground: shale bedrock dominates the mid band, warm
  // sandstone only survives on the low sun-facing shoulders.
  target.copy(colors.shale).lerp(colors.sandstone,smooth(540,360,height)*(.55+.3*patch));
  target.lerp(colors.gravel,clamp(noise(east*.016,north*.016)*.45+aspect*.14));
  target.lerp(colors.rust,bare*(1-high)*smooth(.55,.9,.5+.5*Math.sin(height*.11+north*.012-east*.006))*.6);
  target.lerp(colors.shale,high*(.2+.25*bare));
  target.lerp(colors.moss,smooth(560,400,height)*(.3+.5*patch)*(1-bare*.68));
  // Mid-band fractured rock: dark ribs and damp seams keep the open slope
  // from reading as one tan paint coat between the forest and the snow.
  const fracture=smooth(.42,.78,noise(east*.028+41,north*.036-29))*(1-snowBlend(height));
  target.lerp(colors.rockDark,fracture*(.16+bare*.22)*(1-high*.35));
  // Closed-forest floor. Same field as the planner: much darker moss, damp
  // soil at the edges, so every grove sits on visibly forested ground.
  const floor=grove*(1-smooth(.36,.74,slope))*(1-smooth(470,540,height));
  const floorTone=colors.mossDeep.clone().lerp(colors.moss,clamp(.35+micro*.45));
  target.lerp(floorTone,floor*.9);
  // Damp strata and water-stained gullies break the large open slopes.
  const strata=.5+.5*Math.sin(height*.09+east*.0075+north*.0135+broad*9);
  target.lerp(colors.shadow,(1-strata)*(.1+bare*.18)*(1-snowBlend(height)));
  target.lerp(colors.rockDark,smooth(.62,.95,slope)*.16*(1-high*.4));
  // Scree aprons: pale granite/ochre grit, clumped rather than scattered.
  const scree=bare*(1-smooth(.66,.9,slope))*(.3+.7*noise(east*.045+17,north*.045-23));
  target.lerp(colors.gravel,scree*.45);target.lerp(colors.rust,scree*micro*.18);
  // Irregular, aspect-aware snow: noise-shifted snowline, dark rock ribs
  // through the snowfield, blue ice in the scoured channels, wind crust.
  const shift=(broad-.5)*80+aspect*26+(micro-.5)*20;
  let snow=smooth(575,710,height+shift)*(1-smooth(.6,.93,slope)*.82);
  const rib=.5+.5*Math.sin(east*.045+height*.03+north*.018+broad*7);
  snow*=1-smooth(.72,.9,rib)*.42;
  snow*=1-smooth(.75,.9,noise(east*.021-7,north*.031+13))*.35;
  const snowTone=colors.frost.clone().lerp(colors.snow,clamp(.35+broad*.4+aspect*.18+fine*.1));
  snowTone.lerp(colors.ice,smooth(.6,.88,noise(east*.033+5,north*.012-4))*snow*.34);
  target.lerp(snowTone,snow);
  // Multi-scale luminance mottle keeps the large slopes from reading as a
  // single flat paint ring; no altitude threshold is involved.
  const mottle=(.93+fine*.12)*(.96+micro*.08);
  return target.multiplyScalar(mottle);
}
function snowBlend(height:number){return smooth(575,710,height);}

const active=new WeakSet<Object3D>();
export type RearTerrainStyleChange=Readonly<{mesh:Mesh;original:BufferGeometry;styled:BufferGeometry;kind:'surface'|'perimeter'}>;
/** Pure V delta on the original mounted terrain's exact identity path.
 * Roads, cut/cliff topology, vertex positions, normals, S and ownership stay
 * untouched. Only the independently identified outer domain wall is omitted. */
export function applyRearTerrainStyle(owner:Object3D){
  if(owner.name!=='town-d2-r30-production'||active.has(owner))throw Error('Unique unstyled original production owner required');
  const assemblies=owner.children.filter(o=>o.name==='town-d2-r30-assembly');
  if(assemblies.length!==1)throw Error('Unique original assembly required');
  const massifs=assemblies[0]!.children.filter(o=>o.name==='town-d2-r30-massif');
  if(massifs.length!==1)throw Error('Unique original static massif required');
  const selected=massifs[0]!.children.filter((o):o is Mesh=>(o as Mesh).isMesh===true&&(/^town-d2-r30-top-/.test(o.name)||o.name==='town-d2-r30-closed-perimeter'));
  // The facilities' original 20m RGBA paint overlay covers the whole massif
  // with the former hard ochre/black altitude rings. Its RGB must use the
  // same source style; preserve every original alpha, vertex and triangle.
  const paints:Mesh[]=[];assemblies[0]!.traverse(o=>{if((o as Mesh).isMesh===true&&o.name==='main-summit-paint'&&o.parent?.name==='town-d2-r30-summit-facilities')paints.push(o as Mesh);});
  if(paints.length>1)throw Error('Duplicate original terrain paint owner');selected.push(...paints);
  if(!selected.some(m=>/^town-d2-r30-top-/.test(m.name)))throw Error('No exact canonical top tiles');
  const changes:RearTerrainStyleChange[]=[];
  let surfaceMeshes=0,surfaceVertices=0,recoloredVertices=0,removedPerimeterTriangles=0;
  try{
    for(const mesh of selected){
      const original=mesh.geometry,p=original.getAttribute('position'),normal=original.getAttribute('normal');
      if(!p||!normal)throw Error('Original canonical position/normal attributes required');
      const styled=original.clone();
      if(mesh.name==='town-d2-r30-closed-perimeter'){
        // Exact domain-edge geometry only. Never classify internal steep
        // terrain, a retaining face or a road cut by its normal or its AABB.
        for(let i=0;i<p.count;i++){
          const e=p.getX(i),n=-p.getZ(i);
          if(![e,n].every(Number.isFinite)||!(Math.abs(e+1100)<1e-4||Math.abs(e-1100)<1e-4||Math.abs(n+10)<1e-4||Math.abs(n-1790)<1e-4)){styled.dispose();throw Error('Perimeter identity contains an interior vertex');}
        }
        removedPerimeterTriangles+=(styled.index?.count??p.count)/3;styled.setIndex([]);
        changes.push({mesh,original,styled,kind:'perimeter'});
      }else{
        const before=original.getAttribute('color'),itemSize=before?.itemSize===4?4:3;
        const rgb=new Float32Array(p.count*itemSize),target=new Color();
        for(let i=0;i<p.count;i++){
          rearTerrainColor(p.getX(i),-p.getZ(i),p.getY(i),normal.getX(i),normal.getY(i),normal.getZ(i),target);
          rgb.set([target.r,target.g,target.b],i*itemSize);if(itemSize===4)rgb[i*itemSize+3]=before.getW(i);
          if(!before||Math.abs(before.getX(i)-target.r)+Math.abs(before.getY(i)-target.g)+Math.abs(before.getZ(i)-target.b)>1e-6)recoloredVertices++;
        }
        styled.setAttribute('color',new Float32BufferAttribute(rgb,itemSize));
        styled.userData={...original.userData,q1RearTerrainVisualStyle:'continuous-front-ridge-v1',positionsUnchanged:true};
        surfaceMeshes++;surfaceVertices+=p.count;changes.push({mesh,original,styled,kind:'surface'});
      }
      mesh.geometry=styled;
    }
  }catch(error){for(const c of changes){if(c.mesh.geometry===c.styled)c.mesh.geometry=c.original;c.styled.dispose();}throw error;}
  active.add(owner);let disposed=false;
  return {changes,stats:Object.freeze({selector:'exact original assembly/massif/{top-*,closed-perimeter} and assembly/facilities/main-summit-paint RGBA',surfaceMeshes,surfaceVertices,recoloredVertices,removedPerimeterTriangles,
    positionChanges:0,normalChanges:0,topIndexChanges:0,collisionChanges:0,scope:'visual-only source delta; omitted wall is the exact outer domain perimeter, never a playable cliff'}),
    dispose(){if(disposed)return;disposed=true;for(const c of changes){if(c.mesh.geometry===c.styled)c.mesh.geometry=c.original;c.styled.dispose();}active.delete(owner);}};
}
