/** Source-preserving PC cloud layer, dbd2c6e01 town-sky-clouds.ts.
 * Five authored clusters, two smoke blobs, same seeded placements and
 * authoritative weather smoothing. Two dynamic meshes, no Three renderer. */
import {Entity,Mesh,MeshInstance,ShaderMaterial,BLEND_NORMAL,CULLFACE_NONE,SEMANTIC_POSITION,SEMANTIC_TEXCOORD0,type Application} from 'playcanvas';
import type {TownOutdoorWeatherState} from '../../../shared/town-outdoor-weather';
import {townNightWeatherAt} from '../../../shared/town-night-weather-cycle';

export const townSkyCloudSpec = {
  altitudeBand: [120, 180] as const,
  smokeBand: [60, 90] as const,
  clusters: [
    { id: 'town-1', east: 305, north: 205, altitude: 148, puffs: 8, radius: 96 },
    { id: 'town-2', east: 130, north: 330, altitude: 168, puffs: 6, radius: 74 },
    { id: 'crater-1', east: -215, north: 275, altitude: 158, puffs: 6, radius: 80 },
    { id: 'north-1', east: 205, north: 485, altitude: 172, puffs: 7, radius: 88 },
    { id: 'lake-1', east: 344, north: 80, altitude: 155, puffs: 6, radius: 70 },
  ] as const,
  // Smoke sources matched to the crater-outer industrial belt: the smelter
  // stands at site 207 deg / r88 from the crater anchor (-120, 185), i.e.
  // (-160, 107); the second blob rides the crater-mouth steam at the anchor.
  smokeBlobs: [
    { id: 'smelter-smoke', east: -160, north: 107, altitude: 74, puffs: 6 },
    { id: 'mouth-steam', east: -120, north: 185, altitude: 70, puffs: 6 },
  ] as const,
  coverTargets: {
    day: { clear: .42, wind: .66, whiteout: .97, fallback: .40 },
    night: { clear: .18, wind: .40, whiteout: .85, fallback: .20 },
  } as const,
  whiteoutAltitudeScale: .8,
  smoothingMs: 15_000,
} as const;

type WeatherKind = 'clear' | 'wind' | 'whiteout' | 'fallback';

function seededRandom(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

type Puff = {
  homeEast: number; homeNorth: number; altitude: number;
  width: number; depth: number; turn: number;
  orbitRadius: number; orbitPeriodS: number; orbitPhase: number;
  bobPhase: number;
};

function buildWhitePuffs(): Puff[] {
  const puffs: Puff[] = [];
  for (const [clusterIndex, cluster] of townSkyCloudSpec.clusters.entries()) {
    const random = seededRandom(0xC10D + clusterIndex * 977);
    for (let i = 0; i < cluster.puffs; i++) {
      const angle = random() * Math.PI * 2;
      const reach = cluster.radius * (.18 + random() * .82);
      const width = 55 + random() * 65;
      puffs.push({
        homeEast: cluster.east + Math.cos(angle) * reach,
        homeNorth: cluster.north + Math.sin(angle) * reach * .72,
        altitude: cluster.altitude + (random() - .5) * 14,
        width, depth: width * (.6 + random() * .22),
        turn: (random() - .5) * .9,
        orbitRadius: 5 + random() * 13,
        orbitPeriodS: 240 + random() * 360,
        orbitPhase: random() * Math.PI * 2,
        bobPhase: random() * Math.PI * 2,
      });
    }
  }
  return puffs;
}

function buildSmokePuffs(): Puff[] {
  const puffs: Puff[] = [];
  for (const [blobIndex, blob] of townSkyCloudSpec.smokeBlobs.entries()) {
    const random = seededRandom(0x5107 + blobIndex * 613);
    for (let i = 0; i < blob.puffs; i++) {
      const angle = random() * Math.PI * 2;
      const reach = 4 + random() * 11;
      const width = 16 + random() * 18;
      puffs.push({
        homeEast: blob.east + Math.cos(angle) * reach,
        homeNorth: blob.north + Math.sin(angle) * reach,
        altitude: blob.altitude + (random() - .5) * 7,
        width, depth: width * (.68 + random() * .2),
        turn: (random() - .5) * 1.2,
        orbitRadius: 2 + random() * 4,
        orbitPeriodS: 150 + random() * 150,
        orbitPhase: random() * Math.PI * 2,
        bobPhase: random() * Math.PI * 2,
      });
    }
  }
  return puffs;
}


const linear=(x:number)=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4);
const rgb=(n:number)=>[(n>>16&255)/255,(n>>8&255)/255,(n&255)/255].map(linear);
const dayTint=rgb(0xeef3f7),nightTint=rgb(0x5d6d80),daySmoke=rgb(0x96897a),nightSmoke=rgb(0x6d6257),ember=rgb(0xe07f3e);
const mix=(a:number[],b:number[],t:number)=>a.map((x,i)=>x+(b[i]!-x)*t);
const white=buildWhitePuffs(),smoke=buildSmokePuffs();
type Input={weather?:TownOutdoorWeatherState;night:boolean;sky?:{cloudColor:number;lampLevel:number}};
export function createOriginalCloudState(){
 let cover=0,altitudeScale=1,nightBlend=0,driftPhase=0,lastNow:number|undefined;
 const whitePositions=new Float32Array(white.length*12),smokePositions=new Float32Array(smoke.length*12);
 const place=(puffs:Puff[],seconds:number,scale:number,leashEast:number,leashNorth:number,rise:boolean,out:Float32Array)=>{
  let i=0;
  for(const p of puffs){
   const angle=p.orbitPhase+driftPhase*(2*Math.PI/p.orbitPeriodS);
   const east=p.homeEast+Math.cos(angle)*p.orbitRadius+leashEast,north=p.homeNorth+Math.sin(angle)*p.orbitRadius+leashNorth;
   const h=p.altitude*scale+Math.sin(seconds*.11+p.bobPhase)*(rise?3.2:1.8);
   const swell=rise?1+Math.sin(seconds*.07+p.bobPhase)*.12:1,c=Math.cos(p.turn),s=Math.sin(p.turn);
   for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
    const x=a!*p.width*swell/2,y=b!*p.depth*swell/2;
    out[i++]=east+c*x-s*y;out[i++]=h;out[i++]=-north-s*x-c*y;
   }
  }
 };
 function update(nowMs:number,input:Input,placeVisible=true){
  if(!Number.isFinite(nowMs))throw RangeError('Cloud time must be finite.');
  const dt=lastNow===undefined?0:Math.max(0,Math.min(5000,nowMs-lastNow));lastNow=nowMs;
  const darkness=input.sky&&Number.isFinite(input.sky.lampLevel)?Math.max(0,Math.min(1,input.sky.lampLevel)):input.night?1:0;
  const kind:WeatherKind=!input.weather?'fallback':input.weather.weather==='clear-snow'?'clear':input.weather.weather;
  const {day,night}=townSkyCloudSpec.coverTargets,goal=day[kind]+(night[kind]-day[kind])*darkness;
  const blend=1-Math.exp(-dt/townSkyCloudSpec.smoothingMs);
  cover+=(goal-cover)*blend;altitudeScale+=((kind==='whiteout'?.8:1)-altitudeScale)*blend;nightBlend+=(darkness-nightBlend)*blend;
  driftPhase+=dt/1000*(kind==='wind'?1+1.6*(input.weather?.windStrength??0):kind==='whiteout'?1.25:1);
  const seconds=nowMs/1000,reach=20*(input.weather?.windStrength??0),leash=Math.sin(driftPhase*.021)*reach;
  const e=(input.weather?.windEast??0)*leash,n=(input.weather?.windNorth??0)*leash;
  if(placeVisible){place(white,seconds,altitudeScale,e,n,false,whitePositions);place(smoke,seconds,1,e*.4,n*.4,true,smokePositions);}
  return {cover,altitudeScale,nightBlend,whitePositions,smokePositions,
   whiteTint:input.sky&&Number.isFinite(input.sky.cloudColor)?rgb(input.sky.cloudColor):mix(dayTint,nightTint,nightBlend),
   smokeTint:mix(daySmoke,nightSmoke,nightBlend),smokeCover:Math.min(1,.55+cover*.45),
   emberStrength:(.45+.4*nightBlend)*(.9+.1*Math.sin(seconds*2.3)*Math.sin(seconds*.71+1.7))};
 }
 update(0,{night:false});
 return {update};
}
const vsGLSL=`
attribute vec3 vertex_position;
attribute vec2 vertex_texCoord0;
uniform mat4 matrix_model;
uniform mat4 matrix_viewProjection;
varying vec2 p;
void main(){p=vertex_texCoord0*2.0-1.0;gl_Position=matrix_viewProjection*matrix_model*vec4(vertex_position,1.0);}
`;
const vsWGSL=`
attribute vertex_position:vec3f;
attribute vertex_texCoord0:vec2f;
uniform matrix_model:mat4x4f;
uniform matrix_viewProjection:mat4x4f;
varying p:vec2f;
@vertex fn vertexMain(input:VertexInput)->VertexOutput{
 var output:VertexOutput;
 output.p=input.vertex_texCoord0*2.0-vec2f(1.0);
 output.position=uniform.matrix_viewProjection*uniform.matrix_model*vec4f(input.vertex_position,1.0);
 return output;
}
`;
const fieldGLSL=`float lobeField(vec2 p){return min(length((p-vec2(-0.26,-0.03))*vec2(1.14,1.31)),min(length((p-vec2(0.22,-0.17))*vec2(1.32,1.48)),length((p-vec2(0.03,0.25))*vec2(1.62,1.55))));}`;
const fieldWGSL=`fn lobeField(p:vec2f)->f32{return min(length((p-vec2f(-0.26,-0.03))*vec2f(1.14,1.31)),min(length((p-vec2f(0.22,-0.17))*vec2f(1.32,1.48)),length((p-vec2f(0.03,0.25))*vec2f(1.62,1.55))));}`;
export function originalCloudShader(rise:boolean){
 return {uniqueName:rise?'original-town-smoke':'original-town-white-clouds',
 attributes:{vertex_position:SEMANTIC_POSITION,vertex_texCoord0:SEMANTIC_TEXCOORD0},vertexGLSL:vsGLSL,vertexWGSL:vsWGSL,
 fragmentGLSL:`
 #include "gammaPS"
 #include "tonemappingPS"
 varying vec2 p;
 uniform vec3 cloudTint;
 uniform float cloudCover;
 ${rise?'uniform vec3 emberTint;uniform float emberStrength;':''}
 ${fieldGLSL}
 void main(){
 float field=lobeField(p);
 float opacity=(1.0-smoothstep(${rise?'0.24,0.78':'0.27,0.82'},field))*cloudCover*${rise?'0.55':'0.5'};
 opacity*=1.0-smoothstep(${rise?'0.62':'0.66'},1.0,max(abs(p.x),abs(p.y)));
 if(opacity<0.006)discard;
 vec3 tint=cloudTint;
 ${rise?'float ember=emberStrength*(1.0-smoothstep(0.0,0.72,field))*(0.68-0.34*p.y);tint=mix(tint,emberTint,clamp(ember,0.0,1.0)*0.85);':''}
 gl_FragColor=vec4(gammaCorrectOutput(toneMap(tint)),opacity);
 }`,
 fragmentWGSL:`
 #include "gammaPS"
 #include "tonemappingPS"
 varying p:vec2f;
 uniform cloudTint:vec3f;
 uniform cloudCover:f32;
 ${rise?'uniform emberTint:vec3f;uniform emberStrength:f32;':''}
 ${fieldWGSL}
 @fragment fn fragmentMain(input:FragmentInput)->FragmentOutput{
 let p=input.p;
 let field=lobeField(p);
 var opacity=(1.0-smoothstep(${rise?'0.24,0.78':'0.27,0.82'},field))*uniform.cloudCover*${rise?'0.55':'0.5'};
 opacity*=1.0-smoothstep(${rise?'0.62':'0.66'},1.0,max(abs(p.x),abs(p.y)));
 if(opacity<0.006){discard;}
 var tint=uniform.cloudTint;
 ${rise?'let ember=uniform.emberStrength*(1.0-smoothstep(0.0,0.72,field))*(0.68-0.34*p.y);tint=mix(tint,uniform.emberTint,clamp(ember,0.0,1.0)*0.85);':''}
 var output:FragmentOutput;
 output.color=vec4f(gammaCorrectOutput(toneMap(tint)),opacity);
 return output;
 }`};
}
/** These three outdoor areas belonged to the same original scene; the
 * summit/sky/caverns have their own scene and are never given town smoke. */
export function isOriginalMainCloudDomain(domain:string){
 return domain==='town'||domain==='west'||domain==='mountain';
}
export function createOriginalTownClouds(app:Application){
 const root=new Entity('original-town-sky-clouds');app.root.addChild(root);root.enabled=false;
 const state=createOriginalCloudState();
 function batch(count:number,rise:boolean){
  const material=new ShaderMaterial(originalCloudShader(rise));material.blendType=BLEND_NORMAL;material.depthWrite=false;material.cull=CULLFACE_NONE;
  const mesh=new Mesh(app.graphicsDevice);mesh.clear(true,false,count*4,count*6);
  const uv=new Float32Array(count*8),index=new Uint16Array(count*6);
  for(let i=0;i<count;i++){uv.set([0,0,1,0,1,1,0,1],i*8);const k=i*4;index.set([k,k+1,k+2,k,k+2,k+3],i*6);}
  mesh.setPositions(new Float32Array(count*12));mesh.setUvs(0,uv);mesh.setIndices(index);mesh.update();
  const entity=new Entity(rise?'original-town-smoke':'original-town-clouds');
  const mi=new MeshInstance(mesh,material,entity);mi.cull=false;
  entity.addComponent('render',{meshInstances:[mi],castShadows:false,receiveShadows:false});root.addChild(entity);
  return {entity,material,mesh,tint:new Float32Array(3)};
 }
 const a=batch(white.length,false),b=batch(smoke.length,true);b.material.setParameter('emberTint',new Float32Array(ember));
 let disposed=false,uploads=0,lastTime:number|undefined;
 function update(env:{epochMs:number;dawnEpoch?:number;weather?:TownOutdoorWeatherState}|undefined,visible:boolean){
  if(disposed)return;
  root.enabled=visible&&!!env&&Number.isFinite(env.epochMs);
  if(!env||!Number.isFinite(env.epochMs)){lastTime=undefined;return;}
  const sky=env.dawnEpoch===undefined?undefined:townNightWeatherAt(env.epochMs,env.dawnEpoch);
  const time=env.epochMs,draw=root.enabled&&time!==lastTime;
  const s=state.update(time,{weather:env.weather,night:sky?!sky.daylight:true,sky},draw);
  if(!draw){if(!root.enabled)lastTime=undefined;return;}
  lastTime=time;
  a.entity.enabled=s.cover>.01;
  for(const [q,positions,tint,cover] of [[a,s.whitePositions,s.whiteTint,s.cover],[b,s.smokePositions,s.smokeTint,s.smokeCover]] as const){
   q.mesh.setPositions(positions);q.mesh.update();q.tint.set(tint);q.material.setParameter('cloudTint',q.tint);q.material.setParameter('cloudCover',cover);
  }
  b.material.setParameter('emberStrength',s.emberStrength);uploads++;
 }
 return {update,stats:()=>({puffs:45,draws:root.enabled?(a.entity.enabled?2:1):0,uploads}),destroy(){if(disposed)return;disposed=true;root.destroy();a.material.destroy();b.material.destroy();}};
}
