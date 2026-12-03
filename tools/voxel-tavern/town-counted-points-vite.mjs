import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const cap=16,wideCap=48;
const craterSourceSha='272d702cc56bd1faa47c2e1517ed7899c0cafc02192e06b0b9e5c9de5dfad66d';
const lanternSourceSha='8da5224884f0c665aa46070859d92b401421e57489ca99dae06dcf84e16d5700';
const terrainSourceSha='402f718064460bfb3ee17507b28ae6b4c12c9a739cc2d9419772a5c484862060';
const craterRegistryId='virtual:town-counted-crater-brand-r1';
export const craterRegistrySource=`const exactCraterMaterials=new WeakMap(),exactLanternMaterials=new WeakMap(),exactTerrainMaterials=new WeakMap();
export function brandCountedCraterMaterial(m,callback,keyMethod){
 if(m.onBeforeCompile!==callback||m.customProgramCacheKey!==keyMethod)throw Error('crater brand callback mismatch');
 exactCraterMaterials.set(m,{callback,keyMethod});
}
export function brandCountedLanternMaterial(m,callback,keyMethod){
 if(m.onBeforeCompile!==callback||m.customProgramCacheKey!==keyMethod)throw Error('lantern brand callback mismatch');
 exactLanternMaterials.set(m,{callback,keyMethod});
}
export function isBrandedCountedLanternMaterial(m){
 const saved=exactLanternMaterials.get(m);
 return !!saved&&saved.callback===m.onBeforeCompile&&saved.keyMethod===m.customProgramCacheKey;
}
export function brandCountedTerrainMaterial(m,callback,keyMethod){
 if(m.onBeforeCompile!==callback||m.customProgramCacheKey!==keyMethod)throw Error('terrain brand callback mismatch');
 exactTerrainMaterials.set(m,{callback,keyMethod});
}
export function isBrandedCountedTerrainMaterial(m){
 const saved=exactTerrainMaterials.get(m);
 return !!saved&&saved.callback===m.onBeforeCompile&&saved.keyMethod===m.customProgramCacheKey;
}
export function isBrandedCountedCraterMaterial(m){
 const saved=exactCraterMaterials.get(m);
 return !!saved&&saved.callback===m.onBeforeCompile&&saved.keyMethod===m.customProgramCacheKey;
}
`;
const hashes={
 'WebGLRenderer.js':'2aa58bd0857d8fa30f7dae9c5fcf7789e896ddd029f9468a5363788efe134d83',
 'webgl/WebGLPrograms.js':'c31c59a8bb853b657ad4cac1c6e8f6b4896e904b6c096bd229f291b46b6b950c',
 'webgl/WebGLProgram.js':'bf6a1fdb78ac80526be198248ce23c44905b347bd9c64e81e226da9d0e2d838e',
 'shaders/ShaderChunk/lights_fragment_begin.glsl.js':'b2b18c0bffbab7c29e9f3a52a53c00f92d4d66b2e0dbbf811d6c54b6d7f8bc65',
 'shaders/ShaderChunk/lights_pars_begin.glsl.js':'cebde39ab2b24d5a2c059ad869743464ab2470624a492f57d2a07b1ea88cfa78',
};
const sha=s=>createHash('sha256').update(s).digest('hex');
const norm=s=>s.replaceAll('\\','/');
const transforms=new Set(['WebGLRenderer.js','webgl/WebGLPrograms.js','webgl/WebGLProgram.js']);
const once=(s,from,to)=>{
 if(s.split(from).length!==2)throw Error('counted-points pin: expected one source anchor '+from);
 return s.replace(from,to);
};
const eligibility=(prefix)=>`
import {Material as TownCountedMaterial} from '${prefix}materials/Material.js';
import {isBrandedCountedCraterMaterial,isBrandedCountedLanternMaterial,isBrandedCountedTerrainMaterial} from '${craterRegistryId}';
const townQaLanPreview=${process.env.TOWN_QA_LAN_BUILD==='1'};
const townCountedRelease=${process.env.TOWN_COUNTED_POINT_RELEASE==='1'};
function townQaPrivateHost(host){
 const octets=host.split('.');
 if(octets.length!==4||octets.some(x=>!/^\\d{1,3}$/.test(x)||+x>255))return false;
 const [a,b]=octets.map(Number);
 return a===10||a===192&&b===168||a===172&&b>=16&&b<=31;
}
const townCountedRequested=typeof location!=='undefined'&&
 (['127.0.0.1','localhost'].includes(location.hostname)||townQaLanPreview&&townQaPrivateHost(location.hostname))&&
 new URLSearchParams(location.search).get('pCountedPoints')==='1';
const townCountedCraterRequested=townCountedRelease||(townCountedRequested&&new URLSearchParams(location.search).get('pCountedCrater')==='1');
const townCountedLanternRequested=townCountedRelease||(townCountedRequested&&new URLSearchParams(location.search).get('pCountedLantern')==='1');
const townCountedTerrainRequested=townCountedRelease||(townCountedRequested&&new URLSearchParams(location.search).get('pCountedTerrain')==='1');
const townCountedWideRequested=townCountedRelease||(townCountedRequested&&new URLSearchParams(location.search).get('pCountedWideLights')==='1');
const townNavigator=globalThis.navigator;
const townMobile=townNavigator?.userAgentData?.mobile===true||
 /Android|iPhone|iPad|iPod|Mobile/i.test(townNavigator?.userAgent??'')||
 (townNavigator?.platform==='MacIntel'&&townNavigator?.maxTouchPoints>1);
function townCountedPointCapacity(renderer){
 return townCountedWideRequested&&!townMobile&&renderer.capabilities.maxFragmentUniforms>=512?${wideCap}:${cap};
}
function townCountedCanUse(renderer,material,lights){
 const desktopRelease=townCountedRelease&&!townMobile&&renderer.capabilities.maxFragmentUniforms>=512;
 return (townCountedRequested||desktopRelease)&&renderer.getRenderTarget()===null&&!renderer.xr.isPresenting&&
  renderer.capabilities.maxFragmentUniforms>=256&&
  (material.type==='MeshStandardMaterial'||material.type==='MeshLambertMaterial')&&
  material.customProgramCacheKey===TownCountedMaterial.prototype.customProgramCacheKey&&
  (material.onBeforeCompile===TownCountedMaterial.prototype.onBeforeCompile||
   (townCountedCraterRequested&&isBrandedCountedCraterMaterial(material))||
   (townCountedLanternRequested&&isBrandedCountedLanternMaterial(material))||
   (townCountedTerrainRequested&&isBrandedCountedTerrainMaterial(material)))&&
  lights.pointShadowMap.length===0&&lights.pointShadow.length===0&&lights.point.length<=townCountedPointCapacity(renderer);
}
`;

export function packTownPointUniforms(points,posRadius,colorDecay){
 if(points.length>posRadius.length/4||points.length>colorDecay.length/4)throw Error('point uniform overflow (not a clamp)');
 for(let i=0;i<points.length;i++){
  const {position,color,distance,decay}=points[i],j=i*4;
  posRadius[j]=position.x;posRadius[j+1]=position.y;posRadius[j+2]=position.z;posRadius[j+3]=distance;
  colorDecay[j]=color.r;colorDecay[j+1]=color.g;colorDecay[j+2]=color.b;colorDecay[j+3]=decay;
 }
 return points.length;
}

export function rewriteTownPointShader(shader){
 const uniformMarker='uniform PointLight pointLights[ NUM_POINT_LIGHTS ];';
 const startMarker='#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )';
 const endMarker='#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )';
 const start=shader.indexOf(startMarker),end=shader.indexOf(endMarker,start+startMarker.length);
 if(start===-1||end===-1||shader.indexOf(startMarker,start+1)!==-1||
  shader.split(uniformMarker).length!==2||!shader.slice(start,end).includes('getPointShadow('))throw Error('counted-points GLSL pin: unexpected stock chunk');
 const use=`#if defined( RE_Direct )
 for ( int townI = 0; townI < townPointCount; townI ++ ) {
  PointLight townPoint;
  townPoint.position = townPointPosRadius[ townI ].xyz;
  townPoint.distance = townPointPosRadius[ townI ].w;
  townPoint.color = townPointColorDecay[ townI ].rgb;
  townPoint.decay = townPointColorDecay[ townI ].w;
  getPointLightInfo( townPoint, geometryPosition, directLight );
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
 }
#endif

`;
 return (shader.slice(0,start)+use+shader.slice(end)).replace(
  uniformMarker,
  'uniform int townPointCount;\n uniform vec4 townPointPosRadius[ NUM_POINT_LIGHTS ];\n uniform vec4 townPointColorDecay[ NUM_POINT_LIGHTS ];');
}

export function transformTownCountedThree(rel,raw){
 // Accept Git checkout CRLF only if normalized source exactly matches published bytes.
 let s=raw.replace(/\r\n/g,'\n');
 if(hashes[rel]&&sha(s)!==hashes[rel])throw Error('counted-points Three source mismatch: '+rel);
 if(rel==='webgl/WebGLPrograms.js'){
  s=once(s,'function WebGLPrograms( renderer',eligibility('../../')+'function WebGLPrograms( renderer');
  const body='function getParameters( material, lights, shadows, scene, object ) {';
  s=once(s,body,body+'\n\t\tconst countedTownPoints = townCountedCanUse( renderer, material, lights );');
  s=once(s,'numPointLights: lights.point.length,',
   'townCountedPoints: countedTownPoints,\n\t\t\tnumPointLights: countedTownPoints ? townCountedPointCapacity( renderer ) : lights.point.length,');
  s=once(s,'array.push( parameters.numPointLights );','array.push( parameters.numPointLights );\n\t\tif ( parameters.townCountedPoints ) array.push( "town-counted-points-v1" );');
 }else if(rel==='webgl/WebGLProgram.js'){
  s=once(s,'function WebGLProgram( renderer',rewriteTownPointShader.toString()+'\nfunction WebGLProgram( renderer');
  s=once(s,'fragmentShader = resolveIncludes( fragmentShader );',
   'fragmentShader = resolveIncludes( fragmentShader );\n\tif ( parameters.townCountedPoints ) fragmentShader = rewriteTownPointShader( fragmentShader );');
  s=once(s,'this.cacheKey = cacheKey;','this.cacheKey = cacheKey;\n\tthis.townCountedPoints = parameters.townCountedPoints === true;');
 }else if(rel==='WebGLRenderer.js'){
  s=once(s,'class WebGLRenderer',eligibility('../')+'\n'+packTownPointUniforms.toString()+'\nclass WebGLRenderer');
  s=once(s,'let _currentMaterialId = - 1;',`let _currentMaterialId = - 1;
  let townPointViewEpoch=0,townPointPackedEpoch=-1,townPointPackedCount=0;
  let townPointPosRadius,townPointColorDecay;
  const townPointProgramEpoch=new WeakMap();`);
  const setup='currentRenderState.setupLightsView( camera );';
  if(s.split(setup).length!==3)throw Error('counted-points pin: expected both lighting passes');
  s=s.replaceAll(setup,setup+'\n\t\t\ttownPointViewEpoch++;');
  s=once(s,'let program = materialProperties.currentProgram;',`let program = materialProperties.currentProgram;
   if ( program && program.townCountedPoints !== townCountedCanUse( _this, material, lights.state ) ) needsProgramChange = true;`);
  const use='if ( material.id !== _currentMaterialId ) {';
  s=once(s,use,`if ( program.townCountedPoints && townPointProgramEpoch.get( program ) !== townPointViewEpoch ) {
    // setupLightsView already generated the exact stock view-space point data for this pass.
    if ( townPointPackedEpoch !== townPointViewEpoch ) {
     townPointPosRadius ??= new Float32Array(townCountedPointCapacity( _this ) * 4);
     townPointColorDecay ??= new Float32Array(townCountedPointCapacity( _this ) * 4);
     townPointPackedCount=packTownPointUniforms(lights.state.point,townPointPosRadius,townPointColorDecay);
     townPointPackedEpoch=townPointViewEpoch;
    }
    p_uniforms.setValue(_gl,'townPointCount',townPointPackedCount);
    p_uniforms.setValue(_gl,'townPointPosRadius',townPointPosRadius);
    p_uniforms.setValue(_gl,'townPointColorDecay',townPointColorDecay);
    townPointProgramEpoch.set(program,townPointViewEpoch);
   }

   `+use);
 }
 return s;
}

/** Import from the voxel-tavern Vite config with the config's import.meta.url.
 * Environment is build-time opt-in, URL flag is separate runtime opt-in. */
export function townCountedPointsVite(configUrl){
 const useRelease=process.env.TOWN_COUNTED_POINT_RELEASE==='1';
 if(!useRelease&&process.env.TOWN_COUNTED_POINT_TRIAL!=='1')return null;
 const req=createRequire(configUrl), pkg=resolve(dirname(req.resolve('three/src/Three.js')),'../package.json');
 if(JSON.parse(readFileSync(pkg,'utf8')).version!=='0.183.2')throw Error('counted-points requires Three 0.183.2');
 const root=resolve(dirname(pkg),'src'), seen=new Set();
 const craterEnabled=useRelease||process.env.TOWN_COUNTED_CRATER_TRIAL==='1';
 const craterOwner=norm(resolve(dirname(fileURLToPath(configUrl)),'town-blockout/meteor-crater-surface.ts'));
 const lanternEnabled=useRelease||process.env.TOWN_COUNTED_LANTERN_TRIAL==='1';
 const lanternOwner=norm(resolve(dirname(fileURLToPath(configUrl)),'town-blockout/landmark-market.ts'));
 const terrainEnabled=useRelease||process.env.TOWN_COUNTED_TERRAIN_TRIAL==='1';
 const terrainOwner=norm(resolve(dirname(fileURLToPath(configUrl)),'town-blockout/terrain-mesh.ts'));
 let craterLinked=false,lanternLinked=false,terrainLinked=false;
 for(const name of Object.keys(hashes))transformTownCountedThree(name,readFileSync(resolve(root,'renderers',name),'utf8'));
 return {
  name:'town-counted-points-r1832',apply:'build',enforce:'pre',
  resolveId(id){if(id==='three')return resolve(root,'Three.js');if(id===craterRegistryId)return '\0'+id;},
  load(id){if(id==='\0'+craterRegistryId)return craterRegistrySource;},
  transform(source,id){
   const pre=norm(resolve(root,'renderers'))+'/';
   const name=norm(id).split('?')[0];
   if(terrainEnabled&&name===terrainOwner){
    const clean=source.replace(/\r\n/g,'\n');
    if(sha(clean)!==terrainSourceSha)throw Error('terrain snow-retention shader owner changed; audit again before branding');
    terrainLinked=true;
    const marker='\n  };\n\n  type Pending={east:number;north:number;fallback:Mesh;initial:boolean};';
    const brand='brandCountedTerrainMaterial(material,material.onBeforeCompile,material.customProgramCacheKey);';
    const after='\n  };\n  '+brand+'\n\n  type Pending={east:number;north:number;fallback:Mesh;initial:boolean};';
    return {code:'import {brandCountedTerrainMaterial} from '+JSON.stringify(craterRegistryId)+';\n'+once(clean,marker,after),map:null};
   }
   if(lanternEnabled&&name===lanternOwner){
    const clean=source.replace(/\r\n/g,'\n');
    if(sha(clean)!==lanternSourceSha)throw Error('lantern-workshop riddle effect changed; audit again before branding');
    lanternLinked=true;
    const marker='\n        };\n      }\n      updateRiddleBatches.push((active, lit) => {';
    const brand='brandCountedLanternMaterial(material,material.onBeforeCompile,material.customProgramCacheKey);';
    const after='\n        };\n        '+brand+'\n      }\n      updateRiddleBatches.push((active, lit) => {';
    return {code:'import {brandCountedLanternMaterial} from '+JSON.stringify(craterRegistryId)+';\n'+once(clean,marker,after),map:null};
   }
   if(craterEnabled&&name===craterOwner){
    const clean=source.replace(/\r\n/g,'\n');
    if(sha(clean)!==craterSourceSha)throw Error('crater color/roughness owner changed; audit again before branding');
    craterLinked=true;
    const marker='registerCraterOpaqueWallShader(groundMaterial);';
    const brand='brandCountedCraterMaterial(groundMaterial,groundMaterial.onBeforeCompile,groundMaterial.customProgramCacheKey);';
    return {code:'import {brandCountedCraterMaterial} from '+JSON.stringify(craterRegistryId)+';\n'+once(clean,marker,brand+'\n  '+marker),map:null};
   }
   if(!name.startsWith(pre))return null;
   const rel=name.slice(pre.length);
   if(!transforms.has(rel))return null;
   seen.add(rel);return {code:transformTownCountedThree(rel,source),map:null};
  },
  buildEnd(err){if(!err&&seen.size!==transforms.size)throw Error('counted-points did not link all pinned Three renderer modules');
   if(!err&&craterEnabled&&!craterLinked)throw Error('counted-points did not link the one pinned crater color/roughness owner');
   if(!err&&lanternEnabled&&!lanternLinked)throw Error('counted-points did not link the one pinned lantern-workshop riddle owner');
   if(!err&&terrainEnabled&&!terrainLinked)throw Error('counted-points did not link the one pinned terrain snow-retention owner');},
 };
}
