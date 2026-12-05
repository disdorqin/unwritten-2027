/** D19 admission guard for the sole C17 terrain: no second generator.
 * A bound is valid for geometry admitted through this exact check, not a
 * promise that an uninspected upstream binary can never exceed it. */
export type PlanetEnvelopeId='red'|'garden'|'silent';
export const ENVELOPE_SOURCE=Object.freeze({
 C17:'ce5bbaa0582bb9775f828cc4fa2f643a7d1d7ff7',
 wasmSha256:'5527114c5ab508e692b5028f6d08bd12bde431ce8fa2d4087f38418c49c80a9d',
 radiusM:500000,reliefM:Object.freeze({red:17000,garden:9000,silent:7000}),
});
export interface RadialMesh {origin:ArrayLike<number>;positions:ArrayLike<number>;indices:ArrayLike<number>}
export function verifyRadialMesh(id:PlanetEnvelopeId,mesh:RadialMesh){
 if(!Object.hasOwn(ENVELOPE_SOURCE.reliefM,id)||mesh.origin.length!==3||Array.from(mesh.origin).some(x=>!Number.isFinite(x))||
 !Number.isSafeInteger(mesh.positions.length)||mesh.positions.length<9||mesh.positions.length%3||mesh.indices.length<3||mesh.indices.length%3)throw Error('invalid radial mesh');
 const maxRadius=ENVELOPE_SOURCE.radiusM+ENVELOPE_SOURCE.reliefM[id],minRadius=ENVELOPE_SOURCE.radiusM-ENVELOPE_SOURCE.reliefM[id];
 let max=0,min=Infinity;
 for(let i=0;i<mesh.positions.length;i+=3){
  const r=Math.hypot(mesh.origin[0]+mesh.positions[i],mesh.origin[1]+mesh.positions[i+1],mesh.origin[2]+mesh.positions[i+2]);
  if(!Number.isFinite(r)||r>maxRadius||r<minRadius)throw Error('radial vertex outside admitted envelope');
  min=Math.min(min,r);max=Math.max(max,r);
 }
 // Convex combinations of accepted vertices remain inside outer sphere.
 // Inner radius is vertex-only; no interior-volume inference is made.
 for(let i=0;i<mesh.indices.length;i++){const j=mesh.indices[i];if(!Number.isInteger(j)||j<0||j>=mesh.positions.length/3)throw Error('invalid radial triangle index');}
 return Object.freeze({planet:id,vertices:mesh.positions.length/3,triangles:mesh.indices.length/3,minVertexRadiusM:min,maxVertexRadiusM:max,maxAdmittedRadiusM:maxRadius,mountAllowed:false as const});
}
