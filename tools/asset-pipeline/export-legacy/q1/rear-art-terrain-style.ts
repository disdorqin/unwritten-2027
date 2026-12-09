import { BufferGeometry, Color, Float32BufferAttribute, Mesh, type Object3D } from 'three';

const colors={forest:new Color('#435b45'),woodland:new Color('#6b7758'),stone:new Color('#85897e'),shadow:new Color('#56615d'),warmStone:new Color('#9a8b70'),snow:new Color('#e5edf0'),snowShade:new Color('#b3c9d4'),ice:new Color('#91b5c6')};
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
 * positions/normals; this function never supplies a second height field. */
export function rearTerrainColor(east:number,north:number,height:number,nx:number,ny:number,nz:number,target=new Color()){
  if(![east,north,height,nx,ny,nz].every(Number.isFinite))throw Error('Finite source terrain vertex required');
  const broad=fbm(east,north),fine=noise(east*.12,north*.12),slope=1-clamp(ny);
  const aspect=clamp(.5+nx*.36-nz*.25),snowShift=(broad-.5)*220+aspect*55;
  const forest=1-smooth(335,540,height+(broad-.5)*150);
  const bare=smooth(.12,.5,slope);
  target.copy(colors.stone).lerp(colors.warmStone,clamp(noise(east*.018,north*.018)*.5+aspect*.18));
  const strata=.5+.5*Math.sin(height*.055+east*.006+north*.011+broad*8);
  target.lerp(colors.shadow,(1-strata)*(.12+bare*.14));
  const woodland=colors.forest.clone().lerp(colors.woodland,clamp(broad*.85+aspect*.15));
  target.lerp(woodland,forest*(1-bare*.88));
  // Irregular aspect-aware snow accumulation softens the former horizontal
  // forest/ochre/black rings; exposed steep rock stays visible through snow.
  const snow=smooth(480,735,height+snowShift)*(1-smooth(.25,.72,slope)*.72);
  const snowTone=colors.snowShade.clone().lerp(colors.snow,clamp(.55+broad*.35+aspect*.1));
  snowTone.lerp(colors.ice,(1-aspect)*snow*.12);
  target.lerp(snowTone,snow);
  const gully=.92+noise(east*.033+north*.006,north*.024)*.13;
  return target.multiplyScalar(gully*(.94+fine*.10));
}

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
