import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';import {readFileSync} from 'node:fs';import {dirname} from 'node:path';import assert from 'node:assert/strict';
const root=process.argv[3]??process.cwd();
const require=createRequire(root+'/vite.config.ts');const pkg=require.resolve('vite/package.json');
const {build}=await import(pathToFileURL(dirname(pkg)+'/dist/node/index.js').href);
try{
const mod=await import(pathToFileURL(process.argv[2]).href);
assert.equal(mod.townCountedPointsVite(pathToFileURL(root+'/vite.config.ts').href),null);
process.env.TOWN_COUNTED_POINT_TRIAL='1';
const p=mod.townCountedPointsVite(pathToFileURL(root+'/vite.config.ts').href);
const result=await build({configFile:false,root,logLevel:'error',plugins:[p,{
name:'memory-entry',resolveId(id){if(id==='townCountedFixture')return '\0'+id;},load(id){if(id==='\0townCountedFixture')return "import {WebGLRenderer,MeshStandardMaterial,REVISION} from 'three'; console.log(WebGLRenderer,MeshStandardMaterial,REVISION);"}
}],build:{write:false,emptyOutDir:false,minify:false,rollupOptions:{input:'townCountedFixture'}}});
const output=(Array.isArray(result)?result[0]:result).output.map(x=>x.code??'').join('\n');
assert(output.includes('town-counted-points-v1'));assert(output.includes('getPointLightInfo( townPoint'));assert(/getProgramInfoLog\(\s*program\s*\)/.test(output));
const d=root+'/node_modules/three/src/renderers/';
async function chunk(f){const s=readFileSync(d+'shaders/ShaderChunk/'+f+'.glsl.js','utf8');return (await import('data:text/javascript;base64,'+Buffer.from(s).toString('base64'))).default;}
const src=(await chunk('lights_pars_begin'))+(await chunk('lights_fragment_begin'));
const rewrite=mod.rewriteTownPointShader(src);
assert(rewrite.includes('PointLight townPoint'));assert(rewrite.includes('getPointLightInfo( townPoint'));assert(rewrite.includes('getSpotLightInfo('));assert(rewrite.includes('townPointCount'));
assert(!rewrite.includes('directLight.color *= ( directLight.visible && receiveShadow ) ? getPointShadow'));
assert.throws(()=>mod.rewriteTownPointShader('changed'), /GLSL pin/);
assert.throws(()=>mod.transformTownCountedThree('webgl/WebGLProgram.js','wrong'),/source mismatch/);
const pa=new Float32Array(8),pb=new Float32Array(8);
assert.equal(mod.packTownPointUniforms([{position:{x:1,y:2,z:3},color:{r:4,g:5,b:6},distance:7,decay:8}],pa,pb),1);
assert.deepEqual([...pa],[1,2,3,7,0,0,0,0]);assert.deepEqual([...pb],[4,5,6,8,0,0,0,0]);assert.equal(mod.packTownPointUniforms([],pa,pb),0);
assert.throws(()=>mod.packTownPointUniforms(Array(3),pa,pb),/overflow/);
const wp=mod.transformTownCountedThree('webgl/WebGLPrograms.js',readFileSync(d+'webgl/WebGLPrograms.js','utf8'));
const eligible=wp.slice(wp.indexOf('const townCountedRequested'),wp.indexOf('function WebGLPrograms'));
class Material{onBeforeCompile(){}customProgramCacheKey(){}}
const gate=host=>new Function('location','TownCountedMaterial',eligible+';return townCountedCanUse;')({hostname:host,search:'?pCountedPoints=1'},Material);
const near=gate('localhost'),remote=gate('town.disdorqin.cn');
const ren={getRenderTarget:()=>null,capabilities:{maxFragmentUniforms:256},xr:{isPresenting:false}};
const mat=Object.assign(new Material,{type:'MeshStandardMaterial'});
const l=(points,shadows=0)=>({point:Array(points),pointShadow:Array(shadows),pointShadowMap:Array(shadows)});
for(const n of [0,5,7,10,16])assert.equal(near(ren,mat,l(n)),true);
assert.equal(near(ren,mat,l(17)),false);assert.equal(near(ren,mat,l(7,1)),false);
assert.equal(near({...ren,getRenderTarget:()=>({})},mat,l(7)),false);
assert.equal(remote(ren,mat,l(7)),false);mat.onBeforeCompile=()=>{};assert.equal(near(ren,mat,l(7)),false);
console.log('PASS real Vite build(write:false), runtime linkage, original log path, stock spot preservation, strict pins, typed packing including zero/overflow.');
}catch(e){console.error(e.message);process.exitCode=1}
