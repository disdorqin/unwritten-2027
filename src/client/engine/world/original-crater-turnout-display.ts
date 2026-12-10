import {Color,GraphNode,Mat4,Mesh,MeshInstance,Quat,StandardMaterial,Texture,FILTER_NEAREST,PIXELFORMAT_SRGBA8,type GraphicsDevice,type Layer} from 'playcanvas';
export const originalTurnoutPin={uri:'/models/world-v4/legacy/original-crater-workshops-r1/turnout.json',bytes:24250,sha256:'9ffe7f60b53a8010314e20fb6003710f66e5baa54293eb56621980caf30ca2f3'} as const;
type Triple=[number,number,number];
type Data={site:{center:{east:number;north:number;height:number};footprint:{min:number[];max:number[]}},quaternion:[number,number,number,number],
 textures:{w:number;h:number;rgba:string}[],geometries:{p:string;n:string;uv:string;i:string|null}[],
 materials:{rgb:Triple;emissive:Triple;strength:number;texture:number|null}[],
 parts:{name:string;geo:number;mat:number;straight:number[];branch?:number[];signal?:{rgb:Triple;emissive:Triple}}[]};
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const color=(a:Triple)=>new Color(...a).gamma();
export async function mountOriginalCraterTurnout(raw:ArrayBuffer,device:GraphicsDevice,parent:GraphNode,layer:Pick<Layer,'addMeshInstances'|'removeMeshInstances'>){
 if(raw.byteLength!==originalTurnoutPin.bytes)throw Error('original turnout byte length');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==originalTurnoutPin.sha256)throw Error('original turnout pin mismatch');
 const d:Data=JSON.parse(new TextDecoder().decode(raw)),base=new GraphNode('original-crater-turnout'),c=d.site.center;
 base.setLocalPosition(c.east,c.height,-c.north);base.setLocalRotation(...d.quaternion);parent.addChild(base);
 const tex=d.textures.map(t=>new Texture(device,{width:t.w,height:t.h,format:PIXELFORMAT_SRGBA8,mipmaps:false,minFilter:FILTER_NEAREST,magFilter:FILTER_NEAREST,levels:[bytes(t.rgba)]}));
 const mats=d.materials.map(m=>{const a=new StandardMaterial();a.diffuse=color(m.rgb);a.emissive=color(m.emissive);a.emissiveIntensity=m.strength;if(m.texture!==null)a.diffuseMap=tex[m.texture];a.update();return a;});
 const mesh=d.geometries.map(g=>{const m=new Mesh(device);m.setPositions(new Float32Array(bytes(g.p).buffer));m.setNormals(new Float32Array(bytes(g.n).buffer));m.setUvs(0,new Float32Array(bytes(g.uv).buffer));if(g.i)m.setIndices(new Uint32Array(bytes(g.i).buffer));m.update();return m;});
 const nodes=d.parts.map((p,i)=>{const n=new GraphNode(p.name||'authored-tool-'+i);base.addChild(n);return n;});
 const draws=d.parts.map((p,i)=>new MeshInstance(mesh[p.geo],mats[p.mat],nodes[i]));
 function pose(i:number,matrix:number[]){const m=new Mat4().set(matrix);nodes[i].setLocalPosition(m.getTranslation());nodes[i].setLocalRotation(new Quat().setFromMat4(m));nodes[i].setLocalScale(m.getScale());}
 d.parts.forEach((p,i)=>pose(i,p.straight));let prior:boolean|undefined,stale=true,closed=false;
 function project(branch:boolean|undefined){if(closed||!stale&&branch===prior)return;stale=false;prior=branch;
  d.parts.forEach((p,i)=>{if(p.branch&&branch!==undefined)pose(i,branch?p.branch:p.straight);
   if(p.signal){const material=mats[p.mat],tone=branch===undefined?undefined:branch?d.materials[p.mat]:p.signal;
    material.diffuse=tone?color(tone.rgb):new Color().fromString('#5d5b55');material.emissive=tone?color(tone.emissive):new Color(0,0,0);material.update();}});
 }
 project(undefined);layer.addMeshInstances(draws);return {base,draws,sourceFootprint:d.site.footprint,project,dispose(){if(closed)return;closed=true;layer.removeMeshInstances(draws);base.remove();draws.forEach(x=>x.destroy());mats.forEach(x=>x.destroy());tex.forEach(x=>x.destroy());}};
}
