import {Color,GraphNode,Mat4,Mesh,MeshInstance,Quat,StandardMaterial,Texture,FILTER_NEAREST,PIXELFORMAT_SRGBA8,type GraphicsDevice,type Layer} from 'playcanvas';
type Triple=[number,number,number];
type BaseData={site:{center:{east:number;north:number;height:number};footprint:{min:number[];max:number[]}},quaternion:[number,number,number,number],
 textures:{w:number;h:number;rgba:string}[],geometries:{p:string;n:string;uv:string;i:string|null}[],
 materials:{rgb:Triple;emissive:Triple;strength:number;texture:number|null}[],
};
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
const color=(a:Triple)=>new Color(...a).gamma();
export type DisplayLayer=Pick<Layer,'addMeshInstances'|'removeMeshInstances'>;
export type BasePart={name:string;geo:number;mat:number};
export async function decodePinned<T>(raw:ArrayBuffer,pin:{bytes:number;sha256:string}):Promise<T>{
 if(raw.byteLength!==pin.bytes)throw Error('station asset length');
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',raw)),b=>b.toString(16).padStart(2,'0')).join('');
 if(hash!==pin.sha256)throw Error('station asset pin mismatch');return JSON.parse(new TextDecoder().decode(raw)) as T;
}
export type StationData<P>=BaseData&{parts:P[]};
export function allocateStation<P extends BasePart>(id:string,d:StationData<P>,device:GraphicsDevice,parent:GraphNode,layer:DisplayLayer){
 const base=new GraphNode('original-crater-'+id),c=d.site.center;
 base.setLocalPosition(c.east,c.height,-c.north);base.setLocalRotation(...d.quaternion);parent.addChild(base);
 const tex=d.textures.map(t=>new Texture(device,{width:t.w,height:t.h,format:PIXELFORMAT_SRGBA8,mipmaps:false,minFilter:FILTER_NEAREST,magFilter:FILTER_NEAREST,levels:[bytes(t.rgba)]}));
 const mats=d.materials.map(m=>{const a=new StandardMaterial();a.diffuse=color(m.rgb);a.emissive=color(m.emissive);a.emissiveIntensity=m.strength;if(m.texture!==null)a.diffuseMap=tex[m.texture];a.update();return a;});
 const mesh=d.geometries.map(g=>{const m=new Mesh(device);m.setPositions(new Float32Array(bytes(g.p).buffer));m.setNormals(new Float32Array(bytes(g.n).buffer));m.setUvs(0,new Float32Array(bytes(g.uv).buffer));if(g.i)m.setIndices(new Uint32Array(bytes(g.i).buffer));m.update();return m;});
 const nodes=d.parts.map((p,i)=>{const n=new GraphNode(p.name||'authored-tool-'+i);base.addChild(n);return n;});
 const draws=d.parts.map((p,i)=>new MeshInstance(mesh[p.geo],mats[p.mat],nodes[i]));
 function pose(i:number,matrix:number[]){const m=new Mat4().set(matrix);nodes[i].setLocalPosition(m.getTranslation());nodes[i].setLocalRotation(new Quat().setFromMat4(m));nodes[i].setLocalScale(m.getScale());}
 let closed=false;
 return {base,draws,nodes,mats,pose,mount(){layer.addMeshInstances(draws);},dispose(){if(closed)return;closed=true;layer.removeMeshInstances(draws);base.remove();draws.forEach(x=>x.destroy());mats.forEach(x=>x.destroy());tex.forEach(x=>x.destroy());}};
}
