import {
 BLEND_NORMAL,CULLFACE_NONE,Entity,LAYERID_WORLD,Mesh,MeshInstance,SEMANTIC_POSITION,
 SEMANTIC_TEXCOORD0,SEMANTIC_TEXCOORD1,ShaderMaterial,type Application,
} from 'playcanvas';
import {createTownWeatherVisualDriver,type TownWeatherVisualSample} from '../../../../tools/voxel-tavern/town-blockout/town-weather-visual-budget';
import {scaledDrawCount} from '../../../../tools/voxel-tavern/town-blockout/town-quality';

// Same authored seeds, world wrap, depth, shape and storm reveal as 3.6
// snowfall.ts. One quad batch substitutes for gl_PointSize on WebGPU.
export const originalSnowBase=1580,originalSnowCapacity=3160;
const stormFade=.11,corners=[-1,-1,1,-1,1,1,-1,1];
export function originalSnowBuffers(){
 const seeds=new Float32Array(originalSnowCapacity*12),shape=new Float32Array(originalSnowCapacity*16);
 const offsets=new Float32Array(originalSnowCapacity*8),indices=new Uint16Array(originalSnowCapacity*6);
 let seed=352811;
 const next=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
 for(let i=0;i<originalSnowCapacity;i++){
  const extra=i-originalSnowBase,background=(extra<0?i<530:extra%3===0)?0:1;
  const s=[next(),next(),next()],f=[background,next(),next(),extra<0?-stormFade:extra/originalSnowBase*(1-stormFade)];
  for(let k=0;k<4;k++){seeds.set(s,12*i+3*k);shape.set(f,16*i+4*k);}
  offsets.set(corners,i*8);const j=i*4;indices.set([j,j+1,j+2,j,j+2,j+3],i*6);
 }
 return {seeds,shape,offsets,indices};
}
const clamp=(n:number)=>Math.max(0,Math.min(1,n));
export function originalSnowDrawCount(intensity:number,quality:number){
 const storm=clamp((intensity-1)/3),extra=Math.min(originalSnowBase,Math.ceil(storm/(1-stormFade)*originalSnowBase));
 return scaledDrawCount(originalSnowBase+extra,quality,originalSnowCapacity);
}
const uniforms={
 matrix_view:'mat4',matrix_projection:'mat4',view_position:'vec3',snowShift:'vec2',snowClock:'float',snowStorm:'float',snowViewport:'vec3',
} as const;
// Shared shader equations, emitted for the two backends in their native syntax.
const vertices=`
 F background=flake.x;
 V3 volume=mix(V3(37.0,21.0,37.0),V3(135.0,85.0,135.0),background);
 F flutter=snowClock*mix(.85,2.0,flake.z)+6.28318*flake.y;
 V3 drift=snowClock*V3(mix(.9,2.7,flake.z),-mix(2.7,4.7,flake.y),mix(.28,.8,flake.z))
   +V3(snowShift.x,0.0,snowShift.y)+V3(sin(flutter),0.0,cos(flutter*.72))*.72;
 V3 u=(seed-.5)*volume+drift-view_position+volume*.5;
 V3 local=u-volume*floor(u/volume)-volume*.5;
 V4 view=matrix_view*V4(view_position+local,1.0);
 V3 fade=abs(local)/(volume*.5);
 F boundary=1.0-smoothstep(.72,1.0,max(fade.x,max(fade.y,fade.z)));
 F opacity=mix(.9,.63,background)*boundary*smoothstep(.85,2.6,length(local))
   *mix(.69,1.0,flake.y)*smoothstep(flake.w,flake.w+.11,snowStorm);
 F tilt=.36+.23*sin(flutter*1.42);
 F diameter=mix(.062,.144,flake.z)*mix(1.0,1.65,background)*mix(1.0,1.12,snowStorm);
 F pixels=.5*diameter*matrix_projection[1][1]*snowViewport.y/max(.1,-view.z);
 F size=clamp(pixels,mix(3.2,2.1,background)*snowViewport.z,mix(12.0,7.0,background)*snowViewport.z);
 V4 clip=matrix_projection*view;
`;
const fragments=`
 F c=cos(tilt);F s=sin(tilt);
 V2 q=V2(c*corner.x+s*corner.y,-s*corner.x+c*corner.y);
 F radius=length(q*V2(1.27,.91));
 F core=1.0-smoothstep(.24,.78,radius);
 F alpha=opacity*max(core,(1.0-smoothstep(.55,1.0,radius))*.29);
 V3 tint=mix(V3(.27,.36,.53),V3(.86,.93,1.0),core);
`;
export function originalSnowShader(){
 const wgsl={mat4:'mat4x4f',vec2:'vec2f',vec3:'vec3f',float:'f32'};
 const pack=(s:string,w:boolean)=>s
  .replace(/\b([FV][234]?)\s+(\w+)\s*=/g,(_,t,n)=>(w?'let':t==='F'?'float':'vec'+t[1])+' '+n+'=')
  .replace(/\bV([234])\(/g,(_,v)=>'vec'+v+(w?'f':'')+'(')
  // WGSL's vector-scalar addition/subtraction is explicit.
  .replace('(seed-.5)',w?'(seed-vec3f(.5))':'(seed-.5)');
 const glU=Object.entries(uniforms).map(([n,t])=>'uniform '+t+' '+n+';').join('\n');
 const wgU=Object.entries(uniforms).map(([n,t])=>'uniform '+n+':'+wgsl[t]+';').join('\n');
 const step=pack(vertices,true).replace(new RegExp('\\b('+Object.keys(uniforms).join('|')+')\\b','g'),'uniform.$1');
 return {uniqueName:'original-town-snowfall',
  attributes:{vertex_position:SEMANTIC_POSITION,vertex_texCoord0:SEMANTIC_TEXCOORD0,vertex_texCoord1:SEMANTIC_TEXCOORD1},
  vertexGLSL:`
  attribute vec3 vertex_position;attribute vec2 vertex_texCoord0;attribute vec4 vertex_texCoord1;
  varying vec2 vCorner;varying vec2 vFlake;${glU}
  void main(){vec3 seed=vertex_position;vec4 flake=vertex_texCoord1;${pack(vertices,false)}
   vCorner=vertex_texCoord0;vFlake=vec2(opacity,tilt);
   gl_Position=clip+vec4(vCorner*size*clip.w/snowViewport.xy,0.0,0.0);
  }`,
  vertexWGSL:`
  attribute vertex_position:vec3f;attribute vertex_texCoord0:vec2f;attribute vertex_texCoord1:vec4f;
  varying vCorner:vec2f;varying vFlake:vec2f;${wgU}
  @vertex fn vertexMain(input:VertexInput)->VertexOutput{
   let seed=input.vertex_position;let flake=input.vertex_texCoord1;${step}
   var output:VertexOutput;output.vCorner=input.vertex_texCoord0;output.vFlake=vec2f(opacity,tilt);
   output.position=clip+vec4f(output.vCorner*size*clip.w/uniform.snowViewport.xy,0.0,0.0);
   return output;
  }`,
  fragmentGLSL:`
  #include "gammaPS"
  varying vec2 vCorner;varying vec2 vFlake;
  void main(){vec2 corner=vCorner;float opacity=vFlake.x;float tilt=vFlake.y;${pack(fragments,false)}
   if(alpha<.012)discard;gl_FragColor=vec4(gammaCorrectOutput(tint),alpha);
  }`,
  fragmentWGSL:`
  #include "gammaPS"
  varying vCorner:vec2f;varying vFlake:vec2f;
  @fragment fn fragmentMain(input:FragmentInput)->FragmentOutput{
   let corner=input.vCorner;let opacity=input.vFlake.x;let tilt=input.vFlake.y;${pack(fragments,true)}
   if(alpha<.012){discard;}var output:FragmentOutput;output.color=vec4f(gammaCorrectOutput(tint),alpha);return output;
  }`};
}
type Sample=TownWeatherVisualSample&{exposure:number};
export function createOriginalTownSnowfall(app:Application,quality:()=>number){
 let data:ReturnType<typeof build>|undefined,time=0,storm=0,intensity=1,density=1,windE=0,windZ=0,previous=false;
 const shift=new Float32Array(2),viewport=new Float32Array(3);
 const driver=createTownWeatherVisualDriver({
  setIntensity(value){intensity=value;storm=clamp((value-1)/3);},
  setDensityScale(value){density=value;},
  setOutdoorWind(e,n,s,exposure=1){const gain=6*clamp(s)*clamp(exposure);windE=e*gain;windZ=-n*gain;},
 },{qualityScale:quality});
 function build(){
  const b=originalSnowBuffers(),mesh=new Mesh(app.graphicsDevice),mat=new ShaderMaterial(originalSnowShader());
  mesh.setPositions(b.seeds);mesh.setUvs(0,b.offsets);mesh.setVertexStream(SEMANTIC_TEXCOORD1,b.shape,4);mesh.setIndices(b.indices);mesh.update();
  mat.blendType=BLEND_NORMAL;mat.depthWrite=false;mat.cull=CULLFACE_NONE;
  const node=new Entity('original-town-falling-snow'),mi=new MeshInstance(mesh,mat,node);
  mi.cull=false;node.addComponent('render',{meshInstances:[mi],layers:[LAYERID_WORLD],castShadows:false,receiveShadows:false});app.root.addChild(node);
  return {node,mesh,mat};
 }
 function update(sample:Sample|undefined,dt:number,nowMs:number){
  if(!sample||quality()<=0){if(previous){previous=false;data!.node.enabled=false;driver.reset();windE=windZ=0;}return;}
  const d=data??=build();if(!previous){previous=true;d.node.enabled=true;}
  driver.update(sample,dt,nowMs,sample.exposure);
  if(Number.isFinite(dt)&&dt>0){time+=dt*(1+storm*.42);shift[0]!+=windE*dt;shift[1]!+=windZ*dt;}
  const device=app.graphicsDevice;
  viewport[0]=Math.max(1,device.width);viewport[1]=Math.max(1,device.height);
  viewport[2]=device.width/Math.max(1,device.canvas.scrollWidth||device.width);
  const limit=Math.min(quality(),density)*Math.max(.125,Math.min(1,Math.round(intensity*64)/64));
  d.mesh.primitive[0]!.count=6*originalSnowDrawCount(intensity,limit);
  d.mat.setParameter('snowClock',time);d.mat.setParameter('snowShift',shift);d.mat.setParameter('snowStorm',storm);d.mat.setParameter('snowViewport',viewport);
 }
 return {update,stats:()=>({active:previous,flakes:previous?(data?.mesh.primitive[0]?.count??0)/6:0}),
  destroy(){data?.node.destroy();data?.mesh.destroy();data?.mat.destroy();data=undefined;previous=false;}};
}

